package dev.opensms.ingest

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Captures incoming SMS_RECEIVED broadcasts when another app (e.g. Google Messages)
 * is the Default SMS Handler. Skips processing if openSMS holds the Default SMS role
 * because SmsDeliverReceiver handles SMS_DELIVER in that case.
 */
class SmsBroadcastReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    if (IngestPendingQueue.isDefaultSmsApp(context)) return

    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
    if (messages.isNullOrEmpty()) return
    val subscriptionId = IngestPendingQueue.extractSubscriptionId(intent)

    val groupedBodies = LinkedHashMap<String, StringBuilder>()
    val groupedTimestamps = HashMap<String, Long>()

    for (sms in messages) {
      val originatingAddress =
        sms.originatingAddress?.takeIf { it.isNotBlank() }
          ?: sms.displayOriginatingAddress?.takeIf { it.isNotBlank() }
          ?: "SMS"
      val partBody = sms.messageBody ?: sms.displayMessageBody ?: ""

      groupedBodies.getOrPut(originatingAddress) { StringBuilder() }.append(partBody)
      if (!groupedTimestamps.containsKey(originatingAddress)) {
        groupedTimestamps[originatingAddress] =
          sms.timestampMillis.takeIf { it > 0 } ?: System.currentTimeMillis()
      }
    }

    for ((originatingAddress, bodyBuilder) in groupedBodies) {
      val messageBody = bodyBuilder.toString().trim()
      if (messageBody.isEmpty()) continue
      val timestampMillis = groupedTimestamps[originatingAddress] ?: System.currentTimeMillis()

      IngestPendingQueue.dispatch(
        context,
        IngestMessageRecord(
          source = "sms",
          sender = originatingAddress,
          body = messageBody,
          timestampMillis = timestampMillis,
          direction = "inbound",
          isRead = false,
          deliveryStatus = "received",
          subscriptionId = subscriptionId
        )
      )
    }
  }
}
