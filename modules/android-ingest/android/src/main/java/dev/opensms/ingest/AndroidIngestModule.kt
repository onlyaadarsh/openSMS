package dev.opensms.ingest

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AndroidIngestModule : Module() {
  companion object {
    private const val REQ_CODE_DEFAULT_SMS_ROLE = 49102
  }

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val roleRequestLock = Any()
  private val pendingRolePromises = ArrayList<Pair<Promise, Boolean>>()
  private var isRoleRequestInFlight = false

  @Volatile private var hasResolvedDefaultSmsPromptInSession = false

  private fun resolveRolePromise(
          promise: Promise,
          detailed: Boolean,
          isDefaultSmsApp: Boolean,
          alreadyDefault: Boolean,
          promptShown: Boolean,
          activityResultReceived: Boolean,
          resultCode: Int
  ) {
    if (detailed) {
      promise.resolve(
              mapOf(
                      "isDefaultSmsApp" to isDefaultSmsApp,
                      "alreadyDefault" to alreadyDefault,
                      "promptShown" to promptShown,
                      "activityResultReceived" to activityResultReceived,
                      "resultCode" to resultCode
              )
      )
    } else {
      promise.resolve(isDefaultSmsApp)
    }
  }

  private fun launchDefaultSmsRoleRequest(promise: Promise, detailed: Boolean) {
    val ctx = context
    if (IngestPendingQueue.isDefaultSmsApp(ctx)) {
      hasResolvedDefaultSmsPromptInSession = true
      resolveRolePromise(
              promise = promise,
              detailed = detailed,
              isDefaultSmsApp = true,
              alreadyDefault = true,
              promptShown = false,
              activityResultReceived = false,
              resultCode = Activity.RESULT_OK
      )
      return
    }

    val activity = appContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      resolveRolePromise(
              promise = promise,
              detailed = detailed,
              isDefaultSmsApp = false,
              alreadyDefault = false,
              promptShown = false,
              activityResultReceived = false,
              resultCode = Activity.RESULT_CANCELED
      )
      return
    }

    val shouldLaunch: Boolean
    synchronized(roleRequestLock) {
      pendingRolePromises.add(promise to detailed)
      if (isRoleRequestInFlight) {
        shouldLaunch = false
      } else {
        isRoleRequestInFlight = true
        shouldLaunch = true
      }
    }

    if (!shouldLaunch) return

    activity.runOnUiThread {
      try {
        val roleIntent: Intent? =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                  val roleManager = ctx.getSystemService(RoleManager::class.java)
                  if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) {
                    roleManager.createRequestRoleIntent(RoleManager.ROLE_SMS)
                  } else {
                    null
                  }
                } else {
                  null
                }

        val targetIntent =
                roleIntent
                        ?: Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT).apply {
                          putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, ctx.packageName)
                        }

        activity.startActivityForResult(targetIntent, REQ_CODE_DEFAULT_SMS_ROLE)
      } catch (_: Throwable) {
        val pending: List<Pair<Promise, Boolean>>
        synchronized(roleRequestLock) {
          pending = pendingRolePromises.toList()
          pendingRolePromises.clear()
          isRoleRequestInFlight = false
        }
        for ((pendingPromise, isDetailed) in pending) {
          resolveRolePromise(
                  promise = pendingPromise,
                  detailed = isDetailed,
                  isDefaultSmsApp = false,
                  alreadyDefault = false,
                  promptShown = false,
                  activityResultReceived = false,
                  resultCode = Activity.RESULT_CANCELED
          )
        }
      }
    }
  }

  private fun hasPermission(ctx: Context, permission: String): Boolean {
    return ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED
  }

  private fun normalizeAddrComparable(raw: String): String {
    val trimmed = raw.trim()
    val digits = trimmed.filter { it.isDigit() }
    return if (digits.length >= 7) digits.takeLast(10) else trimmed.lowercase()
  }

  private fun deleteByIdsInChunks(
          ctx: Context,
          uri: Uri,
          idColumn: String,
          ids: List<String>
  ): Int {
    if (ids.isEmpty()) return 0
    var deleted = 0
    val chunkSize = 150
    var idx = 0
    while (idx < ids.size) {
      val batch = ids.subList(idx, minOf(idx + chunkSize, ids.size))
      val placeholders = batch.joinToString(",") { "?" }
      deleted +=
              try {
                ctx.contentResolver.delete(
                        uri,
                        "$idColumn IN ($placeholders)",
                        batch.toTypedArray()
                )
              } catch (_: Throwable) {
                0
              }
      idx += chunkSize
    }
    return deleted
  }

  override fun definition() = ModuleDefinition {
    Name("AndroidIngest")

    Events("onIncomingMessage", "onNotificationAction")

    OnStartObserving {
      IngestPendingQueue.setForeground(true)
      IngestPendingQueue.setEmitter { payload ->
        if (!appContext.hasActiveReactInstance) {
          return@setEmitter false
        }
        sendEvent("onIncomingMessage", payload.toMap())
        true
      }
      IngestPendingQueue.setActionEmitter { action ->
        if (!appContext.hasActiveReactInstance) {
          return@setActionEmitter false
        }
        sendEvent("onNotificationAction", action.toMap())
        true
      }
    }

    OnStopObserving {
      IngestPendingQueue.setEmitter(null)
      IngestPendingQueue.setActionEmitter(null)
    }

    OnActivityEntersForeground { IngestPendingQueue.setForeground(true) }

    OnActivityEntersBackground { IngestPendingQueue.setForeground(false) }

    OnDestroy {
      IngestPendingQueue.setForeground(false)
      IngestPendingQueue.setEmitter(null)
      IngestPendingQueue.setActionEmitter(null)
      val pending: List<Pair<Promise, Boolean>>
      synchronized(roleRequestLock) {
        pending = pendingRolePromises.toList()
        pendingRolePromises.clear()
        isRoleRequestInFlight = false
      }
      for ((pendingPromise, isDetailed) in pending) {
        resolveRolePromise(
                promise = pendingPromise,
                detailed = isDetailed,
                isDefaultSmsApp = false,
                alreadyDefault = false,
                promptShown = false,
                activityResultReceived = false,
                resultCode = Activity.RESULT_CANCELED
        )
      }
    }

    OnActivityResult { sender, payload ->
      if (payload.requestCode == REQ_CODE_DEFAULT_SMS_ROLE) {
        val pending: List<Pair<Promise, Boolean>>
        synchronized(roleRequestLock) {
          pending = pendingRolePromises.toList()
          pendingRolePromises.clear()
          isRoleRequestInFlight = false
        }
        val ctx = appContext.reactContext ?: sender
        val granted =
                try {
                  IngestPendingQueue.isDefaultSmsApp(ctx) ||
                          payload.resultCode == Activity.RESULT_OK
                } catch (_: Throwable) {
                  false
                }
        hasResolvedDefaultSmsPromptInSession = true
        for ((pendingPromise, isDetailed) in pending) {
          resolveRolePromise(
                  promise = pendingPromise,
                  detailed = isDetailed,
                  isDefaultSmsApp = granted,
                  alreadyDefault = false,
                  promptShown = true,
                  activityResultReceived = true,
                  resultCode = payload.resultCode
          )
        }
      }
    }

    Function("isDefaultSmsApp") { IngestPendingQueue.isDefaultSmsApp(context) }

    Function("isDefaultSmsRoleSupported") {
      val ctx = context
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val roleManager = ctx.getSystemService(RoleManager::class.java)
        if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) {
          return@Function true
        }
      }
      val legacyIntent =
              Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT).apply {
                putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, ctx.packageName)
              }
      legacyIntent.resolveActivity(ctx.packageManager) != null
    }

    Function("hasResolvedDefaultSmsPrompt") {
      hasResolvedDefaultSmsPromptInSession || IngestPendingQueue.isDefaultSmsApp(context)
    }

    AsyncFunction("requestDefaultSmsRole") { promise: Promise ->
      launchDefaultSmsRoleRequest(promise, detailed = false)
    }

    AsyncFunction("requestDefaultSmsRoleDetailed") { promise: Promise ->
      launchDefaultSmsRoleRequest(promise, detailed = true)
    }

    Function("openDefaultSmsSettings") {
      val ctx = context
      val candidates =
              listOf(
                      Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
                      Intent(
                              Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                              Uri.fromParts("package", ctx.packageName, null)
                      )
              )
      val currentActivity = appContext.currentActivity
      for (candidate in candidates) {
        try {
          if (currentActivity != null) {
            currentActivity.startActivity(candidate)
          } else {
            ctx.startActivity(candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          }
          return@Function true
        } catch (_: Throwable) {
          // Try next settings intent
        }
      }
      false
    }

    Function("canPostNotifications") {
      SmsNotificationHelper.hasPostNotificationsPermission(context)
    }

    Function("openAppNotificationSettings") {
      val ctx = context
      try {
        val intent =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                  Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
                  }
                } else {
                  Intent(
                          Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                          Uri.fromParts("package", ctx.packageName, null)
                  )
                }
        val currentActivity = appContext.currentActivity
        if (currentActivity != null) {
          currentActivity.startActivity(intent)
        } else {
          ctx.startActivity(intent.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) })
        }
      } catch (_: Throwable) {
        val fallback =
                Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", ctx.packageName, null)
                        )
                        .apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        ctx.startActivity(fallback)
      }
    }

    AsyncFunction("getHistoricalSms") { sinceTimestamp: Long?, limit: Int? ->
      val ctx = context
      if (!hasPermission(ctx, Manifest.permission.READ_SMS)) {
        throw SecurityException("READ_SMS permission not granted")
      }

      val effectiveSince = sinceTimestamp ?: (System.currentTimeMillis() - 90L * 86_400_000L)
      val maxRows = (limit ?: 2500).coerceIn(1, 5000)
      val collected = ArrayList<IngestMessageRecord>()

      // 1. Read standard Android Telephony SMS (INBOX, SENT, OUTBOX & FAILED)
      val smsProjection =
              arrayOf(
                      Telephony.Sms._ID,
                      Telephony.Sms.ADDRESS,
                      Telephony.Sms.BODY,
                      Telephony.Sms.DATE,
                      Telephony.Sms.TYPE,
                      Telephony.Sms.READ,
                      Telephony.Sms.SUBSCRIPTION_ID
              )

      ctx.contentResolver.query(
                      Telephony.Sms.CONTENT_URI,
                      smsProjection,
                      "${Telephony.Sms.DATE} >= ? AND (${Telephony.Sms.TYPE} = ? OR ${Telephony.Sms.TYPE} = ? OR ${Telephony.Sms.TYPE} = ? OR ${Telephony.Sms.TYPE} = ?)",
                      arrayOf(
                              effectiveSince.toString(),
                              Telephony.Sms.MESSAGE_TYPE_INBOX.toString(),
                              Telephony.Sms.MESSAGE_TYPE_SENT.toString(),
                              Telephony.Sms.MESSAGE_TYPE_OUTBOX.toString(),
                              Telephony.Sms.MESSAGE_TYPE_FAILED.toString()
                      ),
                      "${Telephony.Sms.DATE} DESC"
              )
              ?.use { cursor ->
                val idIdx = cursor.getColumnIndex(Telephony.Sms._ID)
                val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
                val bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY)
                val dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE)
                val typeIdx = cursor.getColumnIndex(Telephony.Sms.TYPE)
                val readIdx = cursor.getColumnIndex(Telephony.Sms.READ)
                val subIdIdx = cursor.getColumnIndex(Telephony.Sms.SUBSCRIPTION_ID)

                while (cursor.moveToNext() && collected.size < maxRows) {
                  val id = if (idIdx >= 0) cursor.getLong(idIdx) else 0L
                  val address = if (addrIdx >= 0) cursor.getString(addrIdx) ?: "SMS" else "SMS"
                  val body = if (bodyIdx >= 0) cursor.getString(bodyIdx) ?: "" else ""
                  val dateMs =
                          if (dateIdx >= 0) cursor.getLong(dateIdx) else System.currentTimeMillis()
                  val type =
                          if (typeIdx >= 0) cursor.getInt(typeIdx)
                          else Telephony.Sms.MESSAGE_TYPE_INBOX
                  val isOutbound = type != Telephony.Sms.MESSAGE_TYPE_INBOX
                  val isRead =
                          isOutbound || (if (readIdx >= 0) cursor.getInt(readIdx) == 1 else false)
                  val subId =
                          if (subIdIdx >= 0 && !cursor.isNull(subIdIdx))
                            cursor.getInt(subIdIdx).takeIf { it >= 0 }
                          else null
                  val status =
                          when (type) {
                            Telephony.Sms.MESSAGE_TYPE_INBOX -> "received"
                            Telephony.Sms.MESSAGE_TYPE_SENT -> "sent"
                            Telephony.Sms.MESSAGE_TYPE_OUTBOX -> "sending"
                            Telephony.Sms.MESSAGE_TYPE_FAILED -> "failed"
                            else -> "sent"
                          }

                  if (body.isBlank()) continue

                  collected.add(
                          IngestMessageRecord(
                                  source = "sms",
                                  sender = address,
                                  body = body,
                                  timestampMillis = dateMs,
                                  direction = if (isOutbound) "outbound" else "inbound",
                                  isRead = isRead,
                                  deliveryStatus = status,
                                  systemSmsId = if (id > 0) "sms:$id" else null,
                                  subscriptionId = subId
                          )
                  )
                }
              }

      // 2. Also pull standard MMS messages (text + images) from content://mms
      val remainingBudget = (maxRows - collected.size).coerceAtLeast(0).coerceAtMost(400)
      if (remainingBudget > 0) {
        collected.addAll(MmsPduHelper.queryHistoricalMms(ctx, effectiveSince, remainingBudget))
      }

      // Return chronological oldest -> newest for clean balances, dedup, and chat timelines
      collected.sortBy { it.timestampMillis }
      collected.map { it.toMap() }
    }

    AsyncFunction("drainPendingQueue") { IngestPendingQueue.drain(context) }

    AsyncFunction("drainPendingNotificationActions") { IngestPendingQueue.drainActions(context) }

    AsyncFunction("getSimCards") {
      val ctx = context
      val hasPerm = hasPermission(ctx, Manifest.permission.READ_PHONE_STATE)
      val defaultSubId = SubscriptionManager.getDefaultSmsSubscriptionId()
      if (!hasPerm) {
        return@AsyncFunction mapOf(
                "hasPermission" to false,
                "defaultSubscriptionId" to defaultSubId,
                "sims" to emptyList<Map<String, Any?>>()
        )
      }

      val sims =
              try {
                val subMgr = ctx.getSystemService(SubscriptionManager::class.java)
                val activeList =
                        @Suppress("MissingPermission") subMgr?.activeSubscriptionInfoList.orEmpty()
                activeList.sortedBy { it.simSlotIndex }.map { info ->
                  val slot = info.simSlotIndex + 1
                  val carrier = info.carrierName?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                  val display = info.displayName?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                  val label = carrier ?: display ?: "SIM $slot"
                  mapOf(
                          "subscriptionId" to info.subscriptionId,
                          "slotIndex" to slot,
                          "carrierName" to label,
                          "displayName" to (display ?: label),
                          "isDefault" to (info.subscriptionId == defaultSubId)
                  )
                }
              } catch (_: Throwable) {
                emptyList()
              }

      mapOf("hasPermission" to true, "defaultSubscriptionId" to defaultSubId, "sims" to sims)
    }

    AsyncFunction("sendSms") { addresses: List<String>, body: String, subscriptionId: Int? ->
      val ctx = context
      if (!hasPermission(ctx, Manifest.permission.SEND_SMS)) {
        throw SecurityException("SEND_SMS permission not granted")
      }
      val cleanAddresses = addresses.map { it.trim() }.filter { it.isNotEmpty() }
      require(cleanAddresses.isNotEmpty()) { "At least one recipient address is required" }
      require(body.isNotBlank()) { "Message body cannot be empty" }

      val smsManager = IngestPendingQueue.getSmsManager(ctx, subscriptionId)
      val now = System.currentTimeMillis()
      val isDefault = IngestPendingQueue.isDefaultSmsApp(ctx)
      val requestDelivery = SmsNotificationHelper.isDeliveryStatusEnabled(ctx)
      val insertedIds = ArrayList<String>()

      for ((idx, address) in cleanAddresses.withIndex()) {
        // Save as OUTBOX (sending) first—not SENT—until carrier confirms
        val sysId =
                if (isDefault) {
                  IngestPendingQueue.insertIntoSystemSmsProvider(
                          context = ctx,
                          uri = Telephony.Sms.Outbox.CONTENT_URI,
                          address = address,
                          body = body,
                          timestampMillis = now,
                          type = Telephony.Sms.MESSAGE_TYPE_OUTBOX,
                          read = true,
                          subscriptionId = subscriptionId
                  )
                } else {
                  null
                }
        if (sysId != null) insertedIds.add(sysId)

        val mutabilityFlag =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                  PendingIntent.FLAG_MUTABLE
                } else {
                  0
                }
        val baseReqCode = ((now + idx) % 1_000_000_000L).toInt()

        // sentIntent tells us if carrier accepted or rejected (e.g., no recharge)
        val sentIntent =
                Intent(ctx, SmsSentReceiver::class.java).apply {
                  action = SmsSentReceiver.ACTION_SMS_SENT
                  putExtra(SmsSentReceiver.EXTRA_ADDRESS, address)
                  putExtra(SmsSentReceiver.EXTRA_BODY, body)
                  putExtra(SmsSentReceiver.EXTRA_SENT_AT, now)
                  if (sysId != null) putExtra(SmsSentReceiver.EXTRA_SYSTEM_SMS_ID, sysId)
                }
        val sentPendingIntent =
                PendingIntent.getBroadcast(
                        ctx,
                        baseReqCode,
                        sentIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or mutabilityFlag
                )

        val deliveryPendingIntent =
                if (requestDelivery) {
                  val deliveryIntent =
                          Intent(ctx, SmsDeliveryReceiver::class.java).apply {
                            action = SmsDeliveryReceiver.ACTION_SMS_DELIVERED
                            putExtra(SmsDeliveryReceiver.EXTRA_ADDRESS, address)
                            putExtra(SmsDeliveryReceiver.EXTRA_BODY, body)
                            putExtra(SmsDeliveryReceiver.EXTRA_SENT_AT, now)
                            if (sysId != null)
                                    putExtra(SmsDeliveryReceiver.EXTRA_SYSTEM_SMS_ID, sysId)
                          }
                  PendingIntent.getBroadcast(
                          ctx,
                          baseReqCode + 1000,
                          deliveryIntent,
                          PendingIntent.FLAG_UPDATE_CURRENT or mutabilityFlag
                  )
                } else {
                  null
                }

        val parts = smsManager.divideMessage(body)
        if (parts.size > 1) {
          val sentIntents =
                  ArrayList<PendingIntent?>(parts.size).apply {
                    for (partIdx in 0 until parts.size) {
                      add(if (partIdx == parts.lastIndex) sentPendingIntent else null)
                    }
                  }
          val deliveryIntents =
                  if (deliveryPendingIntent != null) {
                    ArrayList<PendingIntent?>(parts.size).apply {
                      for (partIdx in 0 until parts.size) {
                        add(if (partIdx == parts.lastIndex) deliveryPendingIntent else null)
                      }
                    }
                  } else {
                    null
                  }
          smsManager.sendMultipartTextMessage(address, null, parts, sentIntents, deliveryIntents)
        } else {
          smsManager.sendTextMessage(address, null, body, sentPendingIntent, deliveryPendingIntent)
        }
      }

      SmsNotificationHelper.playSendFeedbackSound(ctx)

      mapOf(
              "status" to "sending",
              "persistedToSystem" to (insertedIds.isNotEmpty()),
              "systemSmsIds" to insertedIds,
              "recipientCount" to cleanAddresses.size
      )
    }

    AsyncFunction("sendMms") {
            addresses: List<String>,
            body: String,
            mediaUri: String?,
            subscriptionId: Int? ->
      val ctx = context
      if (!hasPermission(ctx, Manifest.permission.SEND_SMS)) {
        throw SecurityException("SEND_SMS permission not granted")
      }
      val cleanAddresses = addresses.map { it.trim() }.filter { it.isNotEmpty() }
      require(cleanAddresses.isNotEmpty()) { "At least one recipient address is required" }

      try {
        val pduUri = MmsPduHelper.buildMmsPduContentUri(ctx, cleanAddresses, body, mediaUri)
        val smsManager = IngestPendingQueue.getSmsManager(ctx, subscriptionId)
        val flags = PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
        val sentPendingIntent =
                PendingIntent.getBroadcast(
                        ctx,
                        (System.currentTimeMillis() % Int.MAX_VALUE).toInt(),
                        Intent("${ctx.packageName}.MMS_SENT"),
                        flags
                )
        smsManager.sendMultimediaMessage(ctx, pduUri, null, null, sentPendingIntent)
        SmsNotificationHelper.playSendFeedbackSound(ctx)

        mapOf(
                "status" to "sent",
                "usedFallbackIntent" to false,
                "message" to "MMS handed to carrier SmsManager."
        )
      } catch (err: Throwable) {
        mapOf(
                "status" to "carrier_unavailable",
                "usedFallbackIntent" to false,
                "message" to (err.message ?: "Carrier MMS configuration unavailable")
        )
      }
    }

    AsyncFunction("launchMmsIntentFallback") {
            addresses: List<String>,
            body: String,
            mediaUri: String? ->
      val ctx = context
      val cleanAddresses = addresses.map { it.trim() }.filter { it.isNotEmpty() }
      try {
        val intent =
                if (!mediaUri.isNullOrBlank()) {
                  Intent(Intent.ACTION_SEND).apply {
                    type = "image/*"
                    putExtra(Intent.EXTRA_STREAM, Uri.parse(mediaUri))
                    putExtra("address", cleanAddresses.joinToString(";"))
                    if (body.isNotBlank()) putExtra(Intent.EXTRA_TEXT, body)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                  }
                } else {
                  Intent(
                                  Intent.ACTION_SENDTO,
                                  Uri.parse("smsto:${cleanAddresses.joinToString(",")}")
                          )
                          .apply {
                            putExtra("sms_body", body)
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                          }
                }
        val activity = appContext.currentActivity
        if (activity != null) {
          activity.startActivity(Intent.createChooser(intent, "Send MMS"))
        } else {
          ctx.startActivity(intent)
        }
        true
      } catch (_: Throwable) {
        false
      }
    }

    AsyncFunction("markThreadRead") { address: String ->
      val ctx = context
      SmsNotificationHelper.cancelThreadNotification(ctx, address)
      if (!IngestPendingQueue.isDefaultSmsApp(ctx)) {
        return@AsyncFunction false
      }
      try {
        val values =
                ContentValues().apply {
                  put(Telephony.Sms.READ, 1)
                  put(Telephony.Sms.SEEN, 1)
                }
        ctx.contentResolver.update(
                Telephony.Sms.Inbox.CONTENT_URI,
                values,
                "${Telephony.Sms.ADDRESS} = ? AND ${Telephony.Sms.READ} = 0",
                arrayOf(address)
        )
        true
      } catch (_: Throwable) {
        false
      }
    }

    AsyncFunction("deleteSystemMessages") { items: List<Map<String, Any?>> ->
      val ctx = context
      if (!IngestPendingQueue.isDefaultSmsApp(ctx)) {
        return@AsyncFunction mapOf("deletedCount" to 0, "isDefaultSmsApp" to false)
      }

      var deletedCount = 0
      val touchedAddresses = HashSet<String>()

      for (item in items) {
        val sysId = (item["systemSmsId"] as? String)?.trim().orEmpty()
        val addr = (item["address"] as? String)?.trim().orEmpty()
        val body = (item["body"] as? String)?.trim().orEmpty()
        val receivedAt = (item["receivedAt"] as? Number)?.toLong() ?: 0L
        if (addr.isNotEmpty()) touchedAddresses.add(addr)

        var deletedForItem = 0
        if (sysId.startsWith("sms:")) {
          val idVal = sysId.removePrefix("sms:").trim()
          if (idVal.isNotEmpty()) {
            deletedForItem +=
                    try {
                      ctx.contentResolver.delete(
                              Telephony.Sms.CONTENT_URI,
                              "${Telephony.Sms._ID} = ?",
                              arrayOf(idVal)
                      )
                    } catch (_: Throwable) {
                      0
                    }
          }
        } else if (sysId.startsWith("mms:")) {
          val idVal = sysId.removePrefix("mms:").trim()
          if (idVal.isNotEmpty()) {
            deletedForItem +=
                    try {
                      ctx.contentResolver.delete(
                              Telephony.Mms.CONTENT_URI,
                              "${Telephony.Mms._ID} = ?",
                              arrayOf(idVal)
                      )
                    } catch (_: Throwable) {
                      0
                    }
          }
        }

        if (deletedForItem == 0 &&
                        receivedAt > 0L &&
                        hasPermission(ctx, Manifest.permission.READ_SMS)
        ) {
          val normTarget = if (addr.isNotEmpty()) normalizeAddrComparable(addr) else ""
          val matchedSmsIds = ArrayList<String>()
          try {
            ctx.contentResolver.query(
                            Telephony.Sms.CONTENT_URI,
                            arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY),
                            "${Telephony.Sms.DATE} BETWEEN ? AND ?",
                            arrayOf(
                                    (receivedAt - 3500L).toString(),
                                    (receivedAt + 3500L).toString()
                            ),
                            null
                    )
                    ?.use { cursor ->
                      val idIdx = cursor.getColumnIndex(Telephony.Sms._ID)
                      val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
                      val bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY)
                      while (cursor.moveToNext()) {
                        val rowId = if (idIdx >= 0) cursor.getLong(idIdx).toString() else continue
                        val rowAddr = if (addrIdx >= 0) cursor.getString(addrIdx).orEmpty() else ""
                        val rowBody =
                                if (bodyIdx >= 0) cursor.getString(bodyIdx)?.trim().orEmpty()
                                else ""
                        val addrOk =
                                normTarget.isEmpty() ||
                                        normalizeAddrComparable(rowAddr) == normTarget
                        val bodyOk = body.isEmpty() || rowBody == body
                        if (addrOk && bodyOk) {
                          matchedSmsIds.add(rowId)
                        }
                      }
                    }
          } catch (_: Throwable) {
            // Keep resilient
          }
          if (matchedSmsIds.isNotEmpty()) {
            deletedForItem +=
                    deleteByIdsInChunks(
                            ctx,
                            Telephony.Sms.CONTENT_URI,
                            Telephony.Sms._ID,
                            matchedSmsIds
                    )
          }
        }

        deletedCount += deletedForItem
      }

      for (addr in touchedAddresses) {
        SmsNotificationHelper.cancelThreadNotification(ctx, addr)
      }

      mapOf("deletedCount" to deletedCount, "isDefaultSmsApp" to true)
    }

    AsyncFunction("deleteSystemThread") { addresses: List<String>, systemSmsIds: List<String> ->
      val ctx = context
      if (!IngestPendingQueue.isDefaultSmsApp(ctx)) {
        return@AsyncFunction mapOf("deletedCount" to 0, "isDefaultSmsApp" to false)
      }

      val smsIds = ArrayList<String>()
      val mmsIds = ArrayList<String>()
      for (rawId in systemSmsIds) {
        val clean = rawId.trim()
        if (clean.startsWith("sms:")) {
          val idVal = clean.removePrefix("sms:").trim()
          if (idVal.isNotEmpty()) smsIds.add(idVal)
        } else if (clean.startsWith("mms:")) {
          val idVal = clean.removePrefix("mms:").trim()
          if (idVal.isNotEmpty()) mmsIds.add(idVal)
        }
      }

      var deletedCount = 0
      deletedCount += deleteByIdsInChunks(ctx, Telephony.Sms.CONTENT_URI, Telephony.Sms._ID, smsIds)
      deletedCount += deleteByIdsInChunks(ctx, Telephony.Mms.CONTENT_URI, Telephony.Mms._ID, mmsIds)

      val normalizedTargets =
              addresses.map { normalizeAddrComparable(it) }.filter { it.isNotEmpty() }.toSet()

      if (normalizedTargets.isNotEmpty() && hasPermission(ctx, Manifest.permission.READ_SMS)) {
        val extraSmsIds = ArrayList<String>()
        try {
          ctx.contentResolver.query(
                          Telephony.Sms.CONTENT_URI,
                          arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS),
                          null,
                          null,
                          null
                  )
                  ?.use { cursor ->
                    val idIdx = cursor.getColumnIndex(Telephony.Sms._ID)
                    val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
                    while (cursor.moveToNext()) {
                      val rowId = if (idIdx >= 0) cursor.getLong(idIdx).toString() else continue
                      val rowAddr = if (addrIdx >= 0) cursor.getString(addrIdx).orEmpty() else ""
                      if (normalizedTargets.contains(normalizeAddrComparable(rowAddr))) {
                        extraSmsIds.add(rowId)
                      }
                    }
                  }
        } catch (_: Throwable) {
          // Keep resilient
        }
        if (extraSmsIds.isNotEmpty()) {
          deletedCount +=
                  deleteByIdsInChunks(
                          ctx,
                          Telephony.Sms.CONTENT_URI,
                          Telephony.Sms._ID,
                          extraSmsIds
                  )
        }
      }

      for (addr in addresses) {
        if (addr.isNotBlank()) {
          SmsNotificationHelper.cancelThreadNotification(ctx, addr)
        }
      }

      mapOf("deletedCount" to deletedCount, "isDefaultSmsApp" to true)
    }

    AsyncFunction("getEmergencyAlerts") {
      val ctx = context
      val alerts = ArrayList<Map<String, Any?>>()
      try {
        ctx.contentResolver.query(
                        Uri.parse("content://cellbroadcasts"),
                        null,
                        null,
                        null,
                        "date DESC"
                )
                ?.use { cursor ->
                  val idIdx = cursor.getColumnIndex("_id")
                  val bodyIdx = cursor.getColumnIndex("body")
                  val dateIdx = cursor.getColumnIndex("date")
                  val severityIdx = cursor.getColumnIndex("cmas_severity")
                  val categoryIdx = cursor.getColumnIndex("service_category")

                  while (cursor.moveToNext() && alerts.size < 200) {
                    val rowId = if (idIdx >= 0) cursor.getLong(idIdx).toString() else continue
                    val body = if (bodyIdx >= 0) cursor.getString(bodyIdx).orEmpty().trim() else ""
                    if (body.isEmpty()) continue
                    val dateMs =
                            if (dateIdx >= 0) cursor.getLong(dateIdx)
                            else System.currentTimeMillis()
                    val cmasSeverity = if (severityIdx >= 0) cursor.getInt(severityIdx) else -1
                    val serviceCat = if (categoryIdx >= 0) cursor.getInt(categoryIdx) else -1

                    val severity =
                            when {
                              cmasSeverity == 0 -> "extreme"
                              cmasSeverity == 1 -> "severe"
                              serviceCat in 4370..4399 &&
                                      body.contains("test", ignoreCase = true) -> "test"
                              else -> "public"
                            }
                    val title =
                            when (severity) {
                              "extreme" -> "Extreme Emergency Alert"
                              "severe" -> "Severe Emergency Alert"
                              "test" -> "Emergency Alert Test"
                              else -> "Government Emergency Alert"
                            }

                    alerts.add(
                            mapOf(
                                    "id" to "cb:$rowId",
                                    "title" to title,
                                    "body" to body,
                                    "receivedAt" to dateMs,
                                    "severity" to severity,
                                    "source" to "cell_broadcast"
                            )
                    )
                  }
                }
      } catch (_: Throwable) {
        // content://cellbroadcasts requires privileged permission on newer Android builds
      }
      alerts
    }

    AsyncFunction("deleteSystemEmergencyAlert") { broadcastId: String ->
      val ctx = context
      val rawId = broadcastId.removePrefix("cb:").trim()
      if (rawId.isEmpty()) return@AsyncFunction false
      try {
        val deleted =
                ctx.contentResolver.delete(
                        Uri.parse("content://cellbroadcasts"),
                        "_id = ?",
                        arrayOf(rawId)
                )
        deleted > 0
      } catch (_: Throwable) {
        false
      }
    }

    Function("openEmergencyAlertsSettings") {
      val ctx = context
      val candidates =
              listOf(
                      Intent("android.settings.WIRELESS_EMERGENCY_ALERT_SETTINGS"),
                      Intent().setComponent(
                                      ComponentName(
                                              "com.google.android.cellbroadcastreceiver",
                                              "com.android.cellbroadcastreceiver.CellBroadcastListActivity"
                                      )
                              ),
                      Intent().setComponent(
                                      ComponentName(
                                              "com.android.cellbroadcastreceiver",
                                              "com.android.cellbroadcastreceiver.CellBroadcastListActivity"
                                      )
                              ),
                      Intent().setComponent(
                                      ComponentName(
                                              "com.google.android.cellbroadcastreceiver",
                                              "com.android.cellbroadcastreceiver.CellBroadcastSettings"
                                      )
                              ),
                      Intent().setComponent(
                                      ComponentName(
                                              "com.android.cellbroadcastreceiver",
                                              "com.android.cellbroadcastreceiver.CellBroadcastSettings"
                                      )
                              ),
                      Intent(Settings.ACTION_SETTINGS)
              )

      val currentActivity = appContext.currentActivity
      for (candidate in candidates) {
        try {
          if (currentActivity != null) {
            currentActivity.startActivity(candidate)
          } else {
            ctx.startActivity(candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          }
          return@Function true
        } catch (_: Throwable) {
          // Try next intent candidate
        }
      }
      false
    }

    Function("setNotificationPreferences") { prefs: Map<String, Any?> ->
      val showOnLockScreen = (prefs["showOnLockScreen"] as? Boolean) ?: true
      val deliveryStatus = (prefs["deliveryStatus"] as? Boolean) ?: true
      val deliverySound = (prefs["deliverySound"] as? Boolean) ?: true
      val groupNotifications = (prefs["groupNotifications"] as? Boolean) ?: true
      SmsNotificationHelper.setPrefs(
              context = context,
              showOnLockScreen = showOnLockScreen,
              deliveryStatus = deliveryStatus,
              deliverySound = deliverySound,
              groupNotifications = groupNotifications
      )
    }

    Function("getNotificationPreferences") {
      val current = SmsNotificationHelper.getPrefs(context)
      mapOf(
              "showOnLockScreen" to current.showOnLockScreen,
              "deliveryStatus" to current.deliveryStatus,
              "deliverySound" to current.deliverySound,
              "groupNotifications" to current.groupNotifications
      )
    }

    Function("playSendFeedbackSound") { SmsNotificationHelper.playSendFeedbackSound(context) }
  }
}
