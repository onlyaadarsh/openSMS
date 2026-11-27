package dev.opensms.bridge

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import android.provider.Telephony
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Exceptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Calendar

class OpenSmsNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun isNotificationAccessEnabled(ctx: Context): Boolean {
    return try {
      NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName)
    } catch (_: Throwable) {
      val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
      flat?.contains(ctx.packageName) == true
    }
  }

  private fun hasPermission(ctx: Context, permission: String): Boolean {
    return ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED
  }

  override fun definition() = ModuleDefinition {
    Name("OpenSmsNative")

    Events("onIncomingMessage")

    OnStartObserving {
      OpenSmsEventBus.setListener { payload ->
        sendEvent("onIncomingMessage", payload.toMap())
      }
    }

    OnStopObserving {
      OpenSmsEventBus.setListener(null)
    }

    OnDestroy {
      OpenSmsEventBus.setListener(null)
    }

    Function("isAvailable") {
      true
    }

    AsyncFunction("getPermissionStatus") {
      val ctx = context
      mapOf(
        "readSms" to hasPermission(ctx, Manifest.permission.READ_SMS),
        "receiveSms" to hasPermission(ctx, Manifest.permission.RECEIVE_SMS),
        "notificationAccess" to isNotificationAccessEnabled(ctx)
      )
    }

    AsyncFunction("requestSmsPermissions") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(
        appContext.permissions,
        promise,
        Manifest.permission.READ_SMS,
        Manifest.permission.RECEIVE_SMS
      )
    }

    AsyncFunction("openNotificationListenerSettings") {
      val ctx = context
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
      true
    }

    AsyncFunction("drainPendingMessages") {
      OpenSmsEventBus.drainPending(context)
    }

    AsyncFunction("readHistoricalSms") { monthsBack: Int ->
      val ctx = context
      if (!hasPermission(ctx, Manifest.permission.READ_SMS)) {
        throw SecurityException("READ_SMS permission not granted")
      }

      val clampedMonths = monthsBack.coerceIn(1, 12)
      val cal = Calendar.getInstance().apply {
        add(Calendar.MONTH, -clampedMonths)
      }
      val cutoffMs = cal.timeInMillis

      val results = ArrayList<Map<String, Any?>>()
      val projection = arrayOf(
        Telephony.Sms.ADDRESS,
        Telephony.Sms.BODY,
        Telephony.Sms.DATE
      )

      ctx.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        projection,
        "${Telephony.Sms.DATE} >= ?",
        arrayOf(cutoffMs.toString()),
        "${Telephony.Sms.DATE} ASC"
      )?.use { cursor ->
        val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
        val bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY)
        val dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE)

        while (cursor.moveToNext()) {
          val sender = if (addrIdx >= 0) cursor.getString(addrIdx) ?: "SMS" else "SMS"
          val body = if (bodyIdx >= 0) cursor.getString(bodyIdx) ?: "" else ""
          val dateMs = if (dateIdx >= 0) cursor.getLong(dateIdx) else System.currentTimeMillis()
          if (body.isBlank()) continue

          results.add(
            mapOf(
              "source" to "sms",
              "sender" to sender,
              "body" to body,
              "receivedAt" to dateMs.toDouble(),
              "packageName" to null
            )
          )
        }
      }

      results
    }
  }
}
