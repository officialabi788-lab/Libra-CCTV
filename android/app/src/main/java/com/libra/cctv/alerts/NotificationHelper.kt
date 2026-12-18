package com.libra.cctv.alerts

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.libra.cctv.LibraApp
import com.libra.cctv.R
import com.libra.cctv.ui.MainActivity

object NotificationHelper {
    fun showAlert(context: Context, message: String, severity: String, subtitle: String) {
        val nm = context.getSystemService(NotificationManager::class.java)
        val pi = PendingIntent.getActivity(
            context, severity.hashCode(), Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val color = when (severity) {
            "critical" -> R.color.danger
            "warning" -> R.color.warn
            else -> R.color.accent
        }
        val n = NotificationCompat.Builder(context, LibraApp.CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_shield)
            .setContentTitle("LIBRA ALERT: ${severity.uppercase()}")
            .setContentText(message)
            .setSubText(subtitle)
            .setColor(androidx.core.content.ContextCompat.getColor(context, color))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        nm.notify(System.currentTimeMillis().toInt(), n)
    }
}
