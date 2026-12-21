package dev.opensms.ingest

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.telephony.SmsManager
import androidx.core.app.RemoteInput

class SmsReplyReceiver : BroadcastReceiver() {

    companion object {
        const val KEY_TEXT_REPLY = "key_text_reply"
        const val EXTRA_ADDRESS = "extra_sms_address"
        const val ACTION_REPLY = "dev.opensms.ACTION_NOTIFICATION_REPLY"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_REPLY) return

        // 1. Get the phone number we saved inside the notification button
        val address = intent.getStringExtra(EXTRA_ADDRESS)?.trim() ?: return

        // 2. Get the text the user typed in the notification reply box
        val remoteInput = RemoteInput.getResultsFromIntent(intent) ?: return
        val replyText = remoteInput.getCharSequence(KEY_TEXT_REPLY)?.toString()?.trim()
        if (replyText.isNullOrEmpty()) return

        val appCtx = context.applicationContext

        // 3. Run the SMS sending on a background thread so Android doesn't kill it
        val pendingResult = goAsync()
        Thread {
                    try {
                        sendSms(appCtx, address, replyText)
                        SmsNotificationHelper.playSendFeedbackSound(appCtx)

                        // 4. Close the notification after replying
                        SmsNotificationHelper.cancelThreadNotification(appCtx, address)
                    } catch (_: Exception) {
                        // Fails safely instead of crashing the app
                    } finally {
                        pendingResult.finish()
                    }
                }
                .start()
    }

    private fun sendSms(context: Context, destination: String, message: String) {
        val smsManager: SmsManager =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    context.getSystemService(SmsManager::class.java)
                } else {
                    @Suppress("DEPRECATION") SmsManager.getDefault()
                }

        val parts = smsManager.divideMessage(message)
        if (parts.size > 1) {
            smsManager.sendMultipartTextMessage(destination, null, parts, null, null)
        } else {
            smsManager.sendTextMessage(destination, null, message, null, null)
        }
    }
}
