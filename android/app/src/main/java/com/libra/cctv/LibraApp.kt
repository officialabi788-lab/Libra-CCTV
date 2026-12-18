package com.libra.cctv

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.libra.cctv.data.AppDatabase
import com.libra.cctv.sync.SupabaseClient

class LibraApp : Application() {
    val database: AppDatabase by lazy { AppDatabase.get(this) }
    val supabase: SupabaseClient by lazy { SupabaseClient(this) }

    override fun onCreate() {
        super.onCreate()
        instance = this
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        val nm = getSystemService(NotificationManager::class.java)
        val monitor = NotificationChannel(
            CHANNEL_MONITOR,
            getString(R.string.notification_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.notification_channel_desc)
            setShowBadge(false)
        }
        val alerts = NotificationChannel(
            CHANNEL_ALERTS,
            getString(R.string.alert_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = getString(R.string.alert_channel_desc)
            enableVibration(true)
        }
        nm.createNotificationChannel(monitor)
        nm.createNotificationChannel(alerts)
    }

    companion object {
        lateinit var instance: LibraApp
            private set
        const val CHANNEL_MONITOR = "libra_monitor"
        const val CHANNEL_ALERTS = "libra_alerts"
    }
}
