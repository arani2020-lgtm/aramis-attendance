package com.aramis.attendance

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** گیرنده‌ی دکمه‌های نوتیف به‌روزرسانی: تأیید → دانلود و نصب خودکار */
class UpdateActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            "UPDATE_CONFIRM" -> {
                val url = intent.getStringExtra("url") ?: return
                val ver = intent.getStringExtra("ver") ?: ""
                // MainActivity شروع شود و بعد از آماده شدن، دانلود/نصب
                val launch = Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    putExtra("auto_update_url", url)
                    putExtra("auto_update_ver", ver)
                }
                context.startActivity(launch)
            }
            "UPDATE_DISMISS" -> {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
                nm.cancel(1001)
            }
        }
    }
}
