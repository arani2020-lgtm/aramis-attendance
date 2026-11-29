package com.aramis.sec.chat

import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap

/**
 * Ephemeral P2P chat runtime — RAM-only, AES-GCM end-to-end per session.
 * Host: TCP server + UDP announce {code} on port 43700; clients join by the
 * one-time code (proof-of-code HMAC binds the ECDH keys), host relays to peers.
 * Nothing is ever written to disk: messages live in EphemeralStore until exit.
 */
class ChatManager(private val emit: (String) -> Unit) {

    val store = EphemeralStore()
    private var mode: String = ""   // "host" | "client" | ""
    private var roomKey: ByteArray? = null
    private var code: String = ""
    private var codeUsed = false
    private var server: ServerSocket? = null
    private var announceSock: DatagramSocket? = null
    private var announceThread: Thread? = null
    private var clientSock: Socket? = null
    private var sessionKey: javax.crypto.SecretKey? = null
    private var myName = "کاربر"
    private var myPrivB64 = ""
    private var myPubB64 = ""

    private class Peer(val name: String, val sock: Socket, val key: javax.crypto.SecretKey) {
        val out: DataOutputStream = DataOutputStream(sock.getOutputStream().buffered())
        var alive = true
    }
    private val peers = ConcurrentHashMap<String, Peer>()

    /* ---------------- host ---------------- */
    @Synchronized
    fun startHost(myName: String, port: Int = 45455): String {
        close()
        this.myName = myName.ifBlank { "میزبان" }
        mode = "host"
        store.clearAll()
        codeUsed = false
        roomKey = ChatCrypto.newRoomKey()
        code = ChatCrypto.codeFrom(roomKey!!)
        val kp = ChatCrypto.ecdhPair()
        myPrivB64 = ChatCrypto.privB64(kp.private)
        myPubB64 = ChatCrypto.pubB64(kp.public)

        server = ServerSocket()
        server!!.reuseAddress = true
        server!!.bind(InetSocketAddress(port))
        Thread { acceptLoop() }.start()
        startAnnounce(port)
        sendState("hosting", "code=$code")
        return code
    }

    fun newCode(): String {
        check(mode == "host") { "not hosting" }
        codeUsed = false
        roomKey = ChatCrypto.newRoomKey()
        code = ChatCrypto.codeFrom(roomKey!!)
        sendState("code", code)
        return code
    }

    private fun startAnnounce(port: Int) {
        announceThread = Thread {
            try {
                announceSock = DatagramSocket(null).apply {
                    reuseAddress = true
                    broadcast = true
                    bind(InetSocketAddress(43700))
                }
                val targets = mutableListOf(InetAddress.getByName("255.255.255.255"))
                try {
                    val nis = NetworkInterface.getNetworkInterfaces()
                    while (nis.hasMoreElements()) {
                        val ni = nis.nextElement()
                        if (!ni.isUp || ni.isLoopback || ni.isPointToPoint) continue
                        val addrs = ni.inetAddresses
                        while (addrs.hasMoreElements()) {
                            val a = addrs.nextElement()
                            if (a is java.net.Inet4Address && !a.isLoopbackAddress) {
                                val p = a.hostAddress?.split(".") ?: continue
                                if (p.size == 4) targets.add(InetAddress.getByName("${p[0]}.${p[1]}.${p[2]}.255"))
                            }
                        }
                    }
                } catch (_: Exception) {}
                while (mode == "host" && announceSock != null && !announceSock!!.isClosed) {
                    // پیلود هر بار ساخته می‌شود: بعد از مصرفِ کد، دیگر کد تبلیغ نمی‌شود
                    val payload = MiniJson.encode(mapOf(
                        "app" to "aramis", "code" to if (codeUsed) "" else code,
                        "host" to localIp(), "port" to port.toString(), "name" to myName
                    )).toByteArray(StandardCharsets.UTF_8)
                    for (t in targets) {
                        try {
                            val send = DatagramPacket(payload, payload.size, t, 43700)
                            announceSock!!.send(send)
                        } catch (_: Exception) {}
                    }
                    Thread.sleep(2000)
                }
            } catch (_: Exception) {}
        }.also { it.isDaemon = true; it.start() }
    }

    private fun acceptLoop() {
        try {
            while (mode == "host" && server?.isClosed == false) {
                val s = server!!.accept()
                Thread { handlePeer(s) }.start()
            }
        } catch (_: Exception) {}
    }

    private fun handlePeer(s: Socket) {
        try {
            s.soTimeout = 20000
            val inp = DataInputStream(s.getInputStream().buffered())
            val out = DataOutputStream(s.getOutputStream().buffered())
            // 1) client 'hi' (plain): pub + name + code-proof
            val hi = ChatFrame.decode(FrameStream.read(inp))
            if (hi.type != "hi") { s.close(); return }
            val peerPub = hi.fields["pub"] ?: ""
            val peerName = hi.fields["name"]?.ifBlank { "مهمان" } ?: "مهمان"
            val proof = Base64.getDecoder().decode(hi.fields["proof"] ?: "")
            val keyForCode = java.security.MessageDigest.getInstance("SHA-256")
                .digest("aramis-chat-v1|$code".toByteArray(StandardCharsets.UTF_8))
            if (!ChatCrypto.verifyCodeProof(code, peerPub, proof)) {
                FrameStream.write(out, ChatFrame.of("t" to "sys", "txt" to "کد اشتباه است").encode())
                s.close(); return
            }
            if (codeUsed) {
                FrameStream.write(out, ChatFrame.of("t" to "sys", "txt" to "این کد قبلاً مصرف شده؛ از میزبان کد جدید بگیر").encode())
                s.close(); return
            }
            codeUsed = true
            // 2) host 'hi' (plain): our pub + proof
            FrameStream.write(out, ChatFrame.of(
                "t" to "hi", "pub" to myPubB64, "name" to myName,
                "proof" to Base64.getEncoder().encodeToString(ChatCrypto.codeProof(code, myPubB64))
            ).encode())
            // 3) shared session key
            val session = ChatCrypto.sharedKey(ChatCrypto.decodePriv(myPrivB64), peerPub)
            s.soTimeout = 0   // idle chats must never time out
            val peer = Peer(peerName, s, session)
            val pid = "P" + Integer.toHexString(s.hashCode())
            peers[pid] = peer
            store.add(ChatMsg(java.util.UUID.randomUUID().toString(), "سیستم", false,
                "$peerName متصل شد 🔒", System.currentTimeMillis()))
            emitSys("$peerName متصل شد")
            relaySystem("$peerName وارد گفتگو شد")
            try {
                while (peer.alive) {
                    val sealed = FrameStream.read(inp)
                    val plain = ChatCrypto.open(session, sealed)
                    relayFrame(plain, excludePid = pid)
                    handlePlain(plain, peerName)
                }
            } catch (_: Exception) {}
            peers.remove(pid)
            peer.alive = false
            store.add(ChatMsg(java.util.UUID.randomUUID().toString(), "سیستم", false,
                "$peerName خارج شد", System.currentTimeMillis()))
            emitSys("$peerName خارج شد")
        } catch (e: Exception) {
            try { s.close() } catch (_: Exception) {}
        }
    }

    /* ---------------- client ---------------- */
    fun join(code: String, hostIp: String, port: Int = 45455, myName: String): Boolean {
        close()
        this.myName = myName.ifBlank { "مهمان" }
        this.code = code
        mode = "client"
        store.clearAll()
        var ip = hostIp
        if (ip.isBlank()) ip = discoverHost(code)
        if (ip.isBlank()) { sendState("error", "دستگاهی با این کد در شبکه پیدا نشد"); return false }
        val kp = ChatCrypto.ecdhPair()
        myPrivB64 = ChatCrypto.privB64(kp.private)
        myPubB64 = ChatCrypto.pubB64(kp.public)
        try {
            val s = Socket()
            s.connect(InetSocketAddress(ip, port), 6000)
            s.soTimeout = 20000
            clientSock = s
            val out = DataOutputStream(s.getOutputStream().buffered())
            val inp = DataInputStream(s.getInputStream().buffered())
            FrameStream.write(out, ChatFrame.of(
                "t" to "hi", "pub" to myPubB64, "name" to this.myName,
                "proof" to Base64.getEncoder().encodeToString(ChatCrypto.codeProof(code, myPubB64))
            ).encode())
            val hostHi = ChatFrame.decode(FrameStream.read(inp))
            if (hostHi.type != "hi" || !ChatCrypto.verifyCodeProof(code, hostHi.fields["pub"] ?: "",
                    Base64.getDecoder().decode(hostHi.fields["proof"] ?: ""))) {
                sendState("error", "تأیید میزبان ناموفق — کد را چک کن")
                return false
            }
            sessionKey = ChatCrypto.sharedKey(ChatCrypto.decodePriv(myPrivB64), hostHi.fields["pub"] ?: "")
            s.soTimeout = 0   // idle chats must never time out
            sendState("joined", "host=${hostHi.fields["name"] ?: "میزبان"}")
            while (true) {
                val sealed = FrameStream.read(inp)
                val plain = ChatCrypto.open(sessionKey!!, sealed)
                handlePlain(plain, hostHi.fields["name"] ?: "میزبان")
            }
        } catch (_: java.io.EOFException) {
            sendState("closed", "میزبان گفتگو را بست")
        } catch (e: Exception) {
            if (mode == "client") sendState("closed", e.message ?: "اتصال قطع شد")
        }
        return true
    }

    private fun discoverHost(code: String): String {
        return try {
            DatagramSocket(null).use { sock ->
                sock.reuseAddress = true
                sock.soTimeout = 6000
                sock.bind(InetSocketAddress(43700))
                val buf = ByteArray(512)
                val deadline = System.currentTimeMillis() + 8000
                while (System.currentTimeMillis() < deadline) {
                    val dp = DatagramPacket(buf, buf.size)
                    try { sock.receive(dp) } catch (_: Exception) { continue }
                    val f = MiniJson.decode(String(dp.data, dp.offset, dp.length, StandardCharsets.UTF_8))
                    if (f["app"] == "aramis" && f["code"] == code) return f["host"] ?: ""
                }
                ""
            }
        } catch (_: Exception) { "" }
    }

    /* ---------------- common ---------------- */
    private fun handlePlain(plain: ByteArray, fromName: String) {
        val f = ChatFrame.decode(plain)
        when (f.type) {
            "m" -> {
                val id2 = f.id.ifBlank { java.util.UUID.randomUUID().toString() }
                val ts = (f.fields["ts"] ?: "0").toLongOrNull() ?: System.currentTimeMillis()
                store.add(ChatMsg(id2, f.fields["from"] ?: fromName, false, f.fields["txt"] ?: "", ts))
                emit("msg:" + MiniJson.encode(mapOf(
                    "id" to id2, "from" to (f.fields["from"] ?: fromName),
                    "txt" to (f.fields["txt"] ?: ""), "ts" to ts.toString(), "mine" to "0")))
            }
            "del" -> { store.delete(f.id); emit("del:" + f.id) }
            "pin" -> {
                val on = f.fields["on"] == "1"
                store.pin(f.id, on)
                emit("pin:" + f.id + ":" + (if (on) "1" else "0"))
            }
            "fm" -> {
                store.add(ChatMsg(f.id, f.fields["from"] ?: fromName, false, "",
                    (f.fields["ts"] ?: "0").toLongOrNull() ?: System.currentTimeMillis(),
                    fileName = f.fields["name"] ?: "file", mime = f.fields["mime"] ?: "application/octet-stream",
                    size = (f.fields["size"] ?: "0").toLongOrNull() ?: 0))
                emit("fm:" + MiniJson.encode(mapOf(
                    "id" to f.id, "from" to (f.fields["from"] ?: fromName),
                    "name" to (f.fields["name"] ?: "file"), "mime" to (f.fields["mime"] ?: ""),
                    "size" to (f.fields["size"] ?: "0"), "ts" to (f.fields["ts"] ?: "0"))))
            }
            "fc" -> {
                val m = store.get(f.id)
                if (m != null && m.data == null) m.data = ByteArray(0)
                if (m != null) {
                    val part = Base64.getDecoder().decode(f.fields["b64"] ?: "")
                    m.data = (m.data ?: ByteArray(0)) + part
                    emit("fc:" + f.id + ":" + f.fields["seq"])
                    if (m.size > 0 && (m.data ?: ByteArray(0)).size >= m.size) {
                        // دادهٔ کامل به JS برگردد تا ذخیره/بازکردن فایل ممکن شود
                        emit("fdone:" + f.id + ":" + Base64.getEncoder().encodeToString(m.data))
                    }
                }
            }
            "sys" -> emitSys(f.fields["txt"] ?: "")
        }
    }

    fun sendText(text: String) {
        val f = ChatFrame.of("t" to "m", "id" to java.util.UUID.randomUUID().toString(),
            "from" to myName, "txt" to text, "ts" to System.currentTimeMillis().toString())
        store.add(ChatMsg(f.id, myName, true, text, System.currentTimeMillis()))
        sendToPeers(f)
        emit("msg")
    }

    fun sendFile(fileName: String, mime: String, data: ByteArray) {
        val id = java.util.UUID.randomUUID().toString()
        store.add(ChatMsg(id, myName, true, "", System.currentTimeMillis(),
            fileName = fileName, mime = mime))
        sendToPeers(ChatFrame.of("t" to "fm", "id" to id, "from" to myName,
            "name" to fileName, "mime" to mime, "size" to data.size.toString(),
            "ts" to System.currentTimeMillis().toString()))
        val chunks = FileChunker.chunkB64(data)
        chunks.forEachIndexed { i, c ->
            sendToPeers(ChatFrame.of("t" to "fc", "id" to id, "seq" to i.toString(), "b64" to c))
        }
        emit("msg")
    }

    fun deleteBothSides(id: String) {
        store.delete(id)
        sendToPeers(ChatFrame.of("t" to "del", "id" to id))
        emit("del:$id")
    }

    fun pin(id: String, on: Boolean) {
        store.pin(id, on)
        sendToPeers(ChatFrame.of("t" to "pin", "id" to id, "on" to if (on) "1" else "0"))
        emit("pin")
    }

    private fun sendToPeers(f: ChatFrame) {
        val plain = f.encode()
        if (mode == "host") {
            peers.values.filter { it.alive }.forEach { p ->
                try { FrameStream.write(p.out, ChatCrypto.seal(p.key, plain)) } catch (_: Exception) { p.alive = false }
            }
        } else {
            val k = sessionKey ?: return
            try {
                val out = DataOutputStream(clientSock!!.getOutputStream().buffered())
                FrameStream.write(out, ChatCrypto.seal(k, plain))
            } catch (_: Exception) { sendState("closed", "اتصال قطع شد") }
        }
    }

    private fun relayFrame(plain: ByteArray, excludePid: String) {
        peers.entries.filter { it.key != excludePid && it.value.alive }.forEach { (_, p) ->
            try { FrameStream.write(p.out, ChatCrypto.seal(p.key, plain)) } catch (_: Exception) { p.alive = false }
        }
    }

    private fun relaySystem(txt: String) = sendToPeers(ChatFrame.of("t" to "sys", "txt" to txt))
    private fun emitSys(txt: String) { emit("sys:" + MiniJson.encode(mapOf("txt" to txt))) }

    private fun sendState(state: String, detail: String) =
        emit("state:" + MiniJson.encode(mapOf("state" to state, "detail" to detail)))

    fun localIp(): String {
        try {
            val nis = NetworkInterface.getNetworkInterfaces()
            while (nis.hasMoreElements()) {
                val ni = nis.nextElement()
                if (!ni.isUp || ni.isLoopback) continue
                val addrs = ni.inetAddresses
                while (addrs.hasMoreElements()) {
                    val a = addrs.nextElement()
                    if (a is java.net.Inet4Address && !a.isLoopbackAddress) return a.hostAddress ?: ""
                }
            }
        } catch (_: Exception) {}
        return ""
    }

    @Synchronized
    fun close() {
        mode = ""
        try { announceThread?.interrupt() } catch (_: Exception) {}
        try { announceSock?.close() } catch (_: Exception) {}
        announceSock = null
        try { server?.close() } catch (_: Exception) {}
        server = null
        try { clientSock?.close() } catch (_: Exception) {}
        clientSock = null
        peers.values.forEach { try { it.sock.close() } catch (_: Exception) {} }
        peers.clear()
        store.clearAll()
    }

    fun info(): Map<String, String> = mapOf(
        "mode" to mode, "code" to code, "codeUsed" to codeUsed.toString(),
        "myName" to myName, "ip" to localIp(), "peers" to peers.size.toString()
    )
}
