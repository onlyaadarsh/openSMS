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
  val packageName: String? = null,
  val title: String? = null,
  val text: String? = null,
  val mediaUri: String? = null,
  val mediaMimeType: String? = null,
  val systemSmsId: String? = null
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "source" to source,
    "sender" to sender,
    "originatingAddress" to sender,
    "body" to body,
    "messageBody" to body,
    "receivedAt" to timestampMillis.toDouble(),
    "timestampMillis" to timestampMillis.toDouble(),
    "postTime" to timestampMillis.toDouble(),
    "direction" to direction,
    "isRead" to isRead,
    "deliveryStatus" to deliveryStatus,
    "packageName" to packageName,
    "title" to (title ?: sender),
    "text" to (text ?: body),
    "mediaUri" to mediaUri,
    "mediaMimeType" to mediaMimeType,
    "systemSmsId" to systemSmsId
  )

  fun toJson(): JSONObject = JSONObject().apply {
    put("source", source)
    put("sender", sender)
    put("body", body)
    put("timestampMillis", timestampMillis)
    put("direction", direction)
    put("isRead", isRead)
    put("deliveryStatus", deliveryStatus)
    if (packageName != null) put("packageName", packageName)
    if (title != null) put("title", title)
    if (text != null) put("text", text)
    if (mediaUri != null) put("mediaUri", mediaUri)
    if (mediaMimeType != null) put("mediaMimeType", mediaMimeType)
    if (systemSmsId != null) put("systemSmsId", systemSmsId)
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
      packageName = obj.optString("packageName").takeIf { obj.has("packageName") && !obj.isNull("packageName") },
      title = obj.optString("title").takeIf { obj.has("title") && !obj.isNull("title") },
      text = obj.optString("text").takeIf { obj.has("text") && !obj.isNull("text") },
      mediaUri = obj.optString("mediaUri").takeIf { obj.has("mediaUri") && !obj.isNull("mediaUri") },
      mediaMimeType = obj.optString("mediaMimeType").takeIf { obj.has("mediaMimeType") && !obj.isNull("mediaMimeType") },
      systemSmsId = obj.optString("systemSmsId").takeIf { obj.has("systemSmsId") && !obj.isNull("systemSmsId") }
    )
  }
}

/**
 * Thread-safe event & SharedPreferences queue plus shared Android Telephony helpers
 * used across NotificationListenerService, SMS/MMS BroadcastReceivers, and Expo Module.
 */
internal object IngestPendingQueue {
  private const val PREFS_NAME = "android_ingest_pending_queue"
  private const val KEY_EVENTS = "pending_events_json"
  private const val MAX_QUEUED_EVENTS = 300

  private val lock = Any()

  @Volatile
  private var isForeground: Boolean = false

  @Volatile
  private var emitter: ((IngestMessageRecord) -> Boolean)? = null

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
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val roleManager = context.getSystemService(RoleManager::class.java)
      roleManager?.isRoleHeld(RoleManager.ROLE_SMS) == true
    } else {
      Telephony.Sms.getDefaultSmsPackage(context) == context.packageName
    }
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
