package com.libra.cctv.service

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.libra.cctv.LibraApp
import com.libra.cctv.R
import com.libra.cctv.ui.MainActivity

/**
 * Foreground service that keeps monitoring active when the app is backgrounded.
 * Actual camera processing is bound to lifecycle in MainActivity; this service
 * ensures the process stays alive and provides the required persistent notification.
 */
class SurveillanceService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
        }
        startForeground(NOTIF_ID, buildNotification("Monitoring active"))
        acquireWakeLock()
        return START_STICKY
    }

    private fun buildNotification(text: String): Notification {
        val pi = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopPi = PendingIntent.getService(
            this, 1, Intent(this, SurveillanceService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, LibraApp.CHANNEL_MONITOR)
            .setContentTitle("LIBRA CCTV")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_shield)
            .setContentIntent(pi)
            .addAction(0, "Stop", stopPi)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LibraCCTV:monitor").apply {
            setReferenceCounted(false)
            acquire(4 * 60 * 60 * 1000L) // 4h safety cap
        }
    }

    override fun onDestroy() {
        try { wakeLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.libra.cctv.action.START_MONITOR"
        const val ACTION_STOP = "com.libra.cctv.action.STOP_MONITOR"
        const val NOTIF_ID = 1001

        fun start(context: Context) {
            val i = Intent(context, SurveillanceService::class.java).apply { action = ACTION_START }
            context.startForegroundService(i)
        }
        fun stop(context: Context) {
            val i = Intent(context, SurveillanceService::class.java).apply { action = ACTION_STOP }
            context.startService(i)
        }
    }
}
