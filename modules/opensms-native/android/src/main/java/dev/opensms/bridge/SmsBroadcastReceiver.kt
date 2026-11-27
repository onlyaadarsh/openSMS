package dev.opensms.bridge

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Listens for incoming SMS broadcasts and routes concatenated message bodies
 * to the local on-device parser bus.
 */
class SmsBroadcastReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
    if (messages.isNullOrEmpty()) return

    val groupedBodies = LinkedHashMap<String, StringBuilder>()
    val timestamps = HashMap<String, Long>()

    for (sms in messages) {
      val sender = sms.displayOriginatingAddress ?: sms.originatingAddress ?: "SMS"
      val body = sms.displayMessageBody ?: sms.messageBody ?: ""
      val builder = groupedBodies.getOrPut(sender) { StringBuilder() }
      builder.append(body)
      if (!timestamps.containsKey(sender)) {
        timestamps[sender] = sms.timestampMillis.takeIf { it > 0 } ?: System.currentTimeMillis()
      }
    }

    for ((sender, bodyBuilder) in groupedBodies) {
      val text = bodyBuilder.toString().trim()
      if (text.isEmpty()) continue
      OpenSmsEventBus.dispatch(
        context,
        IncomingPayload(
          source = "sms",
          sender = sender,
          body = text,
          receivedAt = timestamps[sender] ?: System.currentTimeMillis()
        )
      )
    }
  }
}
