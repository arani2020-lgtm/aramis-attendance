package com.aramis.attendance

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.aramis.net.discovery.DeviceScanner
import com.aramis.net.zk.Zk
import com.aramis.net.zk.ZkClient
import com.aramis.sec.chat.ChatManager
import com.aramis.sec.chat.MiniJson
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private lateinit var chat: ChatManager
    private var btReceiver: BroadcastReceiver? = null
    private val btFound = LinkedHashSet<String>()

    private fun js(script: String) { runOnUiThread { web.evaluateJavascript(script, null) } }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        web.addJavascriptInterface(Bridge(), "Aramis")

        chat = ChatManager { evt -> js("window.__chatEvent && window.__chatEvent(${jsonStr(evt)})") }
        btReceiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context?, intent: Intent?) {
                if (intent?.action == BluetoothDevice.ACTION_FOUND) {
                    val d: BluetoothDevice? = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                    if (d != null && d.name != null) {
                        val line = "${d.name}|${d.address}"
                        if (btFound.add(line)) {
                            js("window.__btEvent && window.__btEvent(${jsonStr(line)})")
                        }
                    }
                }
            }
        }
        ContextCompat.registerReceiver(this, btReceiver!!, IntentFilter(BluetoothDevice.ACTION_FOUND),
            ContextCompat.RECEIVER_NOT_EXPORTED)

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                        "application/vnd.ms-excel",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "application/json",
                        "application/octet-stream",
                        "text/plain"
                    ))
                }
                startActivityForResult(Intent.createChooser(intent, "انتخاب فایل"), 101)
                return true
            }

            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                return super.onJsConfirm(view, url, message, result)
            }
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                return if (url.startsWith("http://") || url.startsWith("https://")) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    true
                } else false
            }
        }

        web.loadUrl("file:///android_asset/www/index.html")
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 101) {
            val cb = fileCallback
            fileCallback = null
            val uri = if (resultCode == RESULT_OK) data?.data else null
            if (cb == null) return
            if (uri == null) { cb.onReceiveValue(null); return }
            try {
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: ByteArray(0)
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                val name = queryName(uri) ?: "file"
                val js = "window.__onFilePicked(${jsonStr(name)}, ${jsonStr(b64)})"
                runOnUiThread { web.evaluateJavascript(js, null) }
                cb.onReceiveValue(arrayOf(uri))
            } catch (e: Exception) {
                cb.onReceiveValue(null)
                Toast.makeText(this, "خطا در خواندن فایل: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun queryName(uri: Uri): String? {
        contentResolver.query(uri, null, null, null, null)?.use { c ->
            val idx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && c.moveToFirst()) return c.getString(idx)
        }
        return uri.lastPathSegment
    }

    private fun jsonStr(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (c < ' ') sb.append("\\u%04x".format(c.code)) else sb.append(c)
            }
        }
        return sb.append("\"").toString()
    }

    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    inner class Bridge {
        @JavascriptInterface
        fun getVersion(): String {
            val pi = packageManager.getPackageInfo(packageName, 0)
            val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
            return "${pi.versionName}|$code"
        }

        @JavascriptInterface
        fun httpGet(url: String): String {
            return try {
                val conn = URL(url).openConnection() as HttpURLConnection
                conn.connectTimeout = 15000
                conn.readTimeout = 20000
                conn.setRequestProperty("Accept", "application/vnd.github+json")
                conn.inputStream.bufferedReader().use { it.readText() }
            } catch (e: Exception) {
                "{\"error\":\"${e.message?.replace("\"", "'")}\"}"
            }
        }

        @JavascriptInterface
        fun saveFile(name: String, mime: String, base64: String): String {
            val bytes = Base64.decode(base64, Base64.NO_WRAP)
            return try {
                if (Build.VERSION.SDK_INT >= 29) {
                    val values = android.content.ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, name)
                        put(MediaStore.Downloads.MIME_TYPE, mime)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return "خطا در ساخت فایل"
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    "ذخیره شد در Downloads/$name"
                } else {
                    val dir = getExternalFilesDir("Download") ?: filesDir
                    val f = File(dir, name)
                    FileOutputStream(f).use { it.write(bytes) }
                    "ذخیره شد: ${f.absolutePath}"
                }
            } catch (e: Exception) {
                "خطا: ${e.message}"
            }
        }

        @JavascriptInterface
        fun downloadAndInstall(url: String, label: String) {
            Toast.makeText(this@MainActivity, "دانلود به‌روزرسانی $label...", Toast.LENGTH_SHORT).show()
            Thread {
                try {
                    val f = File(cacheDir, "aramis-update.apk")
                    val conn = URL(url).openConnection() as HttpURLConnection
                    conn.connectTimeout = 20000
                    conn.readTimeout = 60000
                    conn.inputStream.use { input -> FileOutputStream(f).use { input.copyTo(it) } }
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "نصب نسخهٔ $label", Toast.LENGTH_SHORT).show()
                        val uri: Uri = FileProvider.getUriForFile(
                            this@MainActivity, "com.aramis.attendance.fileprovider", f)
                        val intent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(uri, "application/vnd.android.package-archive")
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
                        }
                        startActivity(intent)
                    }
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "خطا در دانلود: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
        }

        @JavascriptInterface
        fun toast(msg: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show() }
        }

        @JavascriptInterface
        fun printPage() {
            runOnUiThread {
                val pm = getSystemService(android.content.Context.PRINT_SERVICE) as PrintManager
                pm.print("aramis-report", web.createPrintDocumentAdapter("aramis-report"), null)
            }
        }

        /* ---------- v1.2: PDF از WebView + ارسال/ذخیره ---------- */

        @JavascriptInterface
        fun makePdf(fileName: String): String {
            val latch = java.util.concurrent.CountDownLatch(1)
            var result = "ERR:unknown"
            runOnUiThread {
                web.postDelayed({
                    try {
                        val doc = android.graphics.pdf.PdfDocument()
                        val w = web.width.coerceAtLeast(1)
                        val scale = 595.0 / w
                        val contentH = web.contentHeight.toDouble().coerceAtLeast(1.0)
                        val pageContentH = 780.0 / scale
                        val pages = kotlin.math.ceil(contentH / pageContentH).toInt().coerceAtLeast(1)
                        for (i in 0 until pages) {
                            val page = doc.startPage(android.graphics.pdf.PdfDocument.PageInfo.Builder(595, 842, i + 1).create())
                            val c = page.canvas
                            c.scale(scale.toFloat(), scale.toFloat())
                            c.translate(0f, (-i * pageContentH).toFloat())
                            web.draw(c)
                            doc.finishPage(page)
                        }
                        val safe = fileName.replace(Regex("[^A-Za-z0-9._\\-\\u0600-\\u06FF]"), "_")
                        val f = File(cacheDir, safe)
                        FileOutputStream(f).use { doc.writeTo(it) }
                        doc.close()
                        result = f.absolutePath
                    } catch (e: Exception) {
                        result = "ERR:${e.message}"
                    } finally {
                        latch.countDown()
                    }
                }, 150L)
            }
            latch.await(10, java.util.concurrent.TimeUnit.SECONDS)
            return result
        }

        @JavascriptInterface
        fun shareFile(path: String, mime: String) {
            try {
                val f = File(path)
                if (!f.exists()) { toast("فایل PDF پیدا نشد"); return }
                val uri = FileProvider.getUriForFile(this@MainActivity, "com.aramis.attendance.fileprovider", f)
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = mime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, f.name)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                runOnUiThread { startActivity(Intent.createChooser(intent, "ارسال گزارش")) }
            } catch (e: Exception) {
                runOnUiThread { Toast.makeText(this@MainActivity, "خطا در ارسال: ${e.message}", Toast.LENGTH_LONG).show() }
            }
        }

        @JavascriptInterface
        fun exportToDownloads(path: String, fileName: String): String {
            return try {
                val bytes = File(path).readBytes()
                if (Build.VERSION.SDK_INT >= 29) {
                    val values = android.content.ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                        put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return "خطا در ساخت فایل"
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    "ذخیره شد در Downloads/$fileName"
                } else {
                    val dir = getExternalFilesDir("Download") ?: filesDir
                    val f = File(dir, fileName)
                    FileOutputStream(f).use { it.write(bytes) }
                    "ذخیره شد: ${f.absolutePath}"
                }
            } catch (e: Exception) {
                "خطا: ${e.message}"
            }
        }

        /* ---------- device discovery & attendance fetch ---------- */

        @JavascriptInterface
        fun scanDevices() {
            Thread {
                js("window.__scanEvent && window.__scanEvent(${jsonStr(MiniJson.encode(mapOf("phase" to "udp", "status" to "start")))})")
                val udp = DeviceScanner.udpSweep()
                udp.forEach { f ->
                    js("window.__scanEvent && window.__scanEvent(${jsonStr(MiniJson.encode(mapOf(
                        "phase" to "found", "via" to f.via, "ip" to f.device.ip, "port" to f.device.port.toString(),
                        "sn" to f.device.sn, "name" to f.device.name, "mac" to f.device.mac)))})")
                }
                js("window.__scanEvent && window.__scanEvent(${jsonStr(MiniJson.encode(mapOf("phase" to "tcp", "status" to "start")))})")
                val tcp = DeviceScanner.tcpSweep { done ->
                    js("window.__scanEvent && window.__scanEvent(${jsonStr(MiniJson.encode(mapOf(
                        "phase" to "progress", "done" to done.toString())))})")
                }
                val all = LinkedHashMap<String, DeviceScanner.Found>()
                udp.forEach { all[it.device.ip] = it }
                tcp.forEach { all.putIfAbsent(it.device.ip, it) }
                all.values.forEach { f ->
                    js("window.__scanEvent && window.__scanEvent(${jsonStr(MiniJson.encode(mapOf(
                        "phase" to "found", "via" to f.via, "ip" to f.device.ip, "port" to f.device.port.toString(),
                        "sn" to f.device.sn, "name" to f.device.name, "mac" to f.device.mac)))})")
                }
                js("window.__scanEvent && window.__scanEvent(${jsonStr(MiniJson.encode(mapOf(
                    "phase" to "done", "count" to all.size.toString())))})")
            }.start()
        }

        @JavascriptInterface
        fun fetchAttLog(ip: String, port: Int) {
            Thread {
                try {
                    val (logs, opts) = ZkClient.fetchOnce(ip, port)
                    val sb = StringBuilder("{\"ok\":true,\"sn\":\"")
                    sb.append((opts["~SerialNumber"] ?: "").replace("\"", ""))
                    sb.append("\",\"device\":\"").append((opts["~DeviceName"] ?: "").replace("\"", ""))
                    sb.append("\",\"logs\":[")
                    logs.forEachIndexed { i, l ->
                        if (i > 0) sb.append(',')
                        val t = Zk.epochTime(l.seconds)
                        sb.append("{\"u\":\"").append(l.userId.replace("\"", ""))
                        sb.append("\",\"d\":\"%04d-%02d-%02d %02d:%02d:%02d\"}".format(t[0], t[1], t[2], t[3], t[4], t[5]))
                    }
                    sb.append("]}")
                    js("window.__attLogEvent && window.__attLogEvent(${jsonStr(sb.toString())})")
                } catch (e: Exception) {
                    js("window.__attLogEvent && window.__attLogEvent(${jsonStr(MiniJson.encode(mapOf("ok" to "false", "error" to (e.message ?: "خطا"))))})")
                }
            }.start()
        }

        @JavascriptInterface
        fun btScan(): Boolean {
            val ad = BluetoothAdapter.getDefaultAdapter() ?: return false
            return try { ad.startDiscovery() } catch (_: SecurityException) { false }
        }

        /* ---------- ephemeral chat ---------- */

        @JavascriptInterface
        fun chatStart(name: String): String {
            return try { chat.startHost(name) } catch (e: Exception) { "ERR:${e.message}" }
        }

        @JavascriptInterface
        fun chatNewCode(): String {
            return try { chat.newCode() } catch (e: Exception) { "ERR:${e.message}" }
        }

        @JavascriptInterface
        fun chatJoin(code: String, ip: String, name: String): Boolean {
            // async: connection state arrives via __chatEvent("state:…")
            Thread { chat.join(code, ip, 45455, name) }.start()
            return true
        }

        @JavascriptInterface
        fun chatSendText(txt: String) { try { chat.sendText(txt) } catch (_: Exception) {} }

        @JavascriptInterface
        fun chatSendFile(name: String, mime: String, b64: String) {
            try {
                Thread { chat.sendFile(name, mime, Base64.decode(b64, Base64.NO_WRAP)) }.start()
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun chatDelete(id: String) { try { chat.deleteBothSides(id) } catch (_: Exception) {} }

        @JavascriptInterface
        fun chatPin(id: String, on: Boolean) { try { chat.pin(id, on) } catch (_: Exception) {} }

        @JavascriptInterface
        fun chatClose() { try { chat.close() } catch (_: Exception) {} }

        @JavascriptInterface
        fun chatInfo(): String = MiniJson.encode(chat.info())
    }
}
