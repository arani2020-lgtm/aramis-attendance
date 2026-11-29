package com.aramis.sec.chat

import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/* ---------- minimal flat-string JSON (frames are flat maps) ---------- */
object MiniJson {
    fun encode(map: Map<String, String>): String {
        val sb = StringBuilder("{")
        map.entries.forEachIndexed { i, (k, v) ->
            if (i > 0) sb.append(',')
            sb.append('"').append(esc(k)).append('"').append(':').append('"').append(esc(v)).append('"')
        }
        return sb.append('}').toString()
    }

    /** Tolerant flat-object parser: extracts "key":"value" pairs. */
    fun decode(json: String): Map<String, String> {
        val out = HashMap<String, String>()
        val re = Regex("\"((?:[^\"\\\\]|\\\\.)*?)\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*?)\"")
        re.findAll(json).forEach { m ->
            out[unesc(m.groupValues[1])] = unesc(m.groupValues[2])
        }
        return out
    }

    private fun esc(s: String) = buildString {
        for (c in s) when (c) {
            '"' -> append("\\\""); '\\' -> append("\\\\")
            '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
            else -> if (c < ' ') append("\\u%04x".format(c.code)) else append(c)
        }
    }
    private fun unesc(s: String) = s
        .replace("\\\\", "\u0000BK\u0000")
        .replace("\\n", "\n").replace("\\r", "\r").replace("\\t", "\t")
        .replace("\\\"", "\"")
        .replace("\u0000BK\u0000", "\\")
}

/* ---------- crypto: ECDH P-256 → AES-256-GCM, HMAC-SHA256 proofs ---------- */
object ChatCrypto {
    private val rnd = SecureRandom()

    fun ecdhPair(): KeyPair {
        val g = KeyPairGenerator.getInstance("EC")
        g.initialize(ECGenParameterSpec("secp256r1"))
        return g.generateKeyPair()
    }

    fun pubB64(p: PublicKey): String = Base64.getEncoder().encodeToString(p.encoded)
    fun privB64(p: PrivateKey): String = Base64.getEncoder().encodeToString(p.encoded)

    fun decodePub(b64: String): PublicKey =
        KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(b64)))

    fun decodePriv(b64: String): PrivateKey =
        KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(Base64.getDecoder().decode(b64)))

    fun sharedKey(priv: PrivateKey, peerPubB64: String): SecretKey {
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(priv)
        ka.doPhase(decodePub(peerPubB64), true)
        val secret = ka.generateSecret()
        val digest = MessageDigest.getInstance("SHA-256").digest(secret)
        return SecretKeySpec(digest, "AES")
    }

    fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)

    fun hmacSha256(key: ByteArray, data: ByteArray): ByteArray {
        val m = Mac.getInstance("HmacSHA256")
        m.init(SecretKeySpec(key, "HmacSHA256"))
        return m.doFinal(data)
    }

    /** Proof that both sides know the one-time code, binding the exchanged pubkey. */
    fun codeProof(code: String, pubB64: String): ByteArray {
        val k = sha256("aramis-chat-v1|$code".toByteArray(StandardCharsets.UTF_8))
        return hmacSha256(k, pubB64.toByteArray(StandardCharsets.UTF_8))
    }

    fun verifyCodeProof(code: String, pubB64: String, proof: ByteArray): Boolean {
        return MessageDigest.isEqual(codeProof(code, pubB64), proof)
    }

    fun seal(key: SecretKey, plain: ByteArray): ByteArray {
        val nonce = ByteArray(12).also { rnd.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, nonce))
        return nonce + c.doFinal(plain)
    }

    fun open(key: SecretKey, sealed: ByteArray): ByteArray {
        if (sealed.size < 13) throw AEADBadTagException("short payload")
        val nonce = sealed.copyOfRange(0, 12)
        val ct = sealed.copyOfRange(12, sealed.size)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, nonce))
        return c.doFinal(ct)
    }

    /** 6-digit one-time code derived from the fresh room key. */
    fun codeFrom(roomKey: ByteArray): String {
        val h = sha256("code|${Base64.getEncoder().encodeToString(roomKey)}".toByteArray(StandardCharsets.UTF_8))
        val n = ((h[0].toInt() and 0x7F) shl 24) or ((h[1].toInt() and 0xFF) shl 16) or
            ((h[2].toInt() and 0xFF) shl 8) or (h[3].toInt() and 0xFF)
        return "%06d".format(n % 1_000_000)
    }

    fun newRoomKey(): ByteArray = ByteArray(32).also { rnd.nextBytes(it) }
}

/* ---------- encrypted chat frames ---------- */
data class ChatFrame(val fields: Map<String, String>) {
    val type: String get() = fields["t"] ?: ""
    val id: String get() = fields["id"] ?: ""
    fun encode(): ByteArray = MiniJson.encode(fields).toByteArray(StandardCharsets.UTF_8)

    companion object {
        fun of(vararg pairs: Pair<String, String>) = ChatFrame(mapOf(*pairs))
        fun decode(bytes: ByteArray): ChatFrame = ChatFrame(MiniJson.decode(String(bytes, StandardCharsets.UTF_8)))
    }
}

/** Length-prefixed frame stream over any socket streams. */
object FrameStream {
    fun write(out: java.io.OutputStream, bytes: ByteArray) {
        val len = bytes.size
        out.write(byteArrayOf((len ushr 8).toByte(), (len and 0xFF).toByte()))
        out.write(bytes)
        out.flush()
    }

    fun read(inp: java.io.InputStream): ByteArray {
        val head = ByteArray(2)
        var got = 0
        while (got < 2) {
            val n = inp.read(head, got, 2 - got)
            if (n < 0) throw java.io.EOFException("stream closed")
            got += n
        }
        val len = ((head[0].toInt() and 0xFF) shl 8) or (head[1].toInt() and 0xFF)
        val buf = ByteArray(len)
        got = 0
        while (got < len) {
            val n = inp.read(buf, got, len - got)
            if (n < 0) throw java.io.EOFException("stream closed mid-frame")
            got += n
        }
        return buf
    }
}

/* ---------- RAM-only message store: nothing touches disk ---------- */
data class ChatMsg(
    val id: String,
    val fromName: String,
    val mine: Boolean,
    val text: String,
    val ts: Long,
    var pinned: Boolean = false,
    var fileName: String = "",
    var mime: String = "",
    var size: Long = 0,
    var data: ByteArray? = null   // kept only in RAM while session lives
)

class EphemeralStore {
    private val msgs = java.util.concurrent.ConcurrentHashMap<String, ChatMsg>()
    val onUpdate: MutableList<() -> Unit> = mutableListOf()

    fun add(m: ChatMsg) { msgs[m.id] = m; fire() }
    fun get(id: String): ChatMsg? = msgs[id]
    fun delete(id: String): Boolean { val ok = msgs.remove(id) != null; if (ok) fire(); return ok }
    fun pin(id: String, on: Boolean): Boolean {
        val m = msgs[id] ?: return false
        m.pinned = on; fire(); return true
    }
    fun list(): List<ChatMsg> = msgs.values.sortedBy { it.ts }
    fun pinned(): List<ChatMsg> = list().filter { it.pinned }
    fun clearAll() { msgs.clear(); fire() }
    private fun fire() { onUpdate.forEach { try { it() } catch (_: Exception) {} } }
}

/* ---------- file chunking (base64 frames) ---------- */
object FileChunker {
    /* نکتهٔ مهم: فریم‌ها طول ۲بایتی دارند (بیشینهٔ 65535)؛ چانک ۴۸KB → باینری 65536 نویسهٔ
       Base64 + سرJSON → از حد می‌گذشت و استریم قفل می‌شد؛ ۳۰KB امن است */
    const val CHUNK = 30 * 1024

    fun chunkB64(data: ByteArray): List<String> {
        val out = ArrayList<String>()
        val enc = Base64.getEncoder()
        var i = 0
        while (i < data.size) {
            val end = minOf(i + CHUNK, data.size)
            out.add(enc.encodeToString(data.copyOfRange(i, end)))
            i = end
        }
        return out.ifEmpty { listOf("") }
    }

    fun assemble(chunks: List<String>): ByteArray {
        val dec = Base64.getDecoder()
        val bo = java.io.ByteArrayOutputStream()
        for (c in chunks) { val b = dec.decode(c); bo.write(b) }
        return bo.toByteArray()
    }
}
