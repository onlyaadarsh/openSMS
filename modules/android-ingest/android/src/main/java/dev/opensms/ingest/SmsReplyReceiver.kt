package dev.opensms.ingest

import android.Manifest
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Telephony
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat

class SmsReplyReceiver : BroadcastReceiver() {

    companion object {
        const val KEY_TEXT_REPLY = "key_text_reply"
        const val EXTRA_ADDRESS = "extra_sms_address"
        const val ACTION_REPLY = "dev.opensms.ACTION_NOTIFICATION_REPLY"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_REPLY) return

        val address = intent.getStringExtra(EXTRA_ADDRESS)?.trim() ?: return
        val remoteInput = RemoteInput.getResultsFromIntent(intent) ?: return
        val replyText = remoteInput.getCharSequence(KEY_TEXT_REPLY)?.toString()?.trim()
        if (replyText.isNullOrEmpty()) {
            SmsNotificationHelper.cancelThreadNotification(context.applicationContext, address)
            return
        }

        val appCtx = context.applicationContext
        val pendingResult = goAsync()

        Thread {
            try {
                // Mark the incoming thread as read both in Telephony and local pending queue/SQLite.
                markThreadRead(appCtx, address)
                IngestPendingQueue.markPendingMessagesRead(appCtx, address)
                IngestPendingQueue.dispatchAction(
                    appCtx,
                    PendingNotificationAction(type = "mark_read", address = address)
                )

                if (ContextCompat.checkSelfPermission(appCtx, Manifest.permission.SEND_SMS) ==
                    PackageManager.PERMISSION_GRANTED
                ) {
                    sendAndPersistReply(appCtx, address, replyText)
                    SmsNotificationHelper.playSendFeedbackSound(appCtx)
                }
            } catch (_: Throwable) {
                // Fails safely; finally block always clears the notification spinner.
            } finally {
                SmsNotificationHelper.cancelThreadNotification(appCtx, address)
                pendingResult.finish()
            }
        }.start()
    }

    private fun markThreadRead(context: Context, address: String) {
        if (!IngestPendingQueue.isDefaultSmsApp(context)) return
        try {
            val values = ContentValues().apply {
                put(Telephony.Sms.READ, 1)
                put(Telephony.Sms.SEEN, 1)
            }
            context.contentResolver.update(
                Telephony.Sms.Inbox.CONTENT_URI,
                values,
                "${Telephony.Sms.ADDRESS} = ? AND ${Telephony.Sms.READ} = 0",
                arrayOf(address)
            )
        } catch (_: Throwable) {
            // Safe no-op
        }
    }

    private fun sendAndPersistReply(context: Context, destination: String, message: String) {
        val smsManager = IngestPendingQueue.getSmsManager(context)
        val now = System.currentTimeMillis()
        val isDefault = IngestPendingQueue.isDefaultSmsApp(context)

        val sysId = if (isDefault) {
            IngestPendingQueue.insertIntoSystemSmsProvider(
                context = context,
                uri = Telephony.Sms.Outbox.CONTENT_URI,
                address = destination,
                body = message,
                timestampMillis = now,
                type = Telephony.Sms.MESSAGE_TYPE_OUTBOX,
                read = true
            )
        } else {
            null
        }

        // Dispatch outbound reply immediately so openSMS local SQLite shows it in the thread.
        IngestPendingQueue.dispatch(
            context,
            IngestMessageRecord(
                source = "sms",
                sender = destination,
                body = message,
                timestampMillis = now,
                direction = "outbound",
                isRead = true,
                deliveryStatus = "sending",
                systemSmsId = sysId
            )
        )

        val mutabilityFlag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PendingIntent.FLAG_MUTABLE
        } else {
            0
        }
        val baseReqCode = (now % 1_000_000_000L).toInt()

        val sentIntent = Intent(context, SmsSentReceiver::class.java).apply {
            action = SmsSentReceiver.ACTION_SMS_SENT
            putExtra(SmsSentReceiver.EXTRA_ADDRESS, destination)
            putExtra(SmsSentReceiver.EXTRA_BODY, message)
            putExtra(SmsSentReceiver.EXTRA_SENT_AT, now)
            if (sysId != null) putExtra(SmsSentReceiver.EXTRA_SYSTEM_SMS_ID, sysId)
        }
        val sentPendingIntent = PendingIntent.getBroadcast(
            context,
            baseReqCode,
            sentIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or mutabilityFlag
        )

        val deliveryPendingIntent = if (SmsNotificationHelper.isDeliveryStatusEnabled(context)) {
            val deliveryIntent = Intent(context, SmsDeliveryReceiver::class.java).apply {
                action = SmsDeliveryReceiver.ACTION_SMS_DELIVERED
                putExtra(SmsDeliveryReceiver.EXTRA_ADDRESS, destination)
                putExtra(SmsDeliveryReceiver.EXTRA_BODY, message)
                putExtra(SmsDeliveryReceiver.EXTRA_SENT_AT, now)
                if (sysId != null) putExtra(SmsDeliveryReceiver.EXTRA_SYSTEM_SMS_ID, sysId)
            }
            PendingIntent.getBroadcast(
                context,
                baseReqCode + 1000,
                deliveryIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or mutabilityFlag
            )
        } else {
            null
        }

        val parts = smsManager.divideMessage(message)
        if (parts.size > 1) {
            val sentIntents = ArrayList<PendingIntent?>(parts.size).apply {
                for (partIdx in 0 until parts.size) {
                    add(if (partIdx == parts.lastIndex) sentPendingIntent else null)
                }
            }
            val deliveryIntents = if (deliveryPendingIntent != null) {
                ArrayList<PendingIntent?>(parts.size).apply {
                    for (partIdx in 0 until parts.size) {
                        add(if (partIdx == parts.lastIndex) deliveryPendingIntent else null)
                    }
                }
            } else {
                null
            }
            smsManager.sendMultipartTextMessage(destination, null, parts, sentIntents, deliveryIntents)
        } else {
            smsManager.sendTextMessage(destination, null, message, sentPendingIntent, deliveryPendingIntent)
        }
    }
}
