package dev.opensms.ingest

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import android.telephony.SmsMessage

/**
 * Receives carrier SMS delivery reports when Delivery Status is enabled,
 * marks the message as delivered in Android's Telephony provider + openSMS queue,
 * and plays the delivery confirmation tone if enabled.
 */
class SmsDeliveryReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    if (intent.action != ACTION_SMS_DELIVERED) return

    val pdu = intent.getByteArrayExtra("pdu")
    val format = intent.getStringExtra("format")
    var statusComplete = resultCode == Activity.RESULT_OK
    if (pdu != null) {
      try {
        val msg = SmsMessage.createFromPdu(pdu, format)
        if (msg != null) {
          // Telephony.Sms.STATUS_COMPLETE is 0; status < 32 indicates delivery completed
          statusComplete = msg.status == Telephony.Sms.STATUS_COMPLETE || msg.status < 32
        }
      } catch (_: Throwable) {
        // Fallback to resultCode
      }
    }
    if (!statusComplete) return

    val address = intent.getStringExtra(EXTRA_ADDRESS).orEmpty().trim()
    val body = intent.getStringExtra(EXTRA_BODY).orEmpty()
    val sentAt = intent.getLongExtra(EXTRA_SENT_AT, System.currentTimeMillis())
    val systemSmsId = intent.getStringExtra(EXTRA_SYSTEM_SMS_ID)?.trim()?.takeIf { it.isNotEmpty() }

    if (systemSmsId != null && systemSmsId.startsWith("sms:") && IngestPendingQueue.isDefaultSmsApp(context)) {
      val rowId = systemSmsId.removePrefix("sms:").trim()
      if (rowId.isNotEmpty()) {
        try {
          val values = ContentValues().apply {
            put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_COMPLETE)
          }
          context.contentResolver.update(
            Telephony.Sms.CONTENT_URI,
            values,
            "${Telephony.Sms._ID} = ?",
            arrayOf(rowId)
          )
        } catch (_: Throwable) {
          // Safe no-op
        }
      }
    }

    if (address.isNotEmpty()) {
      IngestPendingQueue.dispatch(
        context,
        IngestMessageRecord(
          source = "sms",
          sender = address,
          body = body,
          timestampMillis = sentAt,
          direction = "outbound",
          isRead = true,
          deliveryStatus = "delivered",
          systemSmsId = systemSmsId
        )
      )
    }
  }

  companion object {
    const val ACTION_SMS_DELIVERED = "dev.opensms.ingest.SMS_DELIVERED"
    const val EXTRA_ADDRESS = "opensms_address"
    const val EXTRA_BODY = "opensms_body"
    const val EXTRA_SENT_AT = "opensms_sent_at"
    const val EXTRA_SYSTEM_SMS_ID = "opensms_system_sms_id"
  }
}
