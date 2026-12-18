package com.libra.cctv.ai

import android.graphics.ImageFormat
import androidx.camera.core.ImageProxy
import kotlin.math.abs

/**
 * Lightweight motion detector using luminance-plane frame differencing.
 * Works fully on-device with no external model dependency.
 */
class MotionDetector {
    private var previous: ByteArray? = null
    private var lastWidth = 0
    private var lastHeight = 0

    data class MotionResult(
        val motionDetected: Boolean,
        val score: Float,          // 0..1 ratio of changed pixels
        val changedPixels: Int
    )

    fun analyze(image: ImageProxy, sensitivity: Int): MotionResult {
        val plane = image.planes.firstOrNull() ?: return MotionResult(false, 0f, 0)
        val buffer = plane.buffer
        val width = image.width
        val height = image.height
        val rowStride = plane.rowStride
        val pixelStride = plane.pixelStride

        // Downsample for performance (sample every 8th pixel)
        val step = 8
        val sampleW = width / step
        val sampleH = height / step
        val sample = ByteArray(sampleW * sampleH)
        var idx = 0
        var y = 0
        while (y < height && idx < sample.size) {
            var x = 0
            val rowOffset = y * rowStride
            while (x < width && idx < sample.size) {
                val bufIndex = rowOffset + x * pixelStride
                sample[idx++] = if (bufIndex < buffer.limit()) buffer.get(bufIndex) else 0
                x += step
            }
            y += step
        }

        val prev = previous
        if (prev == null || prev.size != sample.size || lastWidth != sampleW || lastHeight != sampleH) {
            previous = sample
            lastWidth = sampleW
            lastHeight = sampleH
            return MotionResult(false, 0f, 0)
        }

        // Sensitivity 0-100 -> threshold (higher sensitivity = lower threshold)
        val threshold = (35 - (sensitivity.coerceIn(0, 100) * 0.28)).toInt().coerceIn(5, 40)
        var changed = 0
        for (i in sample.indices) {
            val diff = abs((sample[i].toInt() and 0xFF) - (prev[i].toInt() and 0xFF))
            if (diff > threshold) changed++
        }

        // update reference with a slow blend to adapt to lighting
        for (i in sample.indices) {
            val blended = ((prev[i].toInt() and 0xFF) * 7 + (sample[i].toInt() and 0xFF)) / 8
            prev[i] = blended.toByte()
        }
        previous = prev

        val score = if (sample.isNotEmpty()) changed.toFloat() / sample.size else 0f
        val motion = score >= (0.015f + (100 - sensitivity) * 0.0005f)
        return MotionResult(motion, score, changed)
    }

    fun reset() { previous = null }
}
