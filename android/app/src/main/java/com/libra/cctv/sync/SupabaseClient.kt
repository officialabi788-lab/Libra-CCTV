package com.libra.cctv.sync

import android.content.Context
import android.util.Log
import com.libra.cctv.BuildConfig
import com.libra.cctv.data.EventEntity
import com.libra.cctv.util.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Lightweight Supabase client using REST/Storage APIs.
 * Uses anon key + user JWT (never service role key).
 */
class SupabaseClient(context: Context) {
    private val session = SessionManager(context)
    private val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anonKey = BuildConfig.SUPABASE_ANON_KEY
    private val jsonMedia = "application/json".toMediaType()

    private val http = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    fun isConfigured(): Boolean =
        baseUrl.isNotBlank() && !baseUrl.contains("YOUR_PROJECT_REF") &&
        anonKey.isNotBlank() && !anonKey.contains("YOUR_SUPABASE_ANON_KEY")

    suspend fun signIn(email: String, password: String): Result<AuthResult> = withContext(Dispatchers.IO) {
        runCatching {
            val body = JSONObject().put("email", email).put("password", password).toString()
            val req = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=password")
                .post(body.toRequestBody(jsonMedia))
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) error(parseError(text))
                val json = JSONObject(text)
                val access = json.getString("access_token")
                val refresh = json.optString("refresh_token", null)
                val user = json.getJSONObject("user")
                val userId = user.getString("id")
                val userEmail = user.optString("email", email)
                session.accessToken = access
                session.refreshToken = refresh
                session.userId = userId
                session.userEmail = userEmail
                // fetch role
                session.userRole = fetchRole(userId, access) ?: "viewer"
                AuthResult(userId, userEmail, session.userRole, access)
            }
        }
    }

    private fun fetchRole(userId: String, token: String): String? {
        return try {
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/profiles?id=eq.$userId&select=role")
                .get()
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return null
                val arr = org.json.JSONArray(resp.body?.string().orEmpty())
                if (arr.length() > 0) arr.getJSONObject(0).optString("role", "viewer") else null
            }
        } catch (e: Exception) { Log.w(TAG, "role fetch failed: ${e.message}"); null }
    }

    suspend fun getProfileRole(): String? = withContext(Dispatchers.IO) {
        val token = session.accessToken ?: return@withContext null
        val uid = session.userId ?: return@withContext null
        fetchRole(uid, token)
    }

    fun signOut() { session.clear() }

    suspend fun uploadEvent(event: EventEntity): Result<UploadedEvent> = withContext(Dispatchers.IO) {
        runCatching {
            val token = session.accessToken ?: error("Not authenticated")
            var snapshotUrl: String? = null
            var clipUrl: String? = null

            if (!event.snapshotPath.isNullOrBlank()) {
                val f = File(event.snapshotPath)
                if (f.exists()) snapshotUrl = uploadFile("event-snapshots", "${event.cameraId}/${f.name}", f, "image/jpeg", token)
            }
            if (!event.clipPath.isNullOrBlank()) {
                val f = File(event.clipPath)
                if (f.exists()) clipUrl = uploadFile("event-clips", "${event.cameraId}/${f.name}", f, "video/mp4", token)
            }

            val payload = JSONObject().apply {
                put("id", event.id)
                put("camera_device_id", event.cameraId)
                put("camera_name", event.cameraName)
                put("event_type", event.eventType)
                if (event.confidence != null) put("confidence", event.confidence.toDouble()) else put("confidence", JSONObject.NULL)
                put("object_count", event.objectCount)
                put("motion_detected", event.motionDetected)
                put("snapshot_url", snapshotUrl ?: JSONObject.NULL)
                put("clip_url", clipUrl ?: JSONObject.NULL)
                put("metadata", JSONObject(event.metadataJson))
                put("created_at", java.time.Instant.ofEpochMilli(event.createdAt).toString())
                put("user_id", session.userId)
            }

            val req = Request.Builder()
                .url("$baseUrl/rest/v1/events")
                .post(payload.toString().toRequestBody(jsonMedia))
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "resolution=merge-duplicates,return=minimal")
                .build()
            http.newCall(req).execute().use { resp ->
                val text = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) error("Event insert failed: ${resp.code} $text")
            }
            UploadedEvent(snapshotUrl, clipUrl)
        }
    }

    private fun uploadFile(bucket: String, path: String, file: File, contentType: String, token: String): String? {
        val media = contentType.toMediaType()
        val req = Request.Builder()
            .url("$baseUrl/storage/v1/object/$bucket/$path")
            .post(file.asRequestBody(media))
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $token")
            .addHeader("Content-Type", contentType)
            .addHeader("x-upsert", "true")
            .build()
        http.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                Log.w(TAG, "upload failed ${resp.code}: $body")
                return null
            }
        }
        // return signed-style public path reference (bucket/path). Dashboard can resolve via storage.
        return "$baseUrl/storage/v1/object/public/$bucket/$path"
    }

    suspend fun upsertCameraHeartbeat(cameraName: String, status: String, configJson: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val token = session.accessToken ?: error("Not authenticated")
            val uid = session.userId ?: error("No user")
            val deviceId = session.cameraDeviceId
            val payload = JSONObject().apply {
                put("device_id", deviceId)
                put("name", cameraName)
                put("status", status)
                put("owner_id", uid)
                put("last_seen_at", java.time.Instant.now().toString())
                put("config", JSONObject(configJson))
            }
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/cameras?on_conflict=device_id")
                .post(payload.toString().toRequestBody(jsonMedia))
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "resolution=merge-duplicates,return=minimal")
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    val t = resp.body?.string().orEmpty()
                    Log.w(TAG, "camera heartbeat failed ${resp.code}: $t")
                }
            }
        }
    }

    suspend fun insertAlert(eventId: String?, cameraDeviceId: String, channel: String, status: String, message: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val token = session.accessToken ?: return@runCatching
            val payload = JSONObject().apply {
                put("event_id", eventId ?: JSONObject.NULL)
                put("camera_device_id", cameraDeviceId)
                put("channel", channel)
                put("status", status)
                put("message", message)
            }
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/alerts")
                .post(payload.toString().toRequestBody(jsonMedia))
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "return=minimal")
                .build()
            http.newCall(req).execute().use { /* ignore non-critical */ }
        }
    }

    suspend fun insertAudit(action: String, resource: String, details: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val token = session.accessToken ?: return@runCatching
            val payload = JSONObject().apply {
                put("user_id", session.userId)
                put("action", action)
                put("resource", resource)
                put("details", JSONObject(details))
            }
            val req = Request.Builder()
                .url("$baseUrl/rest/v1/audit_logs")
                .post(payload.toString().toRequestBody(jsonMedia))
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "return=minimal")
                .build()
            http.newCall(req).execute().use { }
        }
    }

    private fun parseError(text: String): String = try {
        val j = JSONObject(text)
        j.optString("error_description", j.optString("msg", j.optString("message", text)))
    } catch (_: Exception) { text.ifBlank { "Unknown error" } }

    data class AuthResult(val userId: String, val email: String, val role: String, val accessToken: String)
    data class UploadedEvent(val snapshotUrl: String?, val clipUrl: String?)

    companion object { private const val TAG = "SupabaseClient" }
}
