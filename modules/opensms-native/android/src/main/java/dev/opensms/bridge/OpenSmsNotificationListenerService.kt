package dev.opensms.bridge

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * On-device NotificationListenerService capturing financial UPI and banking app alerts
 * without sending any notification content off-device.
 */
class OpenSmsNotificationListenerService : NotificationListenerService() {
  companion object {
    private val FINANCIAL_PACKAGES = setOf(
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
      "com.axis.mobile",                        // Axis Mobile
      "com.msf.kbank.mobile",                   // Kotak 811 / Mobile
      "com.whatsapp"                            // Optional UPI payments via WhatsApp
    )

    private val FINANCIAL_HINT_REGEX = Regex(
      "(?:₹|rs\\.?|inr)\\s*[\\d,]+|\\b(?:debited|credited|paid|spent|upi|otp|due\\s+date)\\b",
      RegexOption.IGNORE_CASE
    )
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (pkg == applicationContext.packageName) return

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
    val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()

    val bodyText = when {
      bigText.isNotEmpty() && title.isNotEmpty() && !bigText.contains(title, ignoreCase = true) ->
        "$title: $bigText"
      bigText.isNotEmpty() -> bigText
      text.isNotEmpty() && title.isNotEmpty() && !text.contains(title, ignoreCase = true) ->
        "$title: $text"
      text.isNotEmpty() -> text
      else -> title
    }.trim()

    if (bodyText.isEmpty()) return

    val isKnownFinancialApp = FINANCIAL_PACKAGES.contains(pkg)
    val looksFinancial = FINANCIAL_HINT_REGEX.containsMatchIn(bodyText)
    if (!isKnownFinancialApp && !looksFinancial) {
      return
    }

    // For general messengers like WhatsApp, require financial keywords to avoid capturing chats.
    if (pkg == "com.whatsapp" && !looksFinancial) {
      return
    }

    val senderLabel = title.ifEmpty {
      try {
        val appInfo = packageManager.getApplicationInfo(pkg, 0)
        packageManager.getApplicationLabel(appInfo).toString()
      } catch (_: Throwable) {
        pkg
      }
    }

    OpenSmsEventBus.dispatch(
      applicationContext,
      IncomingPayload(
        source = "notification",
        sender = senderLabel,
        body = bodyText,
        receivedAt = sbn.postTime.takeIf { it > 0 } ?: System.currentTimeMillis(),
        packageName = pkg
      )
    )
  }
}
