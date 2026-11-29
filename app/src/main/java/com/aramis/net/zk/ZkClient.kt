package com.aramis.net.zk

import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.Socket

/**
 * Blocking ZKTeco TCP client (port 4370): connect → fetch attendance log → exit.
 * Runs on a worker thread from the Android bridge.
 */
class ZkClient(private val host: String, private val port: Int = 4370, private val password: Int = 0) {

    private var sock: Socket? = null
    private var inp: DataInputStream? = null
    private var out: DataOutputStream? = null
    private var sessionId = 0
    private var replyId = 0

    private fun connectSocket(timeoutMs: Int) {
        val s = Socket()
        s.tcpNoDelay = true
        s.connect(InetSocketAddress(host, port), timeoutMs)
        s.soTimeout = timeoutMs
        sock = s
        inp = DataInputStream(s.getInputStream().buffered())
        out = DataOutputStream(s.getOutputStream().buffered())
    }

    private fun send(cmd: Int, data: ByteArray = byteArrayOf()) {
        replyId += 1
        val p = Zk.packet(cmd, sessionId, replyId, data)
        out!!.write(p)
        out!!.flush()
    }

    private fun recv(): Zk.Response {
        val pre = ByteArray(4)
        inp!!.readFully(pre)
        val hdr = ByteArray(8)
        inp!!.readFully(hdr)
        val len = ((hdr[2].toInt() and 0xFF) or ((hdr[3].toInt() and 0xFF) shl 8))
        val dataAndCs = ByteArray(len + 2)
        inp!!.readFully(dataAndCs)
        val full = pre + hdr + dataAndCs
        val r = Zk.parseResponse(full)
        sessionId = r.sessionId
        replyId = r.replyId
        return r
    }

    fun connect(timeoutMs: Int = 5000) {
        connectSocket(timeoutMs)
        send(Zk.CMD_CONNECT)
        val r = recv()
        if (r.cmd == Zk.CMD_ACK_UNAUTH) {
            // password auth: send MD5-less legacy auth packet (cmd 2000 with password dword)
            val bb = java.nio.ByteBuffer.allocate(4).order(java.nio.ByteOrder.LITTLE_ENDIAN)
                .putInt(password).array()
            send(Zk.CMD_CONNECT, bb)
            val r2 = recv()
            if (r2.cmd != Zk.CMD_ACK_OK) throw ZkProtocolException("authentication failed")
        } else if (r.cmd != Zk.CMD_ACK_OK) {
            throw ZkProtocolException("connect refused (cmd=${r.cmd})")
        }
    }

    fun getAttLog(): List<Zk.AttLog> {
        send(Zk.CMD_GET_ATT_LOG)
        val r = recv()
        if (r.cmd != Zk.CMD_ACK_DATA && r.cmd != Zk.CMD_ACK_OK) {
            throw ZkProtocolException("att-log refused (cmd=${r.cmd})")
        }
        return Zk.parseAttLog(r.data)
    }

    fun readOptions(vararg keys: String): Map<String, String> {
        send(Zk.CMD_OPTIONS_RQ, Zk.optionsRequest(*keys))
        val r = recv()
        return Zk.parseOptions(r.data)
    }

    fun enableDevice() { send(Zk.CMD_ENABLE_DEVICE); recv() }

    fun disconnect() {
        try { send(Zk.CMD_EXIT); recv() } catch (_: Exception) {}
        try { sock?.close() } catch (_: Exception) {}
        sock = null
    }

    companion object {
        /** One-shot: connect, fetch logs, options, exit. */
        fun fetchOnce(
            host: String,
            port: Int = 4370,
            timeoutMs: Int = 5000
        ): Pair<List<Zk.AttLog>, Map<String, String>> {
            val c = ZkClient(host, port)
            c.connect(timeoutMs)
            return try {
                val logs = c.getAttLog()
                val opts = try {
                    c.readOptions("~SerialNumber", "~DeviceName", "FirmVer", "~Platform")
                } catch (_: Exception) { emptyMap() }
                try { c.enableDevice() } catch (_: Exception) {}
                logs to opts
            } finally {
                c.disconnect()
            }
        }
    }
}
