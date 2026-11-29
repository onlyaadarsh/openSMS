package dev.opensms.ingest

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Posts and clears local Android status-bar notifications when openSMS acts as the Default SMS app.
 */
internal object SmsNotificationHelper {
  private const val CHANNEL_ID = "opensms_incoming_sms"
  private const val CHANNEL_NAME = "Incoming Messages"
  private const val CHANNEL_DESC = "Alerts when new SMS or MMS messages arrive"

  fun hasPostNotificationsPermission(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
    } else {
      try {
        NotificationManagerCompat.from(context).areNotificationsEnabled()
      } catch (_: Throwable) {
        true
      }
    }
  }

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val existing = manager.getNotificationChannel(CHANNEL_ID)
    if (existing != null) return

    val channel = NotificationChannel(
      CHANNEL_ID,
      CHANNEL_NAME,
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = CHANNEL_DESC
      enableLights(true)
      enableVibration(true)
    }
    manager.createNotificationChannel(channel)
  }

  private fun threadKey(address: String): String {
    val digits = address.filter { it.isDigit() }
    return if (digits.length >= 7) {
      digits.takeLast(10)
    } else {
      address.trim().lowercase().ifEmpty { "sms" }
    }
  }

  private fun notificationTag(address: String): String = "sms:${threadKey(address)}"

  private fun resolveSenderDisplayName(context: Context, address: String): String {
    if (address.isBlank()) return "SMS"
    if (!address.any { it.isDigit() }) return address
    if (
      ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) !=
      PackageManager.PERMISSION_GRANTED
    ) {
      return address
    }

    return try {
      val lookupUri = Uri.withAppendedPath(
        ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
        Uri.encode(address)
      )
      context.contentResolver.query(
        lookupUri,
        arrayOf(ContactsContract.PhoneLookup.DISPLAY_NAME),
        null,
        null,
        null
      )?.use { cursor ->
        if (cursor.moveToFirst()) {
          val idx = cursor.getColumnIndex(ContactsContract.PhoneLookup.DISPLAY_NAME)
          val name = if (idx >= 0) cursor.getString(idx)?.trim() else null
          if (!name.isNullOrEmpty()) return name
        }
      }
      address
    } catch (_: Throwable) {
      address
    }
  }

  fun showIncomingMessageNotification(
    context: Context,
    address: String,
    body: String,
    isMms: Boolean = false
  ) {
    if (!hasPostNotificationsPermission(context)) return

    try {
      ensureChannel(context)
      val appCtx = context.applicationContext
      val key = threadKey(address)
      val notifId = key.hashCode()
      val tag = notificationTag(address)
      val displayName = if (isMms && address == "MMS Message") {
        "MMS Message"
      } else {
        resolveSenderDisplayName(appCtx, address)
      }

      val deepLink = Uri.Builder()
        .scheme("opensms")
        .authority("chat")
        .appendPath(address.ifBlank { "SMS" })
        .build()

      val openIntent = Intent(Intent.ACTION_VIEW, deepLink).apply {
        setPackage(appCtx.packageName)
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_CLEAR_TOP or
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        )
      }

      val fallbackIntent = appCtx.packageManager.getLaunchIntentForPackage(appCtx.packageName)
      val targetIntent = if (openIntent.resolveActivity(appCtx.packageManager) != null) {
        openIntent
      } else {
        fallbackIntent ?: openIntent
      }

      val pendingIntent = PendingIntent.getActivity(
        appCtx,
        notifId,
        targetIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val previewText = body.trim().ifEmpty { if (isMms) "New multimedia message" else "New message" }

      val notification = NotificationCompat.Builder(appCtx, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_sms_notification)
        .setContentTitle(displayName)
        .setContentText(previewText)
        .setStyle(NotificationCompat.BigTextStyle().bigText(previewText))
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setDefaults(Notification.DEFAULT_ALL)
        .setAutoCancel(true)
        .setContentIntent(pendingIntent)
        .build()

      @Suppress("MissingPermission")
      NotificationManagerCompat.from(appCtx).notify(tag, notifId, notification)
    } catch (_: SecurityException) {
      // Missing POST_NOTIFICATIONS runtime grant on Android 13+; fail safely.
    } catch (_: Throwable) {
      // Never crash the BroadcastReceiver if OS notification service rejects the post.
    }
  }

  fun cancelThreadNotification(context: Context, address: String) {
    try {
      val manager = NotificationManagerCompat.from(context.applicationContext)
      val key = threadKey(address)
      manager.cancel("sms:$key", key.hashCode())
      val rawKey = address.trim().lowercase()
      if (rawKey.isNotEmpty() && rawKey != key) {
        manager.cancel("sms:$rawKey", rawKey.hashCode())
      }
    } catch (_: Throwable) {
      // Safe no-op
    }
  }
}
