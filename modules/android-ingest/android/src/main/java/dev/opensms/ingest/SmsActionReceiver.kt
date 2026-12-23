package dev.opensms.ingest

import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Telephony
import android.widget.Toast

class SmsActionReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_MARK_READ = "dev.opensms.ACTION_MARK_READ"
        const val ACTION_DELETE = "dev.opensms.ACTION_DELETE_SMS"
        const val ACTION_COPY_OTP = "dev.opensms.ACTION_COPY_OTP"
        const val EXTRA_ADDRESS = "extra_sms_address"
        const val EXTRA_SYSTEM_SMS_ID = "extra_system_sms_id"
        const val EXTRA_BODY = "extra_sms_body"
        const val EXTRA_RECEIVED_AT = "extra_sms_received_at"
        const val EXTRA_OTP_CODE = "extra_otp_code"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val address = intent.getStringExtra(EXTRA_ADDRESS)?.trim() ?: return
        val systemSmsId = intent.getStringExtra(EXTRA_SYSTEM_SMS_ID)?.trim()?.takeIf { it.isNotEmpty() }
        val body = intent.getStringExtra(EXTRA_BODY)?.trim()?.takeIf { it.isNotEmpty() }
        val receivedAt = intent.getLongExtra(EXTRA_RECEIVED_AT, 0L).takeIf { it > 0L }
        val otpCode = intent.getStringExtra(EXTRA_OTP_CODE)?.trim()?.takeIf { it.isNotEmpty() }
        val appCtx = context.applicationContext

        if (action == ACTION_COPY_OTP && otpCode != null) {
            try {
                val clipboard = appCtx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                clipboard?.setPrimaryClip(ClipData.newPlainText("OTP", otpCode))
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                    Toast.makeText(appCtx, "Copied OTP: $otpCode", Toast.LENGTH_SHORT).show()
                }
            } catch (_: Throwable) {
                // Safe no-op if clipboard is unavailable
            }
        }

        val pendingResult = goAsync()
        Thread {
            try {
                when (action) {
                    ACTION_MARK_READ, ACTION_COPY_OTP -> handleMarkRead(appCtx, address, systemSmsId)
                    ACTION_DELETE -> handleDelete(appCtx, address, systemSmsId, body, receivedAt)
                }
            } catch (_: Throwable) {
                // Fails safely instead of crashing the app
            } finally {
                SmsNotificationHelper.cancelThreadNotification(appCtx, address)
                pendingResult.finish()
            }
        }.start()
    }

    private fun handleMarkRead(context: Context, address: String, systemSmsId: String?) {
        try {
            val values = ContentValues().apply {
                put(Telephony.Sms.READ, 1)
                put(Telephony.Sms.SEEN, 1)
            }
            var updated = context.contentResolver.update(
                Telephony.Sms.Inbox.CONTENT_URI,
                values,
                "${Telephony.Sms.ADDRESS} = ? AND ${Telephony.Sms.READ} = 0",
                arrayOf(address)
            )

            if (updated == 0) {
                val targetKey = IngestPendingQueue.normalizeAddressKey(address)
                if (targetKey.isNotEmpty()) {
                    val matchingIds = ArrayList<String>()
                    context.contentResolver.query(
                        Telephony.Sms.Inbox.CONTENT_URI,
                        arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS),
                        "${Telephony.Sms.READ} = 0",
                        null,
                        "${Telephony.Sms.DATE} DESC"
                    )?.use { cursor ->
                        val idIdx = cursor.getColumnIndex(Telephony.Sms._ID)
                        val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
                        while (cursor.moveToNext() && matchingIds.size < 100) {
                            val rowAddr = if (addrIdx >= 0) cursor.getString(addrIdx).orEmpty() else ""
                            if (IngestPendingQueue.normalizeAddressKey(rowAddr) == targetKey && idIdx >= 0) {
                                matchingIds.add(cursor.getLong(idIdx).toString())
                            }
                        }
                    }
                    if (matchingIds.isNotEmpty()) {
                        val placeholders = matchingIds.joinToString(",") { "?" }
                        updated += context.contentResolver.update(
                            Telephony.Sms.Inbox.CONTENT_URI,
                            values,
                            "${Telephony.Sms._ID} IN ($placeholders)",
                            matchingIds.toTypedArray()
                        )
                    }
                }
            }
        } catch (_: Throwable) {
            // Safe no-op if Telephony update fails
        }

        IngestPendingQueue.markPendingMessagesRead(context, address)
        IngestPendingQueue.dispatchAction(
            context,
            PendingNotificationAction(
                type = "mark_read",
                address = address,
                systemSmsId = systemSmsId
            )
        )
    }

    private fun handleDelete(
        context: Context,
        address: String,
        systemSmsId: String?,
        body: String?,
        receivedAt: Long?
    ) {
        var deletedSysId = systemSmsId
        var deletedBody = body
        var deletedTs = receivedAt

        try {
            var deletedRows = 0
            if (systemSmsId != null && systemSmsId.startsWith("sms:")) {
                val rawId = systemSmsId.removePrefix("sms:").trim()
                if (rawId.isNotEmpty()) {
                    deletedRows = context.contentResolver.delete(
                        Telephony.Sms.CONTENT_URI,
                        "${Telephony.Sms._ID} = ?",
                        arrayOf(rawId)
                    )
                }
            }

            if (deletedRows == 0) {
                val targetKey = IngestPendingQueue.normalizeAddressKey(address)
                context.contentResolver.query(
                    Telephony.Sms.Inbox.CONTENT_URI,
                    arrayOf(
                        Telephony.Sms._ID,
                        Telephony.Sms.ADDRESS,
                        Telephony.Sms.BODY,
                        Telephony.Sms.DATE
                    ),
                    null,
                    null,
                    "${Telephony.Sms.DATE} DESC"
                )?.use { cursor ->
                    val idIdx = cursor.getColumnIndex(Telephony.Sms._ID)
                    val addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS)
                    val bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY)
                    val dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE)
                    var scanned = 0
                    while (cursor.moveToNext() && scanned < 150) {
                        scanned++
                        val rowAddr = if (addrIdx >= 0) cursor.getString(addrIdx).orEmpty() else ""
                        if (rowAddr != address &&
                            (targetKey.isEmpty() || IngestPendingQueue.normalizeAddressKey(rowAddr) != targetKey)
                        ) {
                            continue
                        }
                        if (idIdx >= 0) {
                            val rowId = cursor.getLong(idIdx)
                            deletedSysId = "sms:$rowId"
                            if (deletedBody == null && bodyIdx >= 0) {
                                deletedBody = cursor.getString(bodyIdx)?.trim()
                            }
                            if (deletedTs == null && dateIdx >= 0) {
                                deletedTs = cursor.getLong(dateIdx)
                            }
                            context.contentResolver.delete(
                                Telephony.Sms.CONTENT_URI,
                                "${Telephony.Sms._ID} = ?",
                                arrayOf(rowId.toString())
                            )
                            break
                        }
                    }
                }
            }
        } catch (_: Throwable) {
            // Safe no-op if Telephony delete fails
        }

        IngestPendingQueue.removePendingMessages(
            context = context,
            address = address,
            systemSmsId = deletedSysId,
            body = deletedBody,
            receivedAt = deletedTs
        )
        IngestPendingQueue.dispatchAction(
            context,
            PendingNotificationAction(
                type = "delete",
                address = address,
                systemSmsId = deletedSysId,
                body = deletedBody,
                receivedAt = deletedTs
            )
        )
    }
}
