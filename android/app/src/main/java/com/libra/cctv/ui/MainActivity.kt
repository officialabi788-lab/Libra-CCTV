package com.libra.cctv.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager as AndroidCameraManager
import android.media.AudioManager
import android.media.MediaActionSound
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.StatFs
import android.provider.Settings
import android.util.Log
import android.util.Size
import android.view.View
import android.view.WindowManager
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.*
import androidx.camera.view.PreviewView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import com.libra.cctv.LibraApp
import com.libra.cctv.R
import com.libra.cctv.ai.*
import com.libra.cctv.data.CameraConfigEntity
import com.libra.cctv.data.EventEntity
import com.libra.cctv.databinding.ActivityMainBinding
import com.libra.cctv.service.SurveillanceService
import com.libra.cctv.sync.SyncWorker
import com.libra.cctv.util.SessionManager
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.*
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var cameraExecutor: ExecutorService
    private lateinit var session: SessionManager
    private lateinit var app: LibraApp

    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var preview: Preview? = null
    private var imageAnalysis: ImageAnalysis? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var activeRecording: Recording? = null

    private var lensFacing = CameraSelector.LENS_FACING_BACK
    private var flashAvailable = false
    private var flashEnabled = false
    private var isFullscreen = false
    private var config = CameraConfigEntity()

    private val motionDetector = MotionDetector()
    private val ruleEngine = SurveillanceRuleEngine()
    private var objectAnalyzer: ObjectDetectorAnalyzer? = null
    private var lastDetection: DetectionResult? = null
    private var lastMotion: MotionDetector.MotionResult = MotionDetector.MotionResult(false, 0f, 0)
    private var lastAnalysisTs = 0L

    private val fmtTime = SimpleDateFormat("HH:mm:ss", Locale.getDefault())
    private val fmtName = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault())

    private val permissionLauncher = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val cameraOk = results[Manifest.permission.CAMERA] == true
        if (cameraOk) startCamera() else toast("Camera permission is required for surveillance")
    }

    @SuppressLint("UnspecifiedImmutableFlag")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        app = application as LibraApp
        session = SessionManager(this)
        cameraExecutor = Executors.newSingleThreadExecutor()

        keepScreenOn(true)
        loadConfig()
        updateClockLoop()
        observeEvents()

        if (!session.isLoggedIn()) {
            startActivity(Intent(this, LoginActivity::class.java)); finish(); return
        }

        binding.tvCameraName.text = config.name.uppercase()

        if (hasCameraPermission()) startCamera() else requestPermissions()

        setupControls()

        // Start foreground monitoring service (authorized session only)
        try { SurveillanceService.start(this) } catch (_: Exception) {}
        enqueueSync()
    }

    private fun hasCameraPermission() = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    private fun requestPermissions() {
        val perms = mutableListOf(Manifest.permission.CAMERA)
        if (Build.VERSION.SDK_INT >= 33) perms.add(Manifest.permission.POST_NOTIFICATIONS)
        permissionLauncher.launch(perms.toTypedArray())
    }

    private fun loadConfig() {
        lifecycleScope.launch {
            app.database.cameraConfigDao().get()?.let { config = it }
            binding.overlayView.setIntrusionZone(config.intrusionX, config.intrusionY, config.intrusionW, config.intrusionH, config.intrusionZoneEnabled)
        }
    }

    private fun setupControls() {
        binding.btnSwitchCamera.setOnClickListener {
            lensFacing = if (lensFacing == CameraSelector.LENS_FACING_BACK) CameraSelector.LENS_FACING_FRONT else CameraSelector.LENS_FACING_BACK
            startCamera()
        }
        binding.btnFlash.setOnClickListener { toggleFlash() }
        binding.btnSnapshot.setOnClickListener { captureSnapshot() }
        binding.btnRecord.setOnClickListener { toggleRecording() }
        binding.btnEvents.setOnClickListener { startActivity(Intent(this, EventsActivity::class.java)) }
        binding.btnSettings.setOnClickListener { startActivity(Intent(this, SettingsActivity::class.java)) }
        binding.btnFullscreen.setOnClickListener { toggleFullscreen() }

        // Pinch zoom + tap-to-focus
        val scaleDetector = android.view.ScaleGestureDetector(this,
            object : android.view.ScaleGestureDetector.SimpleOnScaleGestureListener() {
                override fun onScale(detector: android.view.ScaleGestureDetector): Boolean {
                    val cam = camera ?: return true
                    val current = cam.cameraInfo.zoomState.value?.zoomRatio ?: 1f
                    val next = (current * detector.scaleFactor).coerceIn(1f, maxZoom())
                    cam.cameraControl.setZoomRatio(next)
                    return true
                }
            })
        binding.previewView.setOnTouchListener { v, event ->
            scaleDetector.onTouchEvent(event)
            if (event.actionMasked == android.view.MotionEvent.ACTION_UP && !scaleDetector.isInProgress) {
                focusAt(v, event.x, event.y)
            }
            true
        }
    }

    private fun maxZoom(): Float = try {
        camera?.cameraInfo?.zoomState?.value?.maxZoomRatio ?: 1f
    } catch (_: Exception) { 1f }

    private fun focusAt(view: View, x: Float, y: Float) {
        val cam = camera ?: return
        try {
            val point = binding.previewView.getMeteringPointFactory().createPoint(x, y)
            val action = FocusMeteringAction.Builder(
                point,
                FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE
            ).build()
            cam.cameraControl.startFocusAndMetering(action)
        } catch (_: Exception) {}
    }

    private fun toggleFlash() {
        if (!flashAvailable) { toast("Flash not available on this camera"); return }
        flashEnabled = !flashEnabled
        camera?.cameraControl?.enableTorch(flashEnabled)
        binding.btnFlash.text = if (flashEnabled) "FLASH ON" else "FLASH"
        binding.btnFlash.setBackgroundColor(ContextCompat.getColor(this, if (flashEnabled) R.color.accent else R.color.navy))
    }

    private fun toggleFullscreen() {
        isFullscreen = !isFullscreen
        if (isFullscreen) {
            window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
            supportActionBar?.hide()
            binding.btnFullscreen.text = "EXIT FULL"
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
            binding.btnFullscreen.text = "FULL"
        }
    }

    @SuppressLint("MissingPermission")
    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            try {
                cameraProvider = future.get()
                val selector = CameraSelector.Builder().requireLensFacing(lensFacing).build()

                preview = Preview.Builder().build().also { p ->
                    p.setSurfaceProvider(binding.previewView.surfaceProvider)
                }

                imageAnalysis = ImageAnalysis.Builder()
                    .setTargetResolution(Size(1280, 720))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
                    .build()

                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(Quality.HD))
                    .build()
                videoCapture = VideoCapture.withOutput(recorder)

                objectAnalyzer = ObjectDetectorAnalyzer { result -> handleDetection(result) }
                imageAnalysis?.setAnalyzer(cameraExecutor) { proxy ->
                    val now = System.currentTimeMillis()
                    if (now - lastAnalysisTs > 150) {
                        lastAnalysisTs = now
                        if (config.motionEnabled) lastMotion = motionDetector.analyze(proxy, config.sensitivity)
                    }
                    if (config.objectDetectionEnabled) objectAnalyzer?.analyze(proxy)
                    else proxy.close()

                    evaluateRules(now)
                }

                cameraProvider?.unbindAll()
                camera = cameraProvider?.bindToLifecycle(this, selector, preview, imageAnalysis, videoCapture)

                val camMgr = getSystemService(Context.CAMERA_SERVICE) as AndroidCameraManager
                val camId = when (lensFacing) {
                    CameraSelector.LENS_FACING_BACK -> "0"
                    else -> "1"
                }
                flashAvailable = try {
                    camMgr.getCameraCharacteristics(camId).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                } catch (_: Exception) { false }

                toast("Camera ready: ${if (lensFacing == CameraSelector.LENS_FACING_BACK) "rear" else "front"}")
            } catch (e: Exception) {
                Log.e(TAG, "Camera init failed", e)
                toast("Camera init failed: ${e.message}")
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun handleDetection(result: DetectionResult) {
        lastDetection = result
        runOnUiThread {
            binding.tvObjectCount.text = result.objectCount.toString()
            binding.overlayView.setDetections(result.boxes)
        }
    }

    private fun evaluateRules(now: Long) {
        val decision = ruleEngine.evaluate(lastMotion, lastDetection, config, now) ?: return
        lifecycleScope.launch(Dispatchers.Main) {
            toast("${decision.severity.uppercase()}: ${decision.message}")
            createEvent(decision.eventType, decision.message)
            playAlertSound(decision.severity)
            sendNotifications(decision)
            enqueueSync()
        }
    }

    private suspend fun createEvent(type: String, message: String) {
        val now = System.currentTimeMillis()
        val id = "evt_${fmtName.format(Date(now))}_${UUID.randomUUID().toString().take(6)}"
        val mediaDir = File(filesDir, "media").apply { mkdirs() }
        val snapshotFile = File(mediaDir, "${id}.jpg")

        // Capture snapshot from analyzer result: we use a still capture callback
        captureSnapshotInternal(snapshotFile)

        val metadata = JSONObject().apply {
            put("message", message)
            put("motion_score", lastMotion.score.toDouble())
            put("labels", org.json.JSONArray(lastDetection?.labels ?: emptyList<String>()))
            put("tracking_ids", org.json.JSONArray(lastDetection?.trackingIds ?: emptyList<Int>()))
            put("source", "android_on_device")
        }.toString()

        val entity = EventEntity(
            id = id,
            cameraId = session.cameraDeviceId,
            cameraName = config.name,
            eventType = type,
            confidence = lastDetection?.maxConfidence,
            objectCount = lastDetection?.objectCount ?: 0,
            motionDetected = lastMotion.motionDetected,
            snapshotPath = if (snapshotFile.exists()) snapshotFile.absolutePath else null,
            clipPath = null,
            metadataJson = metadata,
            createdAt = now
        )
        app.database.eventDao().insert(entity)
        binding.tvEventCount.text = app.database.eventDao().count().toString().padStart(2, '0')
    }

    private fun captureSnapshotInternal(target: File) {
        camera?.let { cam ->
            val capture = ImageCapture.Builder()
                .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                .build()
            try {
                camProviderBindCapture(capture)
                val meta = ImageCapture.Metadata().apply { isReversedHorizontal = lensFacing == CameraSelector.LENS_FACING_FRONT }
                val outlet = ImageCapture.OutputFileOptions.Builder(target).setMetadata(meta).build()
                capture.takePicture(outlet, cameraExecutor, object : ImageCapture.OnImageSavedCallback {
                    override fun onImageSaved(output: ImageCapture.OutputFileResults) { Log.d(TAG, "snapshot saved: ${output.savedUri}") }
                    override fun onError(exception: ImageCaptureException) { Log.w(TAG, "snapshot failed: ${exception.message}") }
                })
            } catch (_: Exception) {}
        }
    }

    private fun camProviderBindCapture(capture: ImageCapture) {
        // Temporarily bind capture alongside existing use cases (safe re-bind)
        try { cameraProvider?.bindToLifecycle(this, CameraSelector.Builder().requireLensFacing(lensFacing).build(), preview, imageAnalysis, videoCapture, capture) } catch (_: Exception) {}
    }

    private fun captureSnapshot() {
        val f = File(filesDir, "media").apply { mkdirs() }
        val file = File(f, "snapshot_${fmtName.format(Date())}.jpg")
        captureSnapshotInternal(file)
        playAlertSound("info")
        toast("Snapshot captured → ${file.name}")
    }

    @SuppressLint("MissingPermission")
    private fun toggleRecording() {
        if (activeRecording != null) {
            activeRecording?.stop()
            activeRecording = null
            binding.btnRecord.text = "REC"
            binding.tvRecIndicator.visibility = View.GONE
            return
        }
        val recorder = videoCapture?.output as? Recorder ?: run { toast("Video not ready"); return }
        val mediaDir = File(filesDir, "media").apply { mkdirs() }
        val file = File(mediaDir, "clip_${fmtName.format(Date())}.mp4")
        val options = FileOutputOptions.Builder(file).build()
        activeRecording = recorder.prepareRecording(this, options)
            .withAudioEnabled()
            .start(ContextCompat.getMainExecutor(this)) { event ->
                if (event is VideoRecordEvent.Finalize) {
                    if (event.hasError()) Log.e(TAG, "Video error: ${event.error}")
                    else toast("Clip saved → ${file.name}")
                }
            }
        binding.btnRecord.text = "STOP"
        binding.tvRecIndicator.visibility = View.VISIBLE
    }

    private fun playAlertSound(severity: String) {
        if (!config.soundAlertEnabled) return
        try {
            val tone = ToneGenerator(AudioManager.STREAM_ALARM, 80)
            when (severity) {
                "critical" -> { tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 500); tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 500) }
                "warning" -> tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 300)
                else -> tone.startTone(ToneGenerator.TONE_PROP_BEEP, 120)
            }
        } catch (_: Exception) {}
        try {
            MediaActionSound().play(MediaActionSound.SHUTTER_CLICK)
        } catch (_: Exception) {}
    }

    private suspend fun sendNotifications(decision: RuleDecision) {
        // In-app notification
        com.libra.cctv.alerts.NotificationHelper.showAlert(
            this, decision.message, decision.severity, "${config.name} · ${fmtTime.format(Date())}"
        )
        // Cloud alert record (backend dispatch to Telegram/email happens in Edge Function)
        app.supabase.insertAlert(null, session.cameraDeviceId, "in_app", "sent", decision.message)
        if (config.telegramEnabled) app.supabase.insertAlert(null, session.cameraDeviceId, "telegram", "pending", decision.message)
        if (config.emailEnabled) app.supabase.insertAlert(null, session.cameraDeviceId, "email", "pending", decision.message)
    }

    private fun observeEvents() {
        lifecycleScope.launch {
            app.database.eventDao().observeRecent(50).collect { list ->
                binding.tvEventCount.text = list.size.toString().padStart(2, '0')
                val last = list.firstOrNull()?.createdAt ?: 0L
                if (last > 0 && System.currentTimeMillis() - last < 8000) {
                    binding.tvDetectionStatus.text = "DETECTION"
                    binding.tvDetectionStatus.setTextColor(Color.parseColor("#FF5F6D"))
                }
            }
        }
        lifecycleScope.launch {
            while (isActive) {
                delay(1000)
                val active = System.currentTimeMillis() - lastAnalysisTs < 700 && lastMotion.motionDetected
                runOnUiThread {
                    binding.tvMotionStatus.text = if (active) "ACTIVE" else "CLEAR"
                    binding.tvMotionStatus.setTextColor(Color.parseColor(if (active) "#F5C451" else "#3DDC97"))
                    binding.tvDetectionDetail.text = if (lastDetection != null && lastDetection!!.objectCount > 0)
                        "${lastDetection!!.objectCount} object(s) · conf ${(lastDetection!!.maxConfidence * 100).toInt()}%"
                    else if (active) "Motion score: ${(lastMotion.score * 100).toInt()}%"
                    else "No motion detected"
                    binding.tvFps.text = "AI ACTIVE"
                }
            }
        }
    }

    private fun updateClockLoop() {
        lifecycleScope.launch {
            while (isActive) {
                binding.tvClock.text = fmtTime.format(Date())
                delay(1000)
            }
        }
    }

    private fun enqueueSync() {
        androidx.work.OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(
                androidx.work.Constraints.Builder()
                    .setRequiredNetworkType(androidx.work.NetworkType.CONNECTED)
                    .build()
            )
            .build().let { androidx.work.WorkManager.getInstance(this).enqueue(it) }
    }

    private fun keepScreenOn(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    override fun onDestroy() {
        super.onDestroy()
        cameraExecutor.shutdown()
        objectAnalyzer?.close()
        try { SurveillanceService.stop(this) } catch (_: Exception) {}
    }

    companion object { private const val TAG = "MainActivity" }
}
