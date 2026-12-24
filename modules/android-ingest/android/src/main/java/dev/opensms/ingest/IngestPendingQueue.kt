package dev.opensms.ingest

import android.app.role.RoleManager
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.Telephony
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import org.json.JSONArray
import org.json.JSONObject

internal data class IngestMessageRecord(
  val source: String,
  val sender: String,
  val body: String,
  val timestampMillis: Long,
  val direction: String = "inbound",
  val isRead: Boolean = false,
  val deliveryStatus: String = "received",
  val mediaUri: String? = null,
  val mediaMimeType: String? = null,
  val systemSmsId: String? = null,
  val subscriptionId: Int? = null
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "source" to source,
    "sender" to sender,
    "originatingAddress" to sender,
    "body" to body,
    "messageBody" to body,
    "receivedAt" to timestampMillis.toDouble(),
    "timestampMillis" to timestampMillis.toDouble(),
    "direction" to direction,
    "isRead" to isRead,
    "deliveryStatus" to deliveryStatus,
    "mediaUri" to mediaUri,
    "mediaMimeType" to mediaMimeType,
    "systemSmsId" to systemSmsId,
    "subscriptionId" to subscriptionId
  )

  fun toJson(): JSONObject = JSONObject().apply {
    put("source", source)
    put("sender", sender)
    put("body", body)
    put("timestampMillis", timestampMillis)
    put("direction", direction)
    put("isRead", isRead)
    put("deliveryStatus", deliveryStatus)
    if (mediaUri != null) put("mediaUri", mediaUri)
    if (mediaMimeType != null) put("mediaMimeType", mediaMimeType)
    if (systemSmsId != null) put("systemSmsId", systemSmsId)
    if (subscriptionId != null) put("subscriptionId", subscriptionId)
  }

  companion object {
    fun fromJson(obj: JSONObject): IngestMessageRecord = IngestMessageRecord(
      source = obj.optString("source", "sms"),
      sender = obj.optString("sender", ""),
      body = obj.optString("body", ""),
      timestampMillis = obj.optLong("timestampMillis", System.currentTimeMillis()),
      direction = obj.optString("direction", "inbound"),
      isRead = obj.optBoolean("isRead", false),
      deliveryStatus = obj.optString("deliveryStatus", "received"),
      mediaUri = obj.optString("mediaUri").takeIf { obj.has("mediaUri") && !obj.isNull("mediaUri") },
      mediaMimeType = obj.optString("mediaMimeType").takeIf { obj.has("mediaMimeType") && !obj.isNull("mediaMimeType") },
      systemSmsId = obj.optString("systemSmsId").takeIf { obj.has("systemSmsId") && !obj.isNull("systemSmsId") },
      subscriptionId = if (obj.has("subscriptionId") && !obj.isNull("subscriptionId")) {
        obj.optInt("subscriptionId", -1).takeIf { it >= 0 }
      } else {
        null
      }
    )
  }
}

internal data class PendingNotificationAction(
  val type: String,
  val address: String,
  val systemSmsId: String? = null,
  val body: String? = null,
  val receivedAt: Long? = null
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "type" to type,
    "address" to address,
    "systemSmsId" to systemSmsId,
    "body" to body,
    "receivedAt" to receivedAt?.toDouble()
  )

  fun toJson(): JSONObject = JSONObject().apply {
    put("type", type)
    put("address", address)
    if (systemSmsId != null) put("systemSmsId", systemSmsId)
    if (body != null) put("body", body)
    if (receivedAt != null) put("receivedAt", receivedAt)
  }

  companion object {
    fun fromJson(obj: JSONObject): PendingNotificationAction? {
      val type = obj.optString("type", "").trim()
      val address = obj.optString("address", "").trim()
      if (type.isEmpty() || address.isEmpty()) return null
      return PendingNotificationAction(
        type = type,
        address = address,
        systemSmsId = obj.optString("systemSmsId").takeIf { obj.has("systemSmsId") && !obj.isNull("systemSmsId") },
        body = obj.optString("body").takeIf { obj.has("body") && !obj.isNull("body") },
        receivedAt = if (obj.has("receivedAt") && !obj.isNull("receivedAt")) obj.optLong("receivedAt") else null
      )
    }
  }
}

/**
 * Thread-safe event & SharedPreferences queue plus shared Android Telephony helpers
 * used across SMS/MMS BroadcastReceivers and the Expo Module.
 */
internal object IngestPendingQueue {
  private const val PREFS_NAME = "android_ingest_pending_queue"
  private const val KEY_EVENTS = "pending_events_json"
  private const val KEY_ACTIONS = "pending_actions_json"
  private const val MAX_QUEUED_EVENTS = 300
  private const val MAX_QUEUED_ACTIONS = 150

  private val lock = Any()

  @Volatile
  private var isForeground: Boolean = false

  @Volatile
  private var emitter: ((IngestMessageRecord) -> Boolean)? = null

  @Volatile
  private var actionEmitter: ((PendingNotificationAction) -> Boolean)? = null

  fun setForeground(foreground: Boolean) {
    synchronized(lock) {
      isForeground = foreground
    }
  }

  fun setEmitter(sink: ((IngestMessageRecord) -> Boolean)?) {
    synchronized(lock) {
      emitter = sink
    }
  }

  fun setActionEmitter(sink: ((PendingNotificationAction) -> Boolean)?) {
    synchronized(lock) {
      actionEmitter = sink
    }
  }

  fun normalizeAddressKey(raw: String): String {
    val trimmed = raw.trim()
    val digits = trimmed.filter { it.isDigit() }
    return if (digits.length >= 7) digits.takeLast(10) else trimmed.lowercase()
  }

  fun dispatchAction(context: Context, action: PendingNotificationAction) {
    val sink = actionEmitter
    if (isForeground && sink != null) {
      try {
        if (sink(action)) {
          return
        }
      } catch (_: Throwable) {
        // Fall back to persistent local queue if React Native cannot accept live event.
      }
    }
    enqueueAction(context.applicationContext, action)
  }

  private fun enqueueAction(context: Context, action: PendingNotificationAction) {
    synchronized(lock) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val existingRaw = prefs.getString(KEY_ACTIONS, "[]") ?: "[]"
      val arr = try {
        JSONArray(existingRaw)
      } catch (_: Throwable) {
        JSONArray()
      }
      arr.put(action.toJson())

      val bounded = if (arr.length() > MAX_QUEUED_ACTIONS) {
        val next = JSONArray()
        val start = arr.length() - MAX_QUEUED_ACTIONS
        for (i in start until arr.length()) {
          next.put(arr.get(i))
        }
        next
      } else {
        arr
      }
      prefs.edit().putString(KEY_ACTIONS, bounded.toString()).apply()
    }
  }

  fun drainActions(context: Context): List<Map<String, Any?>> {
    synchronized(lock) {
      val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val raw = prefs.getString(KEY_ACTIONS, "[]") ?: "[]"
      prefs.edit().remove(KEY_ACTIONS).apply()

      val arr = try {
        JSONArray(raw)
      } catch (_: Throwable) {
        return emptyList()
      }

      val results = ArrayList<Map<String, Any?>>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val parsed = PendingNotificationAction.fromJson(obj) ?: continue
        results.add(parsed.toMap())
      }
      return results
    }
  }

  fun markPendingMessagesRead(context: Context, address: String) {
    val targetKey = normalizeAddressKey(address)
    if (targetKey.isEmpty()) return
    synchronized(lock) {
      val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val raw = prefs.getString(KEY_EVENTS, "[]") ?: "[]"
      val arr = try {
        JSONArray(raw)
      } catch (_: Throwable) {
        return
      }
      var changed = false
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val sender = obj.optString("sender", "")
        if (normalizeAddressKey(sender) == targetKey && !obj.optBoolean("isRead", false)) {
          obj.put("isRead", true)
          changed = true
        }
      }
      if (changed) {
        prefs.edit().putString(KEY_EVENTS, arr.toString()).apply()
      }
    }
  }

  fun removePendingMessages(
    context: Context,
    address: String,
    systemSmsId: String?,
    body: String?,
    receivedAt: Long?
  ) {
    val targetKey = normalizeAddressKey(address)
    val cleanSysId = systemSmsId?.trim()?.takeIf { it.isNotEmpty() }
    val cleanBody = body?.trim()?.takeIf { it.isNotEmpty() }
    synchronized(lock) {
      val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val raw = prefs.getString(KEY_EVENTS, "[]") ?: "[]"
      val arr = try {
        JSONArray(raw)
      } catch (_: Throwable) {
        return
      }
      val next = JSONArray()
      var changed = false
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val itemSysId = obj.optString("systemSmsId", "").trim()
        val itemSenderKey = normalizeAddressKey(obj.optString("sender", ""))
        val itemBody = obj.optString("body", "").trim()
        val itemTs = obj.optLong("timestampMillis", 0L)
        val matchesSysId = cleanSysId != null && itemSysId == cleanSysId
        val matchesPayload =
          targetKey.isNotEmpty() &&
            itemSenderKey == targetKey &&
            (cleanBody == null || itemBody == cleanBody) &&
            (receivedAt == null || receivedAt <= 0L || kotlin.math.abs(itemTs - receivedAt) <= 5000L)

        if (matchesSysId || matchesPayload) {
          changed = true
          continue
        }
        next.put(obj)
      }
      if (changed) {
        prefs.edit().putString(KEY_EVENTS, next.toString()).apply()
      }
    }
  }

  fun dispatch(context: Context, record: IngestMessageRecord) {
    val sink = emitter
    if (isForeground && sink != null) {
      try {
        if (sink(record)) {
          return
        }
      } catch (_: Throwable) {
        // Fall back to persistent local queue if React Native cannot accept live event.
      }
    }
    enqueue(context.applicationContext, record)
  }

  private fun enqueue(context: Context, record: IngestMessageRecord) {
    synchronized(lock) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val existingRaw = prefs.getString(KEY_EVENTS, "[]") ?: "[]"
      val arr = try {
        JSONArray(existingRaw)
      } catch (_: Throwable) {
        JSONArray()
      }
      arr.put(record.toJson())

      val bounded = if (arr.length() > MAX_QUEUED_EVENTS) {
        val next = JSONArray()
        val start = arr.length() - MAX_QUEUED_EVENTS
        for (i in start until arr.length()) {
          next.put(arr.get(i))
        }
        next
      } else {
        arr
      }
      prefs.edit().putString(KEY_EVENTS, bounded.toString()).apply()
    }
  }

  fun drain(context: Context): List<Map<String, Any?>> {
    synchronized(lock) {
      val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val raw = prefs.getString(KEY_EVENTS, "[]") ?: "[]"
      prefs.edit().remove(KEY_EVENTS).apply()

      val arr = try {
        JSONArray(raw)
      } catch (_: Throwable) {
        return emptyList()
      }

      val results = ArrayList<Map<String, Any?>>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        results.add(IngestMessageRecord.fromJson(obj).toMap())
      }
      return results
    }
  }

  fun isDefaultSmsApp(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val roleManager = context.getSystemService(RoleManager::class.java)
      if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_SMS)) {
        return roleManager.isRoleHeld(RoleManager.ROLE_SMS)
      }
    }
    return Telephony.Sms.getDefaultSmsPackage(context) == context.packageName
  }

  fun extractSubscriptionId(intent: android.content.Intent?): Int? {
    if (intent == null) return null
    val candidates = listOf(
      SubscriptionManager.EXTRA_SUBSCRIPTION_INDEX,
      "subscription",
      "android.telephony.extra.SUBSCRIPTION_ID"
    )
    for (key in candidates) {
      val subId = intent.getIntExtra(key, SubscriptionManager.INVALID_SUBSCRIPTION_ID)
      if (subId != SubscriptionManager.INVALID_SUBSCRIPTION_ID && subId >= 0) {
        return subId
      }
      val longSubId = intent.getLongExtra(key, -1L)
      if (longSubId >= 0 && longSubId <= Int.MAX_VALUE) {
        return longSubId.toInt()
      }
    }
    return null
  }

  fun getSmsManager(context: Context, subscriptionId: Int? = null): SmsManager {
    val hasSubId = subscriptionId != null &&
      subscriptionId != SubscriptionManager.INVALID_SUBSCRIPTION_ID
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val base = context.getSystemService(SmsManager::class.java)
      if (base != null) {
        return if (hasSubId) base.createForSubscriptionId(subscriptionId!!) else base
      }
    }
    @Suppress("DEPRECATION")
    return if (hasSubId) {
      SmsManager.getSmsManagerForSubscriptionId(subscriptionId!!)
    } else {
      SmsManager.getDefault()
    }
  }

  fun insertIntoSystemSmsProvider(
    context: Context,
    uri: Uri,
    address: String,
    body: String,
    timestampMillis: Long,
    type: Int,
    read: Boolean,
    subscriptionId: Int? = null
  ): String? {
    if (!isDefaultSmsApp(context)) return null
    return try {
      val values = ContentValues().apply {
        put(Telephony.Sms.ADDRESS, address)
        put(Telephony.Sms.BODY, body)
        put(Telephony.Sms.DATE, timestampMillis)
        put(Telephony.Sms.READ, if (read) 1 else 0)
        put(Telephony.Sms.SEEN, if (read) 1 else 0)
        put(Telephony.Sms.TYPE, type)
        if (subscriptionId != null && subscriptionId != SubscriptionManager.INVALID_SUBSCRIPTION_ID) {
          put(Telephony.Sms.SUBSCRIPTION_ID, subscriptionId)
        }
      }
      val inserted = context.contentResolver.insert(uri, values)
      inserted?.lastPathSegment?.let { "sms:$it" }
    } catch (_: Throwable) {
      null
    }
  }
}
