package dev.opensms.ingest

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.provider.Telephony

class SmsSentReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_SMS_SENT = "dev.opensms.ACTION_SMS_SENT"
        const val EXTRA_SYSTEM_SMS_ID = "extra_system_sms_id"
        const val EXTRA_ADDRESS = "extra_address"
        const val EXTRA_BODY = "extra_body"
        const val EXTRA_SENT_AT = "extra_sent_at"
    }

    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null || intent == null) return
        if (intent.action != ACTION_SMS_SENT) return

        val appCtx = context.applicationContext
        val sysId = intent.getStringExtra(EXTRA_SYSTEM_SMS_ID)
        val address = intent.getStringExtra(EXTRA_ADDRESS).orEmpty()
        val body = intent.getStringExtra(EXTRA_BODY).orEmpty()
        val sentAt = intent.getLongExtra(EXTRA_SENT_AT, System.currentTimeMillis())

        // Activity.RESULT_OK means the carrier accepted the SMS.
        // Anything else (no recharge, no signal, etc.) means it failed.
        val isSuccess = resultCode == Activity.RESULT_OK
        val rawId = sysId?.removePrefix("sms:")?.trim()

        // 1. Update Android's system SMS database (Sent vs Failed)
        if (!rawId.isNullOrEmpty()) {
            try {
                val values =
                        ContentValues().apply {
                            put(
                                    Telephony.Sms.TYPE,
                                    if (isSuccess) Telephony.Sms.MESSAGE_TYPE_SENT
                                    else Telephony.Sms.MESSAGE_TYPE_FAILED
                            )
                            if (!isSuccess) {
                                put(Telephony.Sms.STATUS, Telephony.Sms.STATUS_FAILED)
                            }
                        }
                appCtx.contentResolver.update(
                        Telephony.Sms.CONTENT_URI,
                        values,
                        "${Telephony.Sms._ID} = ?",
                        arrayOf(rawId)
                )
            } catch (_: Throwable) {
                // Safe no-op if message was deleted before callback arrived
            }
        }

        // 2. Tell React Native whether it became "sent" or "failed"
        IngestPendingQueue.dispatch(
                appCtx,
                IngestMessageRecord(
                        source = "sms",
                        sender = address,
                        body = body,
                        timestampMillis = sentAt,
                        direction = "outbound",
                        isRead = true,
                        deliveryStatus = if (isSuccess) "sent" else "failed",
                        systemSmsId = sysId
                )
        )
    }
}
