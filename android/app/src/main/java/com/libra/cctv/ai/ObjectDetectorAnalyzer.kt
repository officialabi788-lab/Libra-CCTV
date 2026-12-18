package com.libra.cctv.ai

import android.annotation.SuppressLint
import android.util.Log
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.objects.DetectedObject
import com.google.mlkit.vision.objects.ObjectDetection
import com.google.mlkit.vision.objects.defaults.ObjectDetectorOptions

data class DetectionResult(
    val objectCount: Int,
    val labels: List<String>,
    val maxConfidence: Float,
    val trackingIds: List<Int>,
    val boxes: List<DetectedBox>
)

data class DetectedBox(
    val left: Float, val top: Float, val right: Float, val bottom: Float,
    val label: String, val confidence: Float, val trackingId: Int?
)

/**
 * ML Kit Object Detection analyzer (on-device, streaming).
 * Provides real-time object detection and tracking IDs.
 * Labels are mapped to coarse categories (no biometric identity inference).
 */
class ObjectDetectorAnalyzer(
    private val onResult: (DetectionResult) -> Unit
) : ImageAnalysis.Analyzer {

    private val options = ObjectDetectorOptions.Builder()
        .setDetectorMode(ObjectDetectorOptions.STREAM_MODE)
        .enableClassification()
        .enableMultipleObjects()
        .build()

    private val detector = ObjectDetection.getClient(options)

    @Volatile private var lastTs = 0L
    private val minIntervalMs = 350L // throttle for mobile performance

    @SuppressLint("UnsafeOptInUsageError")
    override fun analyze(imageProxy: ImageProxy) {
        val now = System.currentTimeMillis()
        if (now - lastTs < minIntervalMs) {
            imageProxy.close()
            return
        }
        lastTs = now

        val mediaImage = imageProxy.image
        if (mediaImage == null) {
            imageProxy.close()
            return
        }

        val image = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)
        val w = image.width.toFloat().coerceAtLeast(1f)
        val h = image.height.toFloat().coerceAtLeast(1f)

        detector.process(image)
            .addOnSuccessListener { objects ->
                val boxes = mutableListOf<DetectedBox>()
                val labels = mutableListOf<String>()
                var maxConf = 0f
                val ids = mutableListOf<Int>()

                for (obj: DetectedObject in objects) {
                    val best = obj.labels.maxByOrNull { it.confidence }
                    val rawLabel = best?.text?.lowercase() ?: "object"
                    val conf = best?.confidence ?: 0.5f
                    val mapped = mapLabel(rawLabel)
                    labels.add(mapped)
                    if (conf > maxConf) maxConf = conf
                    obj.trackingId?.let { ids.add(it) }
                    val b = obj.boundingBox
                    boxes.add(
                        DetectedBox(
                            left = b.left / w, top = b.top / h,
                            right = b.right / w, bottom = b.bottom / h,
                            label = mapped, confidence = conf, trackingId = obj.trackingId
                        )
                    )
                }

                onResult(
                    DetectionResult(
                        objectCount = objects.size,
                        labels = labels,
                        maxConfidence = maxConf,
                        trackingIds = ids,
                        boxes = boxes
                    )
                )
            }
            .addOnFailureListener { e ->
                Log.w(TAG, "Object detection failed: ${e.message}")
            }
            .addOnCompleteListener {
                imageProxy.close()
            }
    }

    private fun mapLabel(raw: String): String {
        // ML Kit default classifier returns coarse categories like Fashion good, Food, Home good, Place, Plant
        // We map conservatively; "person" detection is handled by motion+presence rules + optional model.
        return when {
            raw.contains("person") || raw.contains("face") -> "person"
            raw.contains("vehicle") || raw.contains("car") || raw.contains("truck") || raw.contains("bike") -> "vehicle"
            raw.contains("fashion") -> "person" // often worn items on a person in close-up; treated as person presence hint
            else -> "object"
        }
    }

    fun close() {
        try { detector.close() } catch (_: Exception) {}
    }

    companion object { private const val TAG = "ObjectDetectorAnalyzer" }
}
