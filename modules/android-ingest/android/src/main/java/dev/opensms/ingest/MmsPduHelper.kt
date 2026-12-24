package dev.opensms.ingest

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.Telephony
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

/**
 * Builds WAP-209 binary M-Send.req MMS PDUs for SmsManager.sendMultimediaMessage
 * and queries standard Android content://mms parts for cross-app history sync.
 */
internal object MmsPduHelper {
  private const val MAX_MMS_IMAGE_BYTES = 300_000
  private const val MAX_IMAGE_DIM = 1280

  private fun writeUintVar(out: ByteArrayOutputStream, value: Int) {
    var v = value
    val bytes = ByteArray(5)
    var idx = 4
    bytes[idx--] = (v and 0x7F).toByte()
    v = v ushr 7
    while (v > 0) {
      bytes[idx--] = ((v and 0x7F) or 0x80).toByte()
      v = v ushr 7
    }
    out.write(bytes, idx + 1, 4 - idx)
  }

  private fun writeTextString(out: ByteArrayOutputStream, text: String) {
    val raw = text.toByteArray(Charsets.UTF_8)
    if (raw.isNotEmpty() && (raw[0].toInt() and 0xFF) >= 0x80) {
      out.write(0x7F) // Quote prefix per WAP-230 if high bit is set
    }
    out.write(raw)
    out.write(0x00)
  }

  private fun compressImageToJpeg(context: Context, uriString: String): Pair<String, ByteArray>? {
    return try {
      val uri = Uri.parse(uriString)
      val rawBytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
        ?: File(uriString).takeIf { it.exists() }?.readBytes()
        ?: return null

      if (rawBytes.size <= MAX_MMS_IMAGE_BYTES) {
        val detectedMime = context.contentResolver.getType(uri)
        if (detectedMime == "image/jpeg" || detectedMime == "image/png" || detectedMime == "image/gif") {
          return detectedMime to rawBytes
        }
      }

      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
      var sampleSize = 1
      while (bounds.outWidth / sampleSize > MAX_IMAGE_DIM || bounds.outHeight / sampleSize > MAX_IMAGE_DIM) {
        sampleSize *= 2
      }
      val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
      val bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, opts)
        ?: return "image/jpeg" to rawBytes

      val baos = ByteArrayOutputStream()
      var quality = 82
      do {
        baos.reset()
        bmp.compress(Bitmap.CompressFormat.JPEG, quality, baos)
        quality -= 12
      } while (baos.size() > MAX_MMS_IMAGE_BYTES && quality >= 34)
      bmp.recycle()

      "image/jpeg" to baos.toByteArray()
    } catch (_: Throwable) {
      null
    }
  }

  fun buildMmsPduContentUri(
    context: Context,
    addresses: List<String>,
    body: String,
    mediaUri: String?
  ): Uri {
    val pduOut = ByteArrayOutputStream()

    // 1. X-Mms-Message-Type: M-Send.req (0x80)
    pduOut.write(0x8C)
    pduOut.write(0x80)

    // 2. X-Mms-Transaction-ID
    pduOut.write(0x98)
    writeTextString(pduOut, "opensms_${UUID.randomUUID().toString().take(12)}")

    // 3. X-Mms-MMS-Version: 1.2 (0x92)
    pduOut.write(0x8D)
    pduOut.write(0x92)

    // 4. From: insert-address-token (0x81)
    pduOut.write(0x89)
    pduOut.write(0x01)
    pduOut.write(0x81)

    // 5. To headers
    for (addr in addresses) {
      val clean = addr.trim()
      if (clean.isEmpty()) continue
      pduOut.write(0x97)
      val formatted = if (clean.contains("@")) clean else "$clean/TYPE=PLMN"
      writeTextString(pduOut, formatted)
    }

    // 6. Content-Type: application/vnd.wap.multipart.mixed (well-known 0x23 -> 0xA3)
    pduOut.write(0x84)
    pduOut.write(0xA3)

    // 7. Multipart entries
    val parts = ArrayList<Pair<String, ByteArray>>()
    if (body.isNotBlank()) {
      parts.add("text/plain" to body.toByteArray(Charsets.UTF_8))
    }
    if (!mediaUri.isNullOrBlank()) {
      val imagePart = compressImageToJpeg(context, mediaUri)
      if (imagePart != null) {
        parts.add(imagePart)
      }
    }
    if (parts.isEmpty()) {
      parts.add("text/plain" to " ".toByteArray(Charsets.UTF_8))
    }

    writeUintVar(pduOut, parts.size)

    for ((idx, pair) in parts.withIndex()) {
      val (mime, dataBytes) = pair
      val contentTypeHeader = ByteArrayOutputStream()
      if (mime == "text/plain") {
        // Content-type length + well-known text/plain (0x83) + Charset UTF-8 (0x81, 0xEA)
        contentTypeHeader.write(0x03)
        contentTypeHeader.write(0x83)
        contentTypeHeader.write(0x81)
        contentTypeHeader.write(0xEA)
      } else {
        // Content-Type string literal + Content-Location parameter
        writeTextString(contentTypeHeader, mime)
      }
      // Append Content-ID header inside part headers so Android MMSC accepts media part cleanly
      contentTypeHeader.write(0xC0) // Content-ID well-known header + short bit
      writeTextString(contentTypeHeader, "<part$idx>")

      val headerBytes = contentTypeHeader.toByteArray()
      writeUintVar(pduOut, headerBytes.size)
      writeUintVar(pduOut, dataBytes.size)
      pduOut.write(headerBytes)
      pduOut.write(dataBytes)
    }

    val mmsCacheDir = File(context.cacheDir, "mms").apply { mkdirs() }
    val pduFile = File(mmsCacheDir, "send_${System.currentTimeMillis()}.pdu")
    FileOutputStream(pduFile).use { fos ->
      fos.write(pduOut.toByteArray())
    }

    return FileProvider.getUriForFile(
      context,
      "${context.packageName}.androidingest.fileprovider",
      pduFile
    )
  }

  /**
   * Reads recent MMS threads from Android's standard content://mms provider so media/group
   * messages sent in Google Messages or other SMS apps sync into openSMS seamlessly.
   */
  fun queryHistoricalMms(
    context: Context,
    sinceTimestampMs: Long,
    maxRows: Int
  ): List<IngestMessageRecord> {
    val results = ArrayList<IngestMessageRecord>()
    val mmsUri = Uri.parse("content://mms")
    val sinceSec = sinceTimestampMs / 1000L

    try {
      context.contentResolver.query(
        mmsUri,
        arrayOf("_id", "date", "msg_box", "read", "sub_id"),
        "date >= ?",
        arrayOf(sinceSec.toString()),
        "date DESC"
      )?.use { cursor ->
        val idIdx = cursor.getColumnIndex("_id")
        val dateIdx = cursor.getColumnIndex("date")
        val boxIdx = cursor.getColumnIndex("msg_box")
        val readIdx = cursor.getColumnIndex("read")
        val subIdIdx = cursor.getColumnIndex("sub_id")

        while (cursor.moveToNext() && results.size < maxRows) {
          val mmsId = if (idIdx >= 0) cursor.getLong(idIdx) else continue
          val dateSec = if (dateIdx >= 0) cursor.getLong(dateIdx) else 0L
          val tsMs = if (dateSec > 0) dateSec * 1000L else System.currentTimeMillis()
          val msgBox = if (boxIdx >= 0) cursor.getInt(boxIdx) else Telephony.Mms.MESSAGE_BOX_INBOX
          val isOutbound = msgBox == Telephony.Mms.MESSAGE_BOX_SENT || msgBox == Telephony.Mms.MESSAGE_BOX_OUTBOX
          val isRead = isOutbound || (if (readIdx >= 0) cursor.getInt(readIdx) == 1 else false)
          val subId = if (subIdIdx >= 0 && !cursor.isNull(subIdIdx)) cursor.getInt(subIdIdx).takeIf { it >= 0 } else null

          val addr = resolveMmsAddress(context, mmsId, isOutbound) ?: "MMS"
          val (textBody, imageUri, imageMime) = resolveMmsParts(context, mmsId)
          if (textBody.isBlank() && imageUri == null) continue

          results.add(
            IngestMessageRecord(
              source = "mms",
              sender = addr,
              body = textBody.ifBlank { "Photo attachment" },
              timestampMillis = tsMs,
              direction = if (isOutbound) "outbound" else "inbound",
              isRead = isRead,
              deliveryStatus = if (isOutbound) "sent" else "received",
              mediaUri = imageUri,
              mediaMimeType = imageMime,
              systemSmsId = "mms:$mmsId",
              subscriptionId = subId
            )
          )
        }
      }
    } catch (_: Throwable) {
      // Some devices restrict direct MMS cursor access; degrade safely.
    }
    return results
  }

  private fun resolveMmsAddress(context: Context, mmsId: Long, isOutbound: Boolean): String? {
    val targetType = if (isOutbound) 151 else 137 // PduHeaders.TO (151) / FROM (137)
    val addrUri = Uri.parse("content://mms/$mmsId/addr")
    return try {
      context.contentResolver.query(
        addrUri,
        arrayOf("address", "type"),
        null,
        null,
        null
      )?.use { c ->
        var fallback: String? = null
        val addrIdx = c.getColumnIndex("address")
        val typeIdx = c.getColumnIndex("type")
        while (c.moveToNext()) {
          val address = if (addrIdx >= 0) c.getString(addrIdx)?.trim() else null
          val type = if (typeIdx >= 0) c.getInt(typeIdx) else 0
          if (address.isNullOrBlank() || address == "insert-address-token") continue
          if (type == targetType) return address
          if (fallback == null) fallback = address
        }
        fallback
      }
    } catch (_: Throwable) {
      null
    }
  }

  private fun resolveMmsParts(context: Context, mmsId: Long): Triple<String, String?, String?> {
    val partUri = Uri.parse("content://mms/part")
    val textBuilder = StringBuilder()
    var savedMediaUri: String? = null
    var mediaMime: String? = null

    try {
      context.contentResolver.query(
        partUri,
        arrayOf("_id", "ct", "text"),
        "mid = ?",
        arrayOf(mmsId.toString()),
        null
      )?.use { c ->
        val idIdx = c.getColumnIndex("_id")
        val ctIdx = c.getColumnIndex("ct")
        val textIdx = c.getColumnIndex("text")
        while (c.moveToNext()) {
          val partId = if (idIdx >= 0) c.getString(idIdx) else continue
          val ct = if (ctIdx >= 0) c.getString(ctIdx).orEmpty() else ""
          if (ct == "text/plain") {
            val txt = if (textIdx >= 0) c.getString(textIdx).orEmpty() else ""
            if (txt.isNotBlank()) {
              if (textBuilder.isNotEmpty()) textBuilder.append('\n')
              textBuilder.append(txt.trim())
            }
          } else if (ct.startsWith("image/") && savedMediaUri == null) {
            val contentUri = Uri.parse("content://mms/part/$partId")
            val cached = cacheMmsPartFile(context, contentUri, partId, ct)
            if (cached != null) {
              savedMediaUri = cached
              mediaMime = ct
            }
          }
        }
      }
    } catch (_: Throwable) {
      // Safe fallback
    }

    return Triple(textBuilder.toString().trim(), savedMediaUri, mediaMime)
  }

  private fun cacheMmsPartFile(
    context: Context,
    contentUri: Uri,
    partId: String,
    mimeType: String
  ): String? {
    return try {
      val ext = when {
        mimeType.contains("png") -> "png"
        mimeType.contains("gif") -> "gif"
        else -> "jpg"
      }
      val dir = File(context.filesDir, "mms_media").apply { mkdirs() }
      val target = File(dir, "part_${partId}.$ext")
      if (!target.exists()) {
        context.contentResolver.openInputStream(contentUri)?.use { input ->
          FileOutputStream(target).use { output ->
            input.copyTo(output)
          }
        }
      }
      if (target.exists() && target.length() > 0) Uri.fromFile(target).toString() else null
    } catch (_: Throwable) {
      null
    }
  }
}
