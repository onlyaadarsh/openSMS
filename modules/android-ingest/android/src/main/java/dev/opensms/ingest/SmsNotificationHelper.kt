package dev.opensms.ingest

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.view.SoundEffectConstants
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat

internal data class NotificationPrefsState(
        val showOnLockScreen: Boolean = true,
        val deliveryStatus: Boolean = true,
        val deliverySound: Boolean = true,
        val groupNotifications: Boolean = true
)

/**
 * Posts and clears local Android status-bar notifications when openSMS acts as the Default SMS app,
 * and persists user notification preferences (lock-screen privacy, grouping, delivery reports &
 * sound).
 */
internal object SmsNotificationHelper {
  private const val CHANNEL_ID = "opensms_incoming_sms"
  private const val CHANNEL_NAME = "Incoming Messages"
  private const val CHANNEL_DESC = "Alerts when new SMS or MMS messages arrive"

  private const val GROUP_KEY = "dev.opensms.SMS_GROUP"
  private const val SUMMARY_TAG = "opensms_group_summary"
  private const val SUMMARY_ID = 49001

  private const val PREFS_NAME = "opensms_notification_prefs"
  private const val KEY_LOCK_SCREEN = "show_on_lock_screen"
  private const val KEY_DELIVERY_STATUS = "delivery_status"
  private const val KEY_DELIVERY_SOUND = "delivery_sound"
  private const val KEY_GROUP_NOTIFS = "group_notifications"

  fun getPrefs(context: Context): NotificationPrefsState {
    val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return NotificationPrefsState(
            showOnLockScreen = prefs.getBoolean(KEY_LOCK_SCREEN, true),
            deliveryStatus = prefs.getBoolean(KEY_DELIVERY_STATUS, true),
            deliverySound = prefs.getBoolean(KEY_DELIVERY_SOUND, true),
            groupNotifications = prefs.getBoolean(KEY_GROUP_NOTIFS, true)
    )
  }

  fun setPrefs(
          context: Context,
          showOnLockScreen: Boolean,
          deliveryStatus: Boolean,
          deliverySound: Boolean,
          groupNotifications: Boolean
  ) {
    val appCtx = context.applicationContext
    appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_LOCK_SCREEN, showOnLockScreen)
            .putBoolean(KEY_DELIVERY_STATUS, deliveryStatus)
            .putBoolean(KEY_DELIVERY_SOUND, deliverySound)
            .putBoolean(KEY_GROUP_NOTIFS, groupNotifications)
            .apply()

    if (!groupNotifications) {
      try {
        NotificationManagerCompat.from(appCtx).cancel(SUMMARY_TAG, SUMMARY_ID)
      } catch (_: Throwable) {
        // Safe no-op
      }
    }
  }

  fun isDeliveryStatusEnabled(context: Context): Boolean = getPrefs(context).deliveryStatus

  @Volatile private var lastSendSoundAtMs: Long = 0L

  fun isDeliverySoundEnabled(context: Context): Boolean = getPrefs(context).deliverySound

  /** Plays Android's built-in system UI feedback sound when the user sends a message. */
  fun playSendFeedbackSound(context: Context) {
    val appCtx = context.applicationContext
    if (!isDeliverySoundEnabled(appCtx)) return
    try {
      val audioManager = appCtx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
      if (audioManager.ringerMode != AudioManager.RINGER_MODE_NORMAL) return

      val now = System.currentTimeMillis()
      if (now - lastSendSoundAtMs < 350L) return
      lastSendSoundAtMs = now

      audioManager.playSoundEffect(SoundEffectConstants.CLICK, 0.9f)
    } catch (_: Throwable) {
      // Never block or throw on feedback audio
    }
  }

  fun hasPostNotificationsPermission(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
              PackageManager.PERMISSION_GRANTED
    } else {
      try {
        NotificationManagerCompat.from(context).areNotificationsEnabled()
      } catch (_: Throwable) {
        true
      }
    }
  }

  private fun ensureChannel(context: Context, prefs: NotificationPrefsState) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val existing = manager.getNotificationChannel(CHANNEL_ID)
    if (existing != null) return

    val channel =
            NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH)
                    .apply {
                      description = CHANNEL_DESC
                      enableLights(true)
                      enableVibration(true)
                      lockscreenVisibility =
                              if (prefs.showOnLockScreen) {
                                Notification.VISIBILITY_PUBLIC
                              } else {
                                Notification.VISIBILITY_PRIVATE
                              }
                    }
    manager.createNotificationChannel(channel)
  }

  private fun threadKey(address: String): String {
    val digits = address.filter { it.isDigit() }
    return if (digits.length >= 7) {
      digits.takeLast(10)
    } else {
      address.trim().lowercase().ifEmpty { "sms" }
    }
  }

  private fun notificationTag(address: String): String = "sms:${threadKey(address)}"

  private fun createChatPendingIntent(
          appCtx: Context,
          address: String,
          requestCode: Int
  ): PendingIntent {
    val deepLink =
            Uri.Builder()
                    .scheme("opensms")
                    .authority("chat")
                    .appendPath(address.ifBlank { "SMS" })
                    .build()

    val openIntent =
            Intent(Intent.ACTION_VIEW, deepLink).apply {
              setPackage(appCtx.packageName)
              addFlags(
                      Intent.FLAG_ACTIVITY_NEW_TASK or
                              Intent.FLAG_ACTIVITY_CLEAR_TOP or
                              Intent.FLAG_ACTIVITY_SINGLE_TOP
              )
            }

    val fallbackIntent = appCtx.packageManager.getLaunchIntentForPackage(appCtx.packageName)
    val targetIntent =
            if (openIntent.resolveActivity(appCtx.packageManager) != null) {
              openIntent
            } else {
              fallbackIntent ?: openIntent
            }

    return PendingIntent.getActivity(
            appCtx,
            requestCode,
            targetIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun resolveSenderDisplayName(context: Context, address: String): String {
    if (address.isBlank()) return "SMS"
    if (!address.any { it.isDigit() }) return address
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) !=
                    PackageManager.PERMISSION_GRANTED
    ) {
      return address
    }

    return try {
      val lookupUri =
              Uri.withAppendedPath(
                      ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                      Uri.encode(address)
              )
      context.contentResolver.query(
                      lookupUri,
                      arrayOf(ContactsContract.PhoneLookup.DISPLAY_NAME),
                      null,
                      null,
                      null
              )
              ?.use { cursor ->
                if (cursor.moveToFirst()) {
                  val idx = cursor.getColumnIndex(ContactsContract.PhoneLookup.DISPLAY_NAME)
                  val name = if (idx >= 0) cursor.getString(idx)?.trim() else null
                  if (!name.isNullOrEmpty()) return name
                }
              }
      address
    } catch (_: Throwable) {
      address
    }
  }

  private fun buildRedactedLockScreenVersion(
          appCtx: Context,
          pendingIntent: PendingIntent
  ): Notification {
    return NotificationCompat.Builder(appCtx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_sms_notification)
            .setContentTitle("openSMS")
            .setContentText("New message received")
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()
  }

  fun showIncomingMessageNotification(
          context: Context,
          address: String,
          body: String,
          isMms: Boolean = false,
          systemSmsId: String? = null,
          receivedAt: Long = System.currentTimeMillis()
  ) {
    if (!hasPostNotificationsPermission(context)) return

    try {
      val appCtx = context.applicationContext
      val prefs = getPrefs(appCtx)
      ensureChannel(appCtx, prefs)
      val key = threadKey(address)
      val notifId = key.hashCode()
      val tag = notificationTag(address)
      val displayName =
              if (isMms && address == "MMS Message") {
                "MMS Message"
              } else {
                resolveSenderDisplayName(appCtx, address)
              }

      val pendingIntent = createChatPendingIntent(appCtx, address, notifId)

      val previewText =
              body.trim().ifEmpty { if (isMms) "New multimedia message" else "New message" }

      val builder =
              NotificationCompat.Builder(appCtx, CHANNEL_ID)
                      .setSmallIcon(R.drawable.ic_sms_notification)
                      .setContentTitle(displayName)
                      .setContentText(previewText)
                      .setStyle(NotificationCompat.BigTextStyle().bigText(previewText))
                      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                      .setPriority(NotificationCompat.PRIORITY_HIGH)
                      .setDefaults(Notification.DEFAULT_ALL)
                      .setAutoCancel(true)
                      .setContentIntent(pendingIntent)

      val otpCode = if (!isMms) extractOtpCode(previewText) else null
      if (address.isNotBlank() && address != "MMS Message") {
        if (otpCode != null) {
          builder.addAction(createCopyOtpAction(appCtx, address, notifId, otpCode, systemSmsId))
        } else {
          builder.addAction(createReplyAction(appCtx, address, notifId))
        }
        builder.addAction(createMarkReadAction(appCtx, address, notifId, systemSmsId))
        builder.addAction(createDeleteAction(appCtx, address, notifId, systemSmsId, previewText, receivedAt))
      }

      if (prefs.showOnLockScreen) {
        builder.setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      } else {
        builder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(buildRedactedLockScreenVersion(appCtx, pendingIntent))
      }

      if (prefs.groupNotifications) {
        builder.setGroup(GROUP_KEY).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
      }

      val manager = NotificationManagerCompat.from(appCtx)
      @Suppress("MissingPermission") manager.notify(tag, notifId, builder.build())

      if (prefs.groupNotifications) {
        postOrUpdateGroupSummary(appCtx, manager, prefs, address, displayName, previewText)
      } else {
        manager.cancel(SUMMARY_TAG, SUMMARY_ID)
      }
    } catch (_: SecurityException) {
      // Missing POST_NOTIFICATIONS runtime grant on Android 13+; fail safely.
    } catch (_: Throwable) {
      // Never crash the BroadcastReceiver if OS notification service rejects the post.
    }
  }

  private fun postOrUpdateGroupSummary(
          appCtx: Context,
          manager: NotificationManagerCompat,
          prefs: NotificationPrefsState,
          latestAddress: String,
          latestSender: String,
          latestBody: String
  ) {
    try {
      val summaryPendingIntent = createChatPendingIntent(appCtx, latestAddress, SUMMARY_ID)

      val activeChildren =
              if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val sysManager = appCtx.getSystemService(NotificationManager::class.java)
                sysManager?.activeNotifications?.count { sbn ->
                  sbn.id != SUMMARY_ID && sbn.notification.group == GROUP_KEY
                }
                        ?: 1
              } else {
                1
              }

      val summaryTitle =
              if (activeChildren > 1) {
                "$activeChildren new messages"
              } else {
                "openSMS"
              }
      val summaryText =
              if (prefs.showOnLockScreen) {
                "$latestSender: $latestBody"
              } else {
                "$activeChildren unread conversation${if (activeChildren == 1) "" else "s"}"
              }

      val summaryBuilder =
              NotificationCompat.Builder(appCtx, CHANNEL_ID)
                      .setSmallIcon(R.drawable.ic_sms_notification)
                      .setContentTitle(summaryTitle)
                      .setContentText(summaryText)
                      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                      .setGroup(GROUP_KEY)
                      .setGroupSummary(true)
                      .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                      .setOnlyAlertOnce(true)
                      .setAutoCancel(true)
                      .setContentIntent(summaryPendingIntent)

      if (prefs.showOnLockScreen) {
        summaryBuilder.setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      } else {
        summaryBuilder
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(buildRedactedLockScreenVersion(appCtx, summaryPendingIntent))
      }

      @Suppress("MissingPermission") manager.notify(SUMMARY_TAG, SUMMARY_ID, summaryBuilder.build())
    } catch (_: Throwable) {
      // Safe no-op
    }
  }

  fun cancelThreadNotification(context: Context, address: String) {
    try {
      val appCtx = context.applicationContext
      val manager = NotificationManagerCompat.from(appCtx)
      val key = threadKey(address)
      val primaryTag = "sms:$key"
      manager.cancel(primaryTag, key.hashCode())
      val rawKey = address.trim().lowercase()
      val rawTag = if (rawKey.isNotEmpty() && rawKey != key) "sms:$rawKey" else null
      if (rawTag != null) {
        manager.cancel(rawTag, rawKey.hashCode())
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val sysManager = appCtx.getSystemService(NotificationManager::class.java)
        val remainingChildren =
                sysManager?.activeNotifications?.count { sbn ->
                  sbn.id != SUMMARY_ID &&
                          sbn.notification.group == GROUP_KEY &&
                          sbn.tag != primaryTag &&
                          (rawTag == null || sbn.tag != rawTag)
                }
                        ?: 0
        if (remainingChildren == 0) {
          manager.cancel(SUMMARY_TAG, SUMMARY_ID)
        }
      }
    } catch (_: Throwable) {
      // Safe no-op
    }
  }

  private fun createReplyAction(
          appCtx: Context,
          address: String,
          requestCode: Int
  ): NotificationCompat.Action {

    val remoteInput = RemoteInput.Builder(SmsReplyReceiver.KEY_TEXT_REPLY).setLabel("Reply").build()
    val replyIntent =
            Intent(appCtx, SmsReplyReceiver::class.java).apply {
              action = SmsReplyReceiver.ACTION_REPLY
              putExtra(SmsReplyReceiver.EXTRA_ADDRESS, address)
            }
    val flags =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
            } else {
              PendingIntent.FLAG_UPDATE_CURRENT
            }

    val replyPendingIntent =
            PendingIntent.getBroadcast(appCtx, requestCode * 31 + 1, replyIntent, flags)

    return NotificationCompat.Action.Builder(
                    R.drawable.ic_sms_notification,
                    "Reply",
                    replyPendingIntent
            )
            .addRemoteInput(remoteInput)
            .setAllowGeneratedReplies(true)
            .build()
  }

  private fun createMarkReadAction(
          appCtx: Context,
          address: String,
          requestCode: Int,
          systemSmsId: String?
  ): NotificationCompat.Action {
    val intent =
            Intent(appCtx, SmsActionReceiver::class.java).apply {
              action = SmsActionReceiver.ACTION_MARK_READ
              putExtra(SmsActionReceiver.EXTRA_ADDRESS, address)
              if (systemSmsId != null) putExtra(SmsActionReceiver.EXTRA_SYSTEM_SMS_ID, systemSmsId)
            }

    val pendingIntent =
            PendingIntent.getBroadcast(
                    appCtx,
                    requestCode * 31 + 2,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

    return NotificationCompat.Action.Builder(
                    R.drawable.ic_sms_notification,
                    "Mark as Read",
                    pendingIntent
            )
            .build()
  }

  private fun createDeleteAction(
          appCtx: Context,
          address: String,
          requestCode: Int,
          systemSmsId: String?,
          body: String,
          receivedAt: Long
  ): NotificationCompat.Action {
    val intent =
            Intent(appCtx, SmsActionReceiver::class.java).apply {
              action = SmsActionReceiver.ACTION_DELETE
              putExtra(SmsActionReceiver.EXTRA_ADDRESS, address)
              if (systemSmsId != null) putExtra(SmsActionReceiver.EXTRA_SYSTEM_SMS_ID, systemSmsId)
              putExtra(SmsActionReceiver.EXTRA_BODY, body)
              putExtra(SmsActionReceiver.EXTRA_RECEIVED_AT, receivedAt)
            }

    val pendingIntent =
            PendingIntent.getBroadcast(
                    appCtx,
                    requestCode * 31 + 3,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

    return NotificationCompat.Action.Builder(
                    R.drawable.ic_sms_notification,
                    "Delete",
                    pendingIntent
            )
            .build()
  }

  private fun createCopyOtpAction(
          appCtx: Context,
          address: String,
          requestCode: Int,
          otpCode: String,
          systemSmsId: String?
  ): NotificationCompat.Action {
    val intent =
            Intent(appCtx, SmsActionReceiver::class.java).apply {
              action = SmsActionReceiver.ACTION_COPY_OTP
              putExtra(SmsActionReceiver.EXTRA_ADDRESS, address)
              putExtra(SmsActionReceiver.EXTRA_OTP_CODE, otpCode)
              if (systemSmsId != null) putExtra(SmsActionReceiver.EXTRA_SYSTEM_SMS_ID, systemSmsId)
            }

    val pendingIntent =
            PendingIntent.getBroadcast(
                    appCtx,
                    requestCode * 31 + 4,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

    return NotificationCompat.Action.Builder(
                    R.drawable.ic_sms_notification,
                    "Copy $otpCode",
                    pendingIntent
            )
            .build()
  }

  private val OTP_KEYWORD_REGEX =
          Regex(
                  "\\b(otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|auth(?:entication)?\\s*code|login\\s*code|2fa|passcode|do\\s+not\\s+share\\s+(?:this\\s+)?(?:otp|code|pin))\\b",
                  RegexOption.IGNORE_CASE
          )

  private val OTP_CODE_REGEXES =
          listOf(
                  Regex(
                          "\\b(\\d{4,8})\\s+is\\s+(?:(?:your|the|a|an)\\s+)?(?:[A-Za-z0-9._&-]+\\s+){0,3}(?:otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|auth(?:entication)?\\s*code|login\\s*code|code|passcode|pin)\\b",
                          RegexOption.IGNORE_CASE
                  ),
                  Regex(
                          "\\b(?:otp|verification\\s*code|security\\s*code|auth\\s*code|login\\s*code|code|passcode)\\s*(?:is|:|-)?\\s*[*#]?(\\d{4,8})(?!\\.\\d)\\b",
                          RegexOption.IGNORE_CASE
                  ),
                  Regex(
                          "\\buse\\s+(?:otp\\s+|code\\s+)?(\\d{4,8})\\s+(?:as|to|for)\\b",
                          RegexOption.IGNORE_CASE
                  ),
                  Regex(
                          "\\b(?:otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|passcode)\\b[^.\\n]{1,48}?\\b(?:is|:)\\s*[*#]?(\\d{4,8})(?!\\.\\d)\\b",
                          RegexOption.IGNORE_CASE
                  )
          )

  internal fun extractOtpCode(body: String): String? {
    if (!OTP_KEYWORD_REGEX.containsMatchIn(body)) return null
    for (regex in OTP_CODE_REGEXES) {
      val match = regex.find(body)
      val code = match?.groupValues?.getOrNull(1)?.trim()
      if (!code.isNullOrEmpty()) return code
    }
    return null
  }
}
