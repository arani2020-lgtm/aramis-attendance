package com.aramis.net.discovery

import com.aramis.net.zk.Zk
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicInteger

/**
 * Attendance-device discovery over every available transport:
 *  - UDP broadcast 4370 (ZKTeco "SearchDevice") — WiFi/LAN/USB-ethernet interfaces alike
 *  - TCP 4370 probe sweep of each interface's IPv4 subnet (cable, hotspot, tether)
 * Both paths are transport-agnostic: any interface with an IPv4 address is scanned,
 * which covers WiFi, wired ethernet (USB-C RJ45 adapters), and USB tethering.
 */
object DeviceScanner {

    data class Found(val device: Zk.DeviceInfo, val via: String)

    fun ipv4Subnets(): List<String> {
        val out = LinkedHashSet<String>()
        val nis = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
        while (nis.hasMoreElements()) {
            val ni = nis.nextElement()
            if (!ni.isUp || ni.isLoopback) continue
            val addrs = ni.inetAddresses ?: continue
            while (addrs.hasMoreElements()) {
                val a = addrs.nextElement()
                if (a is java.net.Inet4Address && !a.isLoopbackAddress) {
                    out.add(a.hostAddress ?: continue)
                }
            }
        }
        return out.toList()
    }

    private fun subnetOf(ip: String): String {
        val p = ip.split(".")
        return if (p.size == 4) "${p[0]}.${p[1]}.${p[2]}" else ""
    }

    /** UDP broadcast on port 4370; collects replies for ~timeoutMs. */
    fun udpSweep(timeoutMs: Long = 3500): List<Found> {
        val found = LinkedHashMap<String, Found>()
        try {
            DatagramSocket(null).use { sock ->
                sock.broadcast = true
                sock.reuseAddress = true
                sock.soTimeout = 500
                val frame = Zk.searchFrame()
                val sendTargets = mutableListOf("255.255.255.255")
                ipv4Subnets().forEach { ip ->
                    val sub = subnetOf(ip)
                    if (sub.isNotEmpty()) { sendTargets.add("$sub.255") }
                }
                for (t in sendTargets) {
                    try {
                        sock.send(DatagramPacket(frame, frame.size, InetAddress.getByName(t), 4370))
                    } catch (_: Exception) {}
                }
                val buf = ByteArray(1024)
                val deadline = System.currentTimeMillis() + timeoutMs
                while (System.currentTimeMillis() < deadline) {
                    val dp = DatagramPacket(buf, buf.size)
                    try { sock.receive(dp) } catch (_: java.net.SocketTimeoutException) { continue } catch (_: Exception) { break }
                    val info = Zk.parseSearchReply(dp.data.copyOf(dp.length), dp.address.hostAddress ?: "", dp.port)
                    if (info != null && found[info.ip] == null) {
                        found[info.ip] = Found(info, "UDP")
                    }
                }
            }
        } catch (_: Exception) {}
        return found.values.toList()
    }

    /** Parallel TCP 4370 connect-probe of each subnet x.1..x.254. */
    fun tcpSweep(timeoutMs: Int = 400, threads: Int = 64, progress: (Int) -> Unit = {}): List<Found> {
        val found = ConcurrentLinkedQueue<Found>()
        val hosts = LinkedHashSet<String>()
        ipv4Subnets().forEach { ip ->
            val sub = subnetOf(ip)
            if (sub.isNotEmpty()) for (i in 1..254) hosts.add("$sub.$i")
        }
        val list = hosts.toList()
        val done = AtomicInteger(0)
        val idx = AtomicInteger(0)
        val workers = List(minOf(threads, maxOf(1, list.size))) {
            Thread {
                while (true) {
                    val i = idx.getAndIncrement()
                    if (i >= list.size) return@Thread
                    val h = list[i]
                    try {
                        val s = Socket()
                        s.connect(InetSocketAddress(h, 4370), timeoutMs)
                        s.close()
                        found.add(Found(Zk.DeviceInfo(h, 4370, "", "دستگاه تردد (پورت 4370)", "", ""), "TCP"))
                    } catch (_: Exception) {}
                    val d = done.incrementAndGet()
                    if (d % 32 == 0) progress(d)
                }
            }
        }
        workers.forEach { it.start() }
        workers.forEach { it.join() }
        return found.toList()
    }
}
