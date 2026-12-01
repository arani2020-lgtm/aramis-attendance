package com.aramis.attendance

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Bundle
import android.print.PrintManager
import org.json.JSONObject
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

        // --- کانال نوتیفیکیشن به‌روزرسانی ---
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel("update", "به‌روزرسانی", NotificationManager.IMPORTANCE_HIGH)
            ch.description = "اعلان نسخه‌های جدید برنامه حضور غیاب"
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
            val ch2 = NotificationChannel("reminders", "یادآورها", NotificationManager.IMPORTANCE_DEFAULT)
            ch2.description = "یادآور حقوق، اقساط، چک و بدهی‌ها"
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch2)
        }
        // اجازه نوتیف (اندروید ۱۳+)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 202)
        }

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
        lanSync = LanSync(this) { ev -> runOnUiThread { web.evaluateJavascript("window.__lanEvent && window.__lanEvent($ev)", null) } }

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

            /* دیالوگ‌های JS: پیاده‌سازی واقعی — پیش‌فرض WebView confirm() را false می‌دهد
               و همین باعث شده بود دکمهٔ بروزرسانی هیچ‌وقت دانلود را شروع نکند */
            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                runOnUiThread {
                    android.app.AlertDialog.Builder(this@MainActivity)
                        .setMessage(message ?: "")
                        .setPositiveButton("باشه") { _, _ -> result?.confirm() }
                        .setOnCancelListener { result?.cancel() }
                        .show()
                }
                return true
            }

            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                runOnUiThread {
                    android.app.AlertDialog.Builder(this@MainActivity)
                        .setMessage(message ?: "")
                        .setPositiveButton("تأیید") { _, _ -> result?.confirm() }
                        .setNegativeButton("انصراف") { _, _ -> result?.cancel() }
                        .setOnCancelListener { result?.cancel() }
                        .show()
                }
                return true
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

        // اگر از دکمه نوتیف آمده‌ایم، دانلود خودکار شروع شود
        handleUpdateIntent(intent)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        handleUpdateIntent(intent)
    }

    private fun handleUpdateIntent(intent: Intent?) {
        val url = intent?.getStringExtra("auto_update_url") ?: return
        val ver = intent.getStringExtra("auto_update_ver") ?: ""
        // کمی صبر تا WebView بالا بیاید، بعد دانلود خودکار
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
            startAutoUpdate(url, ver)
        }, 1200)
    }

    override fun onPause() {
        super.onPause()
        // بکاپ خودکار هنگام خروج از برنامه یا رفتن به پس‌زمینه
        try {
            web.evaluateJavascript(
                "(function(){ try{ autoBackup(); }catch(e){} return 'done'; })()", null)
        } catch (_: Exception) {}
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

    override fun onDestroy() {
        super.onDestroy()
        try { lanSync?.stop() } catch (_: Exception) {}
    }

    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }


    // ================= به‌روزرسانی: نوتیف + دانلود/نصب خودکار =================
    private var remindSeq = 100
    private fun showRemindNotify(title: String, body: String) {
        try {
            val openIntent = PendingIntent.getActivity(this, remindSeq,
                Intent(this, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val nb: Notification = Notification.Builder(this, "reminders")
                .setSmallIcon(R.drawable.ic_update_notify)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(openIntent)
                .build()
            getSystemService(NotificationManager::class.java).notify(remindSeq, nb)
        } catch (e: Exception) {
            Toast.makeText(this, "$title — $body", Toast.LENGTH_LONG).show()
        }
    }

    private fun showUpdateNotify(ver: String, url: String, title: String, body: String) {
        val nm = getSystemService(NotificationManager::class.java)
        // دکمه تأیید: مستقیم دانلود و نصب خودکار
        val okIntent = PendingIntent.getBroadcast(this, 0,
            Intent(this, UpdateActionReceiver::class.java).apply {
                action = "UPDATE_CONFIRM"; putExtra("url", url); putExtra("ver", ver)
                setPackage(packageName)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        // دکمه رد
        val noIntent = PendingIntent.getBroadcast(this, 1,
            Intent(this, UpdateActionReceiver::class.java).apply {
                action = "UPDATE_DISMISS"; setPackage(packageName)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        // لمس بدنه نوتیف = باز کردن اپ و شروع خودکار دانلود (دکمه‌ها روی اندروید ۱۰+ از پس‌زمینه محدودند)
        val openIntent = PendingIntent.getActivity(this, 2,
            Intent(this, MainActivity::class.java).apply {
                putExtra("auto_update_url", url); putExtra("auto_update_ver", ver)
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

        val style = Notification.BigTextStyle().bigText(body.ifBlank { "نسخهٔ $ver منتشر شده. با تأیید، دانلود و نصب خودکار انجام می‌شود." })
        val b = Notification.Builder(this, "update")
            .setSmallIcon(R.drawable.ic_update_notify)
            .setContentTitle(title.ifBlank { "به‌روزرسانی جدید — نسخهٔ $ver" })
            .setContentText("برای دانلود و نصب خودکار، تأیید کن")
            .setStyle(style)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .addAction(0, "✅ تأیید و نصب خودکار", okIntent)
            .addAction(0, "✖ بعداً", noIntent)
        nm.notify(1001, b.build())
    }

    fun dismissUpdateNotify() {
        getSystemService(NotificationManager::class.java).cancel(1001)
    }

    fun progressNotify(pct: Int) {
        val nm = getSystemService(NotificationManager::class.java)
        val b = Notification.Builder(this, "update")
            .setSmallIcon(R.drawable.ic_update_notify)
            .setContentTitle("در حال دانلود به‌روزرسانی")
            .setContentText("%$pct")
            .setProgress(100, pct, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
        nm.notify(1002, b.build())
    }

    fun doneProgressNotify() {
        getSystemService(NotificationManager::class.java).cancel(1002)
    }

    // دانلود با نوتیف پیشرفت + نصب خودکار
    fun startAutoUpdate(url: String, ver: String) {
        dismissUpdateNotify()
        Toast.makeText(this, "شروع دانلود نسخهٔ $ver — پس از دانلود، نصب خودکار ادامه پیدا می‌کند", Toast.LENGTH_LONG).show()
        Thread {
            try {
                val f = File(cacheDir, "update.apk")
                if (f.exists()) f.delete()
                val conn = URL(url).openConnection() as HttpURLConnection
                conn.connectTimeout = 20000; conn.readTimeout = 180000
                conn.instanceFollowRedirects = true
                val expected = conn.contentLengthLong
                var downloaded = 0L; var last = -1
                conn.inputStream.use { input ->
                    FileOutputStream(f).use { out ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf); if (n < 0) break
                            downloaded += n; out.write(buf, 0, n)
                            if (expected > 0) {
                                val pct = (downloaded * 100 / expected).toInt()
                                if (pct >= last + 5) { last = pct; progressNotify(pct) }
                            }
                        }
                    }
                }
                doneProgressNotify()
                if (expected > 0 && downloaded != expected || downloaded < 1_000_000) {
                    runOnUiThread { Toast.makeText(this, "دانلود ناقص بود — دوباره تلاش کن", Toast.LENGTH_LONG).show() }
                    f.delete(); return@Thread
                }
                runOnUiThread { installApkFile(f) }
            } catch (e: Exception) {
                doneProgressNotify()
                runOnUiThread { Toast.makeText(this, "خطا در دانلود: ${e.message}", Toast.LENGTH_LONG).show() }
            }
        }.start()
    }

    private fun installApkFile(f: File) {
        try {
            // روی اندروید ۸+ اجازهٔ «نصب از منابع ناشناس» لازم است
            if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
                Toast.makeText(this@MainActivity, "اول اجازهٔ «نصب از منابع ناشناس» را بده تا نصب ادامه پیدا کند", Toast.LENGTH_LONG).show()
                try {
                    val si = Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:$packageName"))
                    si.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(si)
                } catch (_: Exception) {}
            }
            val uri: Uri = FileProvider.getUriForFile(this@MainActivity, "com.aramis.attendance.fileprovider", f)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
        } catch (e: Exception) {
            Toast.makeText(this@MainActivity, "خطا در اجرای نصب: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    private var lanSync: LanSync? = null

    inner class Bridge {
        @JavascriptInterface
        fun notifyUpdate(ver: String, url: String, title: String, body: String) {
            runOnUiThread { showUpdateNotify(ver, url, title, body) }
        }

        @JavascriptInterface
        fun notifyGeneric(title: String, body: String) {
            runOnUiThread { showRemindNotify(title, body) }
        }

        @JavascriptInterface
        fun startUpdate(url: String, ver: String) {
            runOnUiThread { startAutoUpdate(url, ver) }
        }

        @JavascriptInterface
        fun lanStart(name: String) { lanSync?.start(name) }

        @JavascriptInterface
        fun lanStop() { lanSync?.stop() }

        @JavascriptInterface
        fun lanSetName(name: String) { lanSync?.setName(name) }

        @JavascriptInterface
        fun lanPeers(): String { return lanSync?.peersJson() ?: "[]" }

        @JavascriptInterface
        fun lanMyIp(): String { return lanSync?.myIp() ?: "" }

        @JavascriptInterface
        fun lanPost(ip: String, path: String, body: String): String {
            return lanSync?.post(ip, path, body) ?: JSONObject().put("ok", false).toString()
        }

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
        fun saveFileSilent(name: String, mime: String, base64: String): String {
            return try {
                val bytes = Base64.decode(base64, Base64.NO_WRAP)
                // اول در پوشه خصوصی اپ (همیشه ممکن) و بعد در Downloads
                val priv = File(filesDir, "backups")
                if (!priv.exists()) priv.mkdirs()
                FileOutputStream(File(priv, name)).use { it.write(bytes) }
                if (Build.VERSION.SDK_INT >= 29) {
                    try {
                        val values = android.content.ContentValues().apply {
                            put(MediaStore.Downloads.DISPLAY_NAME, name)
                            put(MediaStore.Downloads.MIME_TYPE, mime)
                        }
                        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        uri?.let { contentResolver.openOutputStream(it)?.use { o -> o.write(bytes) } }
                    } catch (_: Exception) {}
                } else {
                    val dir = getExternalFilesDir("Download") ?: filesDir
                    FileOutputStream(File(dir, name)).use { it.write(bytes) }
                }
                "ok"
            } catch (e: Exception) { "err:" + e.message }
        }

        @JavascriptInterface
        fun listBackups(): String = try {
            val d = File(filesDir, "backups")
            if (d.exists()) d.listFiles()?.joinToString("|") { it.name } ?: "" else ""
        } catch (e: Exception) { "" }

        @JavascriptInterface
        fun downloadAndInstall(url: String, label: String) {
            Toast.makeText(this@MainActivity, "دانلود به‌روزرسانی $label...", Toast.LENGTH_SHORT).show()
            Thread {
                try {
                    val f = File(cacheDir, "aramis-update.apk")
                    if (f.exists()) f.delete()   // فایل ناقص قبلی پاک شود
                    val conn = URL(url).openConnection() as HttpURLConnection
                    conn.connectTimeout = 20000
                    conn.readTimeout = 120000
                    conn.instanceFollowRedirects = true
                    val expected = conn.contentLengthLong
                    var downloaded = 0L
                    var lastPct = -1
                    conn.inputStream.use { input ->
                        FileOutputStream(f).use { out ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                val n = input.read(buf)
                                if (n < 0) break
                                downloaded += n
                                out.write(buf, 0, n)
                                if (expected > 0) {
                                    val pct = (downloaded * 100 / expected).toInt()
                                    if (pct >= lastPct + 25) {
                                        lastPct = pct
                                        runOnUiThread { Toast.makeText(this@MainActivity, "دانلود %$pct...", Toast.LENGTH_SHORT).show() }
                                    }
                                }
                            }
                        }
                    }
                    // بررسی سالم بودن دانلود
                    if (expected > 0 && downloaded != expected) {
                        runOnUiThread { Toast.makeText(this@MainActivity, "دانلود ناقص بود ($downloaded از $expected) — دوباره تلاش کن", Toast.LENGTH_LONG).show() }
                        f.delete()
                        return@Thread
                    }
                    if (downloaded < 1_000_000) {
                        runOnUiThread { Toast.makeText(this@MainActivity, "فایل دانلودشده معتبر نیست — دوباره تلاش کن", Toast.LENGTH_LONG).show() }
                        f.delete()
                        return@Thread
                    }
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "نصب نسخهٔ $label...", Toast.LENGTH_SHORT).show()
                        installApkFile(f)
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
