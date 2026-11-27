package dev.opensms.bridge

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class IncomingPayload(
  val source: String,
  val sender: String,
  val body: String,
  val receivedAt: Long,
  val packageName: String? = null
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "source" to source,
    "sender" to sender,
    "body" to body,
    "receivedAt" to receivedAt.toDouble(),
    "packageName" to packageName
  )

  fun toJson(): JSONObject = JSONObject().apply {
    put("source", source)
    put("sender", sender)
    put("body", body)
    put("receivedAt", receivedAt)
    if (packageName != null) put("packageName", packageName)
  }

  companion object {
    fun fromJson(obj: JSONObject): IncomingPayload = IncomingPayload(
      source = obj.optString("source", "sms"),
      sender = obj.optString("sender", ""),
      body = obj.optString("body", ""),
      receivedAt = obj.optLong("receivedAt", System.currentTimeMillis()),
      packageName = if (obj.has("packageName") && !obj.isNull("packageName")) {
        obj.optString("packageName")
      } else {
        null
      }
    )
  }
}

/**
 * Thread-safe dispatch bridge between Android background components
 * (SmsBroadcastReceiver, NotificationListenerService) and the active JS module.
 * Messages received while the app is closed are buffered locally in SharedPreferences.
 */
object OpenSmsEventBus {
  private const val PREFS_NAME = "opensms_pending_events"
  private const val KEY_QUEUE = "queue"
  private const val MAX_QUEUED_EVENTS = 250

  @Volatile
  private var listener: ((IncomingPayload) -> Unit)? = null
  private val lock = Any()

  fun setListener(callback: ((IncomingPayload) -> Unit)?) {
    synchronized(lock) {
      listener = callback
    }
  }

  fun dispatch(context: Context, payload: IncomingPayload) {
    val active = listener
    if (active != null) {
      try {
        active(payload)
        return
      } catch (_: Throwable) {
        // Fall back to local queue if JS bridge cannot accept event right now.
      }
    }
    enqueue(context.applicationContext, payload)
  }

  private fun enqueue(context: Context, payload: IncomingPayload) {
    synchronized(lock) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val existingRaw = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
      val arr = try {
        JSONArray(existingRaw)
      } catch (_: Throwable) {
        JSONArray()
      }
      arr.put(payload.toJson())

      // Keep bounded local buffer if app hasn't been opened for a long time.
      val trimmed = if (arr.length() > MAX_QUEUED_EVENTS) {
        val next = JSONArray()
        val start = arr.length() - MAX_QUEUED_EVENTS
        for (i in start until arr.length()) {
          next.put(arr.get(i))
        }
        next
      } else {
        arr
      }
      prefs.edit().putString(KEY_QUEUE, trimmed.toString()).apply()
    }
  }

  fun drainPending(context: Context): List<Map<String, Any?>> {
    synchronized(lock) {
      val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val raw = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
      prefs.edit().remove(KEY_QUEUE).apply()
      val arr = try {
        JSONArray(raw)
      } catch (_: Throwable) {
        return emptyList()
      }
      val list = ArrayList<Map<String, Any?>>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        list.add(IncomingPayload.fromJson(obj).toMap())
      }
      return list
    }
  }
}
