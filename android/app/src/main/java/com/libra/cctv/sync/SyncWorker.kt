package com.libra.cctv.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.libra.cctv.LibraApp

class SyncWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as LibraApp
        val client = app.supabase
        if (!client.isConfigured()) return Result.success()
        val dao = app.database.eventDao()
        val unsynced = dao.getUnsynced(20)
        if (unsynced.isEmpty()) return Result.success()
        var anyFail = false
        for (event in unsynced) {
            val res = client.uploadEvent(event)
            res.onSuccess { uploaded ->
                dao.markSynced(event.id, uploaded.snapshotUrl, uploaded.clipUrl)
            }.onFailure {
                anyFail = true
            }
        }
        return if (anyFail) Result.retry() else Result.success()
    }

    companion object {
        const val NAME = "libra_event_sync"
    }
}
