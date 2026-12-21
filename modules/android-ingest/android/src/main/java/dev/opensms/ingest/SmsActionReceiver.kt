package dev.opensms.ingest

import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.provider.Telephony

class SmsActionReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_MARK_READ = "dev.opensms.ACTION_MARK_READ"
        const val ACTION_DELETE = "dev.opensms.ACTION_DELETE_SMS"
        const val EXTRA_ADDRESS = "extra_sms_address"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val address = intent.getStringExtra(EXTRA_ADDRESS)?.trim() ?: return
        val appCtx = context.applicationContext

        val pendingResult = goAsync()
        Thread {
                    try {
                        when (action) {
                            ACTION_MARK_READ -> markThreadAsRead(appCtx, address)
                            ACTION_DELETE -> deleteLatestMessage(appCtx, address)
                        }
                        // Clear the notification after either action
                        SmsNotificationHelper.cancelThreadNotification(appCtx, address)
                    } catch (_: Exception) {
                        // Fails safely instead of crashing the app
                    } finally {
                        pendingResult.finish()
                    }
                }
                .start()
    }

    private fun markThreadAsRead(context: Context, address: String) {
        val values =
                ContentValues().apply {
                    put(Telephony.Sms.READ, 1)
                    put(Telephony.Sms.SEEN, 1)
                }

        context.contentResolver.update(
                Telephony.Sms.Inbox.CONTENT_URI,
                values,
                "${Telephony.Sms.ADDRESS} = ? AND ${Telephony.Sms.READ} = 0",
                arrayOf(address)
        )
    }

    private fun deleteLatestMessage(context: Context, address: String) {
        // Deletes the most recent received message from this sender
        val cursor =
                context.contentResolver.query(
                        Telephony.Sms.Inbox.CONTENT_URI,
                        arrayOf(Telephony.Sms._ID),
                        "${Telephony.Sms.ADDRESS} = ?",
                        arrayOf(address),
                        "${Telephony.Sms.DATE} DESC"
                )

        cursor?.use {
            if (it.moveToFirst()) {
                val idIndex = it.getColumnIndex(Telephony.Sms._ID)
                if (idIndex >= 0) {
                    val messageId = it.getLong(idIndex)
                    context.contentResolver.delete(
                            Telephony.Sms.CONTENT_URI,
                            "${Telephony.Sms._ID} = ?",
                            arrayOf(messageId.toString())
                    )
                }
            }
        }
    }
}
