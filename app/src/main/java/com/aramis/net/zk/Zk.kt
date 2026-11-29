package com.aramis.net.zk

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * ZKTeco TCP/UDP protocol codec (port 4370) — pure Kotlin, JVM-testable.
 * Wire format follows the documented ZKTeco binary protocol used by open-source
 * clients (pyzk / zk-java): packets are [prefix][cmd][len][session][reply][data][checksum].
 */
object Zk {

    const val CMD_CONNECT = 2000
    const val CMD_EXIT = 999
    const val CMD_ENABLE_DEVICE = 1
    const val CMD_DISABLE_DEVICE = 2
    const val CMD_DATA_WRI = 6
    const val CMD_OPTIONS_RQ = 11
    const val CMD_GET_ATT_LOG = 201
    const val CMD_ACK_OK = 2000
    const val CMD_ACK_ERROR = 2001
    const val CMD_ACK_DATA = 2002
    const val CMD_ACK_UNAUTH = 2005

    /** 16-bit ones'-complement checksum over [cmd..data] (pyzk-compatible). */
    fun checksum(data: ByteArray): Int {
        var s = 0
        var i = 0
        while (i < data.size) {
            if (i + 1 < data.size) {
                s += (data[i].toInt() and 0xFF) + ((data[i + 1].toInt() and 0xFF) shl 8)
            } else {
                s += data[i].toInt() and 0xFF
            }
            i += 2
        }
        s = s and 0xFFFF
        s += s ushr 16
        return s.inv() and 0xFFFF
    }

    fun packet(cmd: Int, sessionId: Int, replyId: Int, data: ByteArray = byteArrayOf()): ByteArray {
        val body = ByteBuffer.allocate(8 + data.size).order(ByteOrder.LITTLE_ENDIAN)
            .putShort(cmd.toShort())
            .putShort(data.size.toShort())
            .putShort(sessionId.toShort())
            .putShort(replyId.toShort())
            .put(data)
            .array()
        val cs = checksum(body)
        return byteArrayOf(0x50, 0x50, 0x82.toByte(), 0x7D.toByte()) + body +
            byteArrayOf((cs and 0xFF).toByte(), ((cs ushr 8) and 0xFF).toByte())
    }

    data class Response(val cmd: Int, val sessionId: Int, val replyId: Int, val data: ByteArray)

    /** Parses a device reply (starting \xD5\x50\x82\x7D). Throws on malformed frames. */
    fun parseResponse(buf: ByteArray): Response {
        if (buf.size < 12) throw ZkProtocolException("reply too short (${buf.size})")
        if (buf[0] != 0xD5.toByte() || buf[1] != 0x50.toByte()) {
            throw ZkProtocolException("bad reply prefix 0x${"%02X".format(buf[0])} 0x${"%02X".format(buf[1])}")
        }
        val bb = ByteBuffer.wrap(buf, 4, 8).order(ByteOrder.LITTLE_ENDIAN)
        val cmd = bb.short.toInt() and 0xFFFF
        val len = bb.short.toInt() and 0xFFFF
        val session = bb.short.toInt() and 0xFFFF
        val reply = bb.short.toInt() and 0xFFFF
        val expect = 4 + 8 + len + 2
        if (buf.size < expect) throw ZkProtocolException("truncated reply: have ${buf.size}, want $expect")
        val data = buf.copyOfRange(12, 12 + len)
        return Response(cmd, session, reply, data)
    }

    data class AttLog(val userId: String, val state: Int, val punch: Int, val seconds: Long)

    /**
     * Parses CMD_GET_ATT_LOG data: [4-byte total][4-byte count][16-byte records]:
     * userId(9) state(1) punch(1) time(4 LE, seconds since 2000-01-01) terminal(1).
     */
    fun parseAttLog(data: ByteArray): List<AttLog> {
        if (data.size < 8) throw ZkProtocolException("att-log data too short")
        val bb = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
        bb.int // total size
        val count = bb.int
        val out = ArrayList<AttLog>(count)
        val rec = ByteArray(16)
        for (i in 0 until count) {
            bb.get(rec)
            val uid = String(rec, 0, 9, Charsets.ISO_8859_1).trim('\u0000', ' ')
            val state = rec[9].toInt() and 0xFF
            val punch = rec[10].toInt() and 0xFF
            val secs = ((rec[11].toInt() and 0xFF).toLong() or
                ((rec[12].toInt() and 0xFF).toLong() shl 8) or
                ((rec[13].toInt() and 0xFF).toLong() shl 16) or
                ((rec[14].toInt() and 0xFF).toLong() shl 24))
            out.add(AttLog(uid, state, punch, secs))
        }
        return out
    }

    /** Device epoch: seconds since 2000-01-01 → (year, month, day, hour, minute, second). */
    fun epochTime(seconds: Long): IntArray {
        var t = seconds
        val dt = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"))
        dt.set(2000, 0, 1, 0, 0, 0)
        dt.set(java.util.Calendar.MILLISECOND, 0)
        dt.add(java.util.Calendar.SECOND, t.toInt())
        return intArrayOf(
            dt.get(java.util.Calendar.YEAR), dt.get(java.util.Calendar.MONTH) + 1,
            dt.get(java.util.Calendar.DAY_OF_MONTH), dt.get(java.util.Calendar.HOUR_OF_DAY),
            dt.get(java.util.Calendar.MINUTE), dt.get(java.util.Calendar.SECOND)
        )
    }

    fun buildTime(year: Int, month: Int, day: Int, hour: Int, min: Int, sec: Int): Long {
        val dt = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"))
        dt.clear()
        dt.set(year, month - 1, day, hour, min, sec)
        val epoch2000 = 946684800L
        return dt.timeInMillis / 1000L - epoch2000
    }

    /** CMD_OPTIONS_RQ payload: newline-separated option names. */
    fun optionsRequest(vararg keys: String): ByteArray {
        val bo = ByteArrayOutputStream()
        keys.forEachIndexed { i, k ->
            if (i > 0) bo.write('\n'.code)
            bo.write(k.toByteArray(Charsets.ISO_8859_1))
        }
        return bo.toByteArray()
    }

    /** Parses "Key=Value\nKey=Value" option replies (may arrive with stray header bytes). */
    fun parseOptions(data: ByteArray): Map<String, String> {
        val txt = String(data, Charsets.ISO_8859_1)
        val out = HashMap<String, String>()
        Regex("""([\w~]+)\s*=\s*([^=\r\n\x00]+)""").findAll(txt).forEach { m ->
            out[m.groupValues[1]] = m.groupValues[2].trim()
        }
        return out
    }

    /** ZKTeco "SearchDevice" UDP broadcast frame (90 bytes). */
    fun searchFrame(): ByteArray {
        val b = ByteArray(90)
        b[0] = 0x0A; b[1] = 0x00; b[2] = 0x08; b[3] = 0x2A.toByte()
        return b
    }

    data class DeviceInfo(
        val ip: String,
        val port: Int,
        val sn: String,
        val name: String,
        val mac: String,
        val firmware: String
    )

    /** Tolerant parser for UDP discovery replies: extracts key=value ASCII fields. */
    fun parseSearchReply(bytes: ByteArray, sourceIp: String, sourcePort: Int): DeviceInfo? {
        val txt = String(bytes, Charsets.ISO_8859_1)
        val re = Regex("""(SN|DeviceName|IPAddress|MAC|FirmVer|NetMask|Gateway)\s*=\s*([^\s,\r\n\x00\x1b]+)""")
        val map = re.findAll(txt).associate { it.groupValues[1] to it.groupValues[2].trim() }
        if (map.isEmpty()) {
            // a responder we can't describe — still report it as a bare ZK device
            return DeviceInfo(sourceIp, sourcePort, "", "دستگاه ناشناس", "", "")
        }
        return DeviceInfo(
            ip = map["IPAddress"] ?: sourceIp,
            port = sourcePort,
            sn = map["SN"] ?: "",
            name = map["DeviceName"] ?: "دستگاه تردد",
            mac = map["MAC"] ?: "",
            firmware = map["FirmVer"] ?: ""
        )
    }
}

class ZkProtocolException(msg: String) : Exception(msg)
