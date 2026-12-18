package com.libra.cctv.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.libra.cctv.util.SessionManager

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            val session = SessionManager(context)
            // Only resume if user was logged in (authorized)
            if (session.isLoggedIn()) {
                val svc = Intent(context, SurveillanceService::class.java).apply {
                    action = SurveillanceService.ACTION_START
                }
                try {
                    context.startForegroundService(svc)
                } catch (_: Exception) {
                    // Background start restrictions may apply; user can open app.
                }
            }
        }
    }
}
