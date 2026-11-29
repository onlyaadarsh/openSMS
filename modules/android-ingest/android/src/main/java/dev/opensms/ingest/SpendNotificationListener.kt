package dev.opensms.ingest

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Local-only NotificationListenerService monitoring financial/UPI apps and
 * SMS messaging notifications without leaving the device.
 */
class SpendNotificationListener : NotificationListenerService() {
  companion object {
    private val WHITELISTED_PACKAGES = setOf(
      "com.google.android.apps.nbu.paisa.user", // Google Pay
      "com.phonepe.app",                        // PhonePe
      "net.one97.paytm",                        // Paytm
      "in.org.npci.upiapp",                     // BHIM
      "com.dreamplug.androidapp",               // CRED
      "in.amazon.mShop.android.shopping",       // Amazon Pay
      "com.snapwork.hdfc",                      // HDFC MobileBanking
      "com.hdfc.payzapp",                       // PayZapp
      "com.csam.icici.bank.imobile",            // ICICI iMobile
      "com.sbi.lotusintouch",                   // SBI YONO
      "com.sbi.SBIFreedomPlus",                 // SBI Anywhere
      "com.axis.mobile",                        // Axis Mobile
      "com.msf.kbank.mobile",                   // Kotak Mobile
      "com.kotak.bank.app",                     // Kotak811
      "com.idfcfirstbank.optimus",              // IDFC First
      "money.jupiter",                          // Jupiter
      "com.epifi.paisa",                        // Fi Money
      "indwin.c3.shareapp",                     // Slice
      "com.google.android.apps.messaging",      // Google Messages
      "com.samsung.android.messaging"           // Samsung Messages
    )

    private val MESSAGING_PACKAGES = setOf(
      "com.google.android.apps.messaging",
      "com.samsung.android.messaging"
    )

    // Keep personal chats out of SQLite when listening to Google/Samsung Messages.
    private val FINANCIAL_SIGNAL_REGEX = Regex(
      "(?:₹|rs\\.?|inr)\\s*[\\d,]+|\\b(?:debited|credited|paid|spent|received|sent|transfer|trf|upi|vpa|a/c|acct|account|card|bank|otp|code|pin|bill|due|statement|refund|atm|emi|pre-approved|offer|loan)\\b",
      RegexOption.IGNORE_CASE
    )
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (pkg == applicationContext.packageName) return
    if (!WHITELISTED_PACKAGES.contains(pkg)) return

    val notification = sbn.notification ?: return
    val flags = notification.flags
    if ((flags and Notification.FLAG_ONGOING_EVENT) != 0 ||
      (flags and Notification.FLAG_GROUP_SUMMARY) != 0
    ) {
      return
    }

    val extras = notification.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
    val shortText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()

    val rawText = when {
      bigText.isNotEmpty() -> bigText
      shortText.isNotEmpty() -> shortText
      else -> ""
    }
    if (rawText.isEmpty() && title.isEmpty()) return

    val combinedBody = when {
      rawText.isNotEmpty() && title.isNotEmpty() && !rawText.contains(title, ignoreCase = true) ->
        "$title: $rawText"
      rawText.isNotEmpty() -> rawText
      else -> title
    }.trim()

    if (MESSAGING_PACKAGES.contains(pkg) && !FINANCIAL_SIGNAL_REGEX.containsMatchIn(combinedBody)) {
      return
    }

    val postTime = sbn.postTime.takeIf { it > 0 } ?: System.currentTimeMillis()
    val senderLabel = title.ifEmpty {
      try {
        val info = packageManager.getApplicationInfo(pkg, 0)
        packageManager.getApplicationLabel(info).toString()
      } catch (_: Throwable) {
        pkg
      }
    }

    IngestPendingQueue.dispatch(
      applicationContext,
      IngestMessageRecord(
        source = "notification",
        sender = senderLabel,
        body = combinedBody,
        timestampMillis = postTime,
        packageName = pkg,
        title = title.ifEmpty { senderLabel },
        text = rawText.ifEmpty { title }
      )
    )
  }
}
