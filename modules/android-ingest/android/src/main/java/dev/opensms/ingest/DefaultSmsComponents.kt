package dev.opensms.ingest

import android.app.Activity
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.IBinder
import android.provider.Telephony

/**
 * 1/4 Mandatory Default SMS Receiver: handles SMS_DELIVER when openSMS holds ROLE_SMS,
 * persists incoming SMS into Android's standard content://sms/inbox provider so messages
 * remain visible if the user switches SMS apps, and dispatches to openSMS local ingestion.
 */
class SmsDeliverReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    if (intent.action != Telephony.Sms.Intents.SMS_DELIVER_ACTION) return

    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
    if (messages.isNullOrEmpty()) return
    val subscriptionId = IngestPendingQueue.extractSubscriptionId(intent)

    val groupedBodies = LinkedHashMap<String, StringBuilder>()
    val groupedTimestamps = HashMap<String, Long>()

    for (sms in messages) {
      val addr =
        sms.originatingAddress?.takeIf { it.isNotBlank() }
          ?: sms.displayOriginatingAddress?.takeIf { it.isNotBlank() }
          ?: "SMS"
      val part = sms.messageBody ?: sms.displayMessageBody ?: ""
      groupedBodies.getOrPut(addr) { StringBuilder() }.append(part)
      if (!groupedTimestamps.containsKey(addr)) {
        groupedTimestamps[addr] =
          sms.timestampMillis.takeIf { it > 0 } ?: System.currentTimeMillis()
      }
    }

    for ((address, builder) in groupedBodies) {
      val body = builder.toString().trim()
      if (body.isEmpty()) continue
      val ts = groupedTimestamps[address] ?: System.currentTimeMillis()

      val sysId = IngestPendingQueue.insertIntoSystemSmsProvider(
        context = context,
        uri = Telephony.Sms.Inbox.CONTENT_URI,
        address = address,
        body = body,
        timestampMillis = ts,
        type = Telephony.Sms.MESSAGE_TYPE_INBOX,
        read = false,
        subscriptionId = subscriptionId
      )

      IngestPendingQueue.dispatch(
        context,
        IngestMessageRecord(
          source = "sms",
          sender = address,
          body = body,
          timestampMillis = ts,
          direction = "inbound",
          isRead = false,
          deliveryStatus = "received",
          systemSmsId = sysId,
          subscriptionId = subscriptionId
        )
      )

      SmsNotificationHelper.showIncomingMessageNotification(
        context = context,
        address = address,
        body = body,
        isMms = false,
        systemSmsId = sysId,
        receivedAt = ts
      )
    }
  }
}

/**
 * 2/4 Mandatory Default SMS Receiver: registers WAP_PUSH_DELIVER so Android
 * recognizes openSMS as eligible for the Default SMS role.
 */
class MmsDeliverReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    if (intent.action != Telephony.Sms.Intents.WAP_PUSH_DELIVER_ACTION) return

    val previewBody = "[Incoming MMS received — open thread or sync inbox to view attachment]"
    val subscriptionId = IngestPendingQueue.extractSubscriptionId(intent)

    // Notify JS layer so standard Telephony sync / refresh can surface incoming MMS alerts.
    IngestPendingQueue.dispatch(
      context,
      IngestMessageRecord(
        source = "mms",
        sender = "MMS Message",
        body = previewBody,
        timestampMillis = System.currentTimeMillis(),
        direction = "inbound",
        isRead = false,
        deliveryStatus = "received",
        subscriptionId = subscriptionId
      )
    )

    SmsNotificationHelper.showIncomingMessageNotification(
      context = context,
      address = "MMS Message",
      body = "New MMS message received — tap to open",
      isMms = true
    )
  }
}

/**
 * 3/4 Mandatory Default SMS Service: supports quick SMS replies from incoming call screen.
 */
class HeadlessSmsSendService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == "android.intent.action.RESPOND_VIA_MESSAGE") {
      val uri = intent.data
      val recipients = uri?.schemeSpecificPart
        ?.substringBefore('?')
        ?.split(',', ';')
        ?.map { it.trim() }
        ?.filter { it.isNotEmpty() }
        .orEmpty()
      val message = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()

      if (recipients.isNotEmpty() && message.isNotEmpty()) {
        val smsManager = IngestPendingQueue.getSmsManager(applicationContext)
        val now = System.currentTimeMillis()
        for (addr in recipients) {
          try {
            val parts = smsManager.divideMessage(message)
            if (parts.size > 1) {
              smsManager.sendMultipartTextMessage(addr, null, parts, null, null)
            } else {
              smsManager.sendTextMessage(addr, null, message, null, null)
            }
            val sysId = IngestPendingQueue.insertIntoSystemSmsProvider(
              context = applicationContext,
              uri = Telephony.Sms.Sent.CONTENT_URI,
              address = addr,
              body = message,
              timestampMillis = now,
              type = Telephony.Sms.MESSAGE_TYPE_SENT,
              read = true
            )
            IngestPendingQueue.dispatch(
              applicationContext,
              IngestMessageRecord(
                source = "sms",
                sender = addr,
                body = message,
                timestampMillis = now,
                direction = "outbound",
                isRead = true,
                deliveryStatus = "sent",
                systemSmsId = sysId
              )
            )
          } catch (_: Throwable) {
            // Keep service resilient if carrier cannot send in headless mode.
          }
        }
      }
    }
    stopSelf(startId)
    return START_NOT_STICKY
  }
}

/**
 * 4/4 Mandatory Default SMS Activity: intercepts external sms:/smsto:/mms:/mmsto: intents
 * and routes directly into openSMS's Compose or Chat screen via deep link.
 */
class ComposeProxyActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val data = intent?.data
    val rawAddress = data?.schemeSpecificPart?.substringBefore('?')?.trim().orEmpty()
    val bodyExtra =
      intent?.getStringExtra(Intent.EXTRA_TEXT)
        ?: intent?.getStringExtra("sms_body")
        ?: ""

    val deepLink = if (rawAddress.isNotEmpty()) {
      Uri.Builder()
        .scheme("opensms")
        .authority("chat")
        .appendPath(rawAddress)
        .apply {
          if (bodyExtra.isNotEmpty()) appendQueryParameter("body", bodyExtra)
        }
        .build()
    } else {
      Uri.Builder()
        .scheme("opensms")
        .authority("compose")
        .apply {
          if (bodyExtra.isNotEmpty()) appendQueryParameter("body", bodyExtra)
        }
        .build()
    }

    val forward = Intent(Intent.ACTION_VIEW, deepLink).apply {
      setPackage(packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }

    try {
      startActivity(forward)
    } catch (_: Throwable) {
      packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
    }
    finish()
  }
}
