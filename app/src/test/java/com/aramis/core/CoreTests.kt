package com.aramis.core

import com.aramis.net.zk.Zk
import com.aramis.net.zk.ZkProtocolException
import com.aramis.sec.chat.ChatCrypto
import com.aramis.sec.chat.ChatFrame
import com.aramis.sec.chat.ChatManager
import com.aramis.sec.chat.EphemeralStore
import com.aramis.sec.chat.FileChunker
import com.aramis.sec.chat.FrameStream
import com.aramis.sec.chat.MiniJson
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicReference

class CoreTests {

    /* ---------- ZKTeco checksum (pyzk-compatible golden values) ---------- */
    @Test
    fun checksum_connect_body() {
        // CMD_CONNECT body: cmd=2000 LE, len=0, session=0, reply=0
        val body = byteArrayOf(0xD0.toByte(), 0x07, 0, 0, 0, 0, 0, 0)
        assertEquals(63535, Zk.checksum(body))          // ~2000 & 0xFFFF
    }

    @Test
    fun checksum_odd_length() {
        assertEquals(65534, Zk.checksum(byteArrayOf(0x01)))
    }

    @Test
    fun checksum_all_zero() {
        assertEquals(0xFFFF, Zk.checksum(ByteArray(8)))
    }

    /* ---------- packet / response roundtrip ---------- */
    @Test
    fun response_roundtrip() {
        val data = "hello-Persian-سلام".toByteArray(Charsets.UTF_8)
        val bb = ByteBuffer.allocate(8 + data.size).order(ByteOrder.LITTLE_ENDIAN)
            .putShort(Zk.CMD_ACK_DATA.toShort()).putShort(data.size.toShort())
            .putShort(1234.toShort()).putShort(5.toShort()).put(data).array()
        val cs = Zk.checksum(bb)
        val reply = byteArrayOf(0xD5.toByte(), 0x50, 0x82.toByte(), 0x7D.toByte()) + bb +
            byteArrayOf((cs and 0xFF).toByte(), ((cs ushr 8) and 0xFF).toByte())
        val r = Zk.parseResponse(reply)
        assertEquals(Zk.CMD_ACK_DATA, r.cmd)
        assertEquals(1234, r.sessionId)
        assertEquals(5, r.replyId)
        assertArrayEquals(data, r.data)
    }

    @Test(expected = ZkProtocolException::class)
    fun response_bad_prefix_rejected() {
        Zk.parseResponse(ByteArray(16))
    }

    /* ---------- attendance log parsing ---------- */
    @Test
    fun attlog_parse_and_time_roundtrip() {
        val when1 = Zk.buildTime(2026, 8, 1, 9, 30, 0)
        val when2 = Zk.buildTime(2026, 8, 31, 22, 5, 44)
        val rec1 = ByteArray(16)
        "1".toByteArray(Charsets.ISO_8859_1).copyInto(rec1)
        rec1[9] = 1; rec1[10] = 1
        putDword(rec1, 11, when1)
        val rec2 = ByteArray(16)
        "255".toByteArray(Charsets.ISO_8859_1).copyInto(rec2)
        rec2[9] = 0; rec2[10] = 6
        putDword(rec2, 11, when2)
        val data = ByteBuffer.allocate(8 + 32).order(ByteOrder.LITTLE_ENDIAN)
            .putInt(8 + 32).putInt(2).put(rec1).put(rec2).array()
        val logs = Zk.parseAttLog(data)
        assertEquals(2, logs.size)
        assertEquals("1", logs[0].userId)
        assertEquals(when1, logs[0].seconds)
        assertEquals(1, logs[0].punch)
        assertEquals("255", logs[1].userId)
        assertArrayEquals(intArrayOf(2026, 8, 1, 9, 30, 0), Zk.epochTime(logs[0].seconds))
        assertArrayEquals(intArrayOf(2026, 8, 31, 22, 5, 44), Zk.epochTime(logs[1].seconds))
    }

    private fun putDword(dst: ByteArray, off: Int, v: Long) {
        dst[off] = (v and 0xFF).toByte()
        dst[off + 1] = ((v ushr 8) and 0xFF).toByte()
        dst[off + 2] = ((v ushr 16) and 0xFF).toByte()
        dst[off + 3] = ((v ushr 24) and 0xFF).toByte()
    }

    @Test
    fun options_parse() {
        val data = "~SerialNumber=AB123456789\r\n~DeviceName=ZK-Test\u0000".toByteArray(Charsets.ISO_8859_1)
        val m = Zk.parseOptions(data)
        assertEquals("AB123456789", m["~SerialNumber"])
        assertEquals("ZK-Test", m["~DeviceName"])
    }

    @Test
    fun search_frame_and_reply() {
        val f = Zk.searchFrame()
        assertEquals(90, f.size)
        assertEquals(0x0A, f[0].toInt() and 0xFF)
        assertEquals(0x2A, f[3].toInt() and 0xFF and 0x2A)
        val reply = "SN=AB123456789,DeviceName=ZK-Test,IPAddress=192.168.1.201,MAC=AA:BB:CC:DD:EE:FF"
            .toByteArray(Charsets.ISO_8859_1)
        val info = Zk.parseSearchReply(reply, "192.168.1.201", 4370)!!
        assertEquals("AB123456789", info.sn)
        assertEquals("ZK-Test", info.name)
        assertEquals("192.168.1.201", info.ip)
        // anonymous responder still surfaces as bare device
        val bare = Zk.parseSearchReply(ByteArray(20), "10.0.0.5", 4370)!!
        assertEquals("10.0.0.5", bare.ip)
    }

    /* ---------- MiniJson ---------- */
    @Test
    fun minijson_roundtrip() {
        val src = mapOf(
            "t" to "m", "txt" to "سلام «دنیا» \"quote\"\nخط دوم\\دوم", "ts" to "1690000000000"
        )
        val dec = MiniJson.decode(MiniJson.encode(src))
        assertEquals(src["txt"], dec["txt"])
        assertEquals(src["ts"], dec["ts"])
    }

    /* ---------- crypto ---------- */
    @Test
    fun ecdh_same_shared_secret_and_seal_open() {
        val a = ChatCrypto.ecdhPair()
        val b = ChatCrypto.ecdhPair()
        val kA = ChatCrypto.sharedKey(a.private, ChatCrypto.pubB64(b.public))
        val kB = ChatCrypto.sharedKey(b.private, ChatCrypto.pubB64(a.public))
        assertEquals(ChatCrypto.pubB64(a.public), ChatCrypto.pubB64(a.public))
        val msg = "پیام محرمانه 🔐".toByteArray(Charsets.UTF_8)
        val sealed = ChatCrypto.seal(kA, msg)
        assertArrayEquals(msg, ChatCrypto.open(kB, sealed))
        // tamper detection
        val tampered = sealed.copyOf().also { it[sealed.size - 1] = (it[sealed.size - 1].toInt() xor 1).toByte() }
        try {
            ChatCrypto.open(kB, tampered)
            fail("tampered payload must not decrypt")
        } catch (_: Exception) { /* expected */ }
    }

    @Test
    fun code_proof_verify() {
        val pub = ChatCrypto.pubB64(ChatCrypto.ecdhPair().public)
        val proof = ChatCrypto.codeProof("482913", pub)
        assertTrue(ChatCrypto.verifyCodeProof("482913", pub, proof))
        assertFalse(ChatCrypto.verifyCodeProof("482914", pub, proof))
    }

    @Test
    fun one_time_code_shape() {
        val c = ChatCrypto.codeFrom(ChatCrypto.newRoomKey())
        assertTrue(c.length == 6 && c.all { it.isDigit() })
    }

    /* ---------- frames + stream ---------- */
    @Test
    fun frame_stream_roundtrip() {
        val bo = ByteArrayOutputStream()
        val f = ChatFrame.of("t" to "m", "id" to "x1", "txt" to "hello\nworld")
        FrameStream.write(bo, f.encode())
        val inp = ByteArrayInputStream(bo.toByteArray())
        val got = ChatFrame.decode(FrameStream.read(inp))
        assertEquals("m", got.type)
        assertEquals("hello\nworld", got.fields["txt"])
    }

    /* ---------- ephemeral store + files ---------- */
    @Test
    fun ephemeral_store_ram_semantics() {
        val s = EphemeralStore()
        val m = com.aramis.sec.chat.ChatMsg("id1", "عباس", true, "متن", 123)
        s.add(m)
        s.pin("id1", true)
        assertTrue(s.get("id1")!!.pinned)
        assertEquals(1, s.pinned().size)
        assertTrue(s.delete("id1"))
        assertNull(s.get("id1"))
        s.clearAll()
        assertEquals(0, s.list().size)
    }

    @Test
    fun file_chunker_roundtrip() {
        val rnd = java.util.Random(42)
        val data = ByteArray(200_000).also { rnd.nextBytes(it) }
        val chunks = FileChunker.chunkB64(data)
        assertTrue(chunks.size >= 4)
        assertArrayEquals(data, FileChunker.assemble(chunks))
    }

    /* ---------- END-TO-END encrypted chat over real localhost sockets ---------- */
    @Test
    fun chat_host_client_e2e() {
        val hostEvents = AtomicReference<String>("")
        val clientEvents = AtomicReference<String>("")
        val joined = java.util.concurrent.CountDownLatch(1)
        val host = ChatManager { e -> hostEvents.set(e) }
        val client = ChatManager { e ->
            clientEvents.set(e)
            if (e.startsWith("state:") && e.contains("\"joined\"")) joined.countDown()
        }
        val port = 45679
        val code = host.startHost("میزبان", port)
        assertTrue(code.length == 6)
        try {
            Thread { client.join(code, "127.0.0.1", port, "مهمان") }.start()
            assertTrue(joined.await(8, java.util.concurrent.TimeUnit.SECONDS))
            // client → host
            client.sendText("سلام از مهمان")
            waitUntil { host.store.list().any { it.text == "سلام از مهمان" } }
            // host → client
            host.sendText("پاسخ میزبان")
            waitUntil { client.store.list().any { it.text == "پاسخ میزبان" } }
            // wrong code must be rejected
            val intruder = ChatManager { _ -> }
            try {
                assertFalse(intruder.join("000000", "127.0.0.1", port, "نفوذی"))
            } finally { intruder.close() }
            // two-way delete
            val id = client.store.list().first { it.text == "سلام از مهمان" }.id
            client.deleteBothSides(id)
            waitUntil { host.store.get(id) == null }
            // pin
            val hid = host.store.list().first { it.text == "پاسخ میزبان" }.id
            host.pin(hid, true)
            waitUntil { client.store.get(hid)?.pinned == true }
        } finally {
            host.close(); client.close()
        }
    }

    private fun waitUntil(timeoutMs: Long = 8000, cond: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (cond()) return
            Thread.sleep(50)
        }
        fail("condition not met within ${timeoutMs}ms")
    }
}
