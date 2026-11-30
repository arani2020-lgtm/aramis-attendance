package com.aramis.attendance

import android.annotation.SuppressLint
import android.content.Context
import android.net.wifi.WifiManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * چت و اشتراک داده روی شبکه محلی (Wi-Fi مشترک):
 * - سرور TCP کوچک روی پورت 47477 برای دریافت پیام چت و ساعت‌ها
 * - کشف دستگاه‌ها با UDP broadcast روی پورت 47478
 * همه‌ی ترافیک از طریق پل JS (lanPost) انجام می‌شود تا CORSWebView مشکلی نسازد.
 */
class LanSync(private val ctx: Context, private val onEvent: (String) -> Unit) {
    companion object {
        const val PORT = 47477
        const val UPORT = 47478
    }

    @Volatile
    var running = false
        private set

    @Volatile
    private var displayName = "دستگاه"

    private var server: ServerSocket? = null
    private var udp: DatagramSocket? = null
    private var multicast: WifiManager.MulticastLock? = null
    private val pool = Executors.newCachedThreadPool()
    private val peers = ConcurrentHashMap<String, JSONObject>()

    @SuppressLint("WifiManagerPotentialLeak")
    fun start(name: String) {
        if (running) return
        displayName = if (name.isBlank()) "دستگاه" else name
        running = true
        try {
            val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            multicast = wm.createMulticastLock("lanSync").apply {
                setReferenceCounted(false)
                acquire()
            }
        } catch (_: Exception) {
        }
        pool.execute { runServer() }
        pool.execute { runUdp() }
        announce()
    }

    fun stop() {
        running = false
        try { server?.close() } catch (_: Exception) {}
        try { udp?.close() } catch (_: Exception) {}
        try { multicast?.release() } catch (_: Exception) {}
    }

    fun setName(n: String) {
        displayName = if (n.isBlank()) displayName else n
        announce()
    }

    fun announce() {
        pool.execute {
            try {
                val s = DatagramSocket()
                s.broadcast = true
                val j = JSONObject()
                    .put("type", "announce")
                    .put("name", displayName)
                    .put("ip", myIp())
                    .put("port", PORT)
                val b = j.toString().toByteArray(Charsets.UTF_8)
                s.send(DatagramPacket(b, b.size, InetAddress.getByName("255.255.255.255"), UPORT))
                s.close()
            } catch (_: Exception) {
            }
        }
    }

    fun peersJson(): String {
        val arr = JSONArray()
        for (p in peers.values) arr.put(p)
        return arr.toString()
    }

    fun myIp(): String {
        try {
            val en = NetworkInterface.getNetworkInterfaces()
            while (en.hasMoreElements()) {
                val ni = en.nextElement()
                val addrs = ni.inetAddresses
                while (addrs.hasMoreElements()) {
                    val a = addrs.nextElement()
                    if (!a.isLoopbackAddress && a.hostAddress?.contains(':') == false) return a.hostAddress
                }
            }
        } catch (_: Exception) {
        }
        return ""
    }

    fun post(ip: String, path: String, body: String, port: Int = PORT): String {
        return try {
            val conn = URL("http://$ip:$port$path").openConnection() as HttpURLConnection
            conn.connectTimeout = 5000
            conn.readTimeout = 10000
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            val b = body.toByteArray(Charsets.UTF_8)
            conn.setFixedLengthStreamingMode(b.size)
            conn.outputStream.use { it.write(b) }
            conn.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("err", e.message ?: "fail").toString()
        }
    }

    private fun runServer() {
        try {
            server = ServerSocket(PORT)
        } catch (e: Exception) {
            onEvent(JSONObject().put("type", "err").put("msg", "پورت اشغال است: ${e.message}").toString())
            running = false
            return
        }
        while (running) {
            val sock = try { server?.accept() } catch (_: Exception) { break } ?: break
            pool.execute { handle(sock) }
        }
    }

    private fun handle(sock: Socket) {
        try {
            sock.soTimeout = 8000
            val rd = BufferedReader(InputStreamReader(sock.getInputStream(), Charsets.UTF_8))
            val line = rd.readLine() ?: return
            var len = 0
            while (true) {
                val h = rd.readLine() ?: break
                if (h.isEmpty()) break
                val m = Regex("(?i)content-length:\\s*(\\d+)").find(h)
                if (m != null) len = m.groupValues[1].toInt()
            }
            val body = if (len > 0) {
                val c = CharArray(len)
                var off = 0
                while (off < len) {
                    val n = rd.read(c, off, len - off)
                    if (n < 0) break
                    off += n
                }
                String(c)
            } else ""
            val parts = line.split(" ")
            val path = if (parts.size > 1) parts[1] else "/"
            val resp = JSONObject()
            when {
                path.startsWith("/info") -> resp.put("ok", true).put("name", displayName).put("app", "attendance")
                path.startsWith("/chat") -> {
                    val j = JSONObject(body); j.put("type", "chat")
                    onEvent(j.toString()); resp.put("ok", true)
                }
                path.startsWith("/sync") -> {
                    val j = JSONObject(body); j.put("type", "sync")
                    onEvent(j.toString()); resp.put("ok", true)
                }
                else -> resp.put("ok", false)
            }
            val bytes = (resp.toString() + "\n").toByteArray(Charsets.UTF_8)
            val out = sock.getOutputStream()
            out.write(
                ("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n").toByteArray()
            )
            out.write(bytes)
            out.flush()
        } catch (_: Exception) {
        } finally {
            try { sock.close() } catch (_: Exception) {}
        }
    }

    private fun runUdp() {
        try {
            udp = DatagramSocket(UPORT)
            udp!!.broadcast = true
            udp!!.reuseAddress = true
            val buf = ByteArray(2048)
            while (running) {
                val p = DatagramPacket(buf, buf.size)
                udp!!.receive(p)
                val s = String(p.data, 0, p.length, Charsets.UTF_8)
                val j = JSONObject(s)
                if (j.optString("type") == "announce") {
                    val ip = p.address.hostAddress ?: continue
                    if (ip == myIp()) continue
                    val isNew = !peers.containsKey(ip)
                    peers[ip] = JSONObject()
                        .put("ip", ip)
                        .put("name", j.optString("name", "دستگاه"))
                        .put("port", j.optInt("port", PORT))
                        .put("ts", System.currentTimeMillis())
                    if (isNew) {
                        // جواب بده تا طرف هم ما را ببیند
                        announce()
                        onEvent(
                            JSONObject().put("type", "peer")
                                .put("ip", ip).put("name", j.optString("name", "دستگاه")).toString()
                        )
                    }
                }
            }
        } catch (_: Exception) {
        }
    }
}
