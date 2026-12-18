package com.libra.cctv.ai

import com.libra.cctv.data.CameraConfigEntity
import kotlin.math.max

data class RuleDecision(
    val shouldRecordEvent: Boolean,
    val eventType: String,
    val severity: String, // info, warning, critical
    val message: String
)

/**
 * Evaluates detection signals against configurable rules.
 * No biometric identity inference.
 */
class SurveillanceRuleEngine {

    private var lastMotionAt = 0L
    private var lastEventAtByType: MutableMap<String, Long> = mutableMapOf()
    private var presenceStartAt: Long? = null
    private var lastFrameSignature: Float = 0f

    fun evaluate(
        motion: MotionDetector.MotionResult,
        objects: DetectionResult?,
        config: CameraConfigEntity,
        now: Long = System.currentTimeMillis()
    ): RuleDecision? {
        val motionDetected = config.motionEnabled && motion.motionDetected
        if (motionDetected) lastMotionAt = now

        // Intrusion: motion/object inside configured zone
        if (config.intrusionZoneEnabled && objects != null) {
            val inZone = objects.boxes.any { box ->
                val cx = (box.left + box.right) / 2f
                val cy = (box.top + box.bottom) / 2f
                cx >= config.intrusionX && cx <= (config.intrusionX + config.intrusionW) &&
                        cy >= config.intrusionY && cy <= (config.intrusionY + config.intrusionH)
            }
            if (inZone && canEmit("intrusion", now, 15_000)) {
                return RuleDecision(true, "intrusion", "critical", "Intrusion detected in restricted zone")
            }
        }

        // Person/object detection
        if (config.objectDetectionEnabled && objects != null && objects.objectCount > 0) {
            val hasPerson = objects.labels.any { it == "person" }
            val hasVehicle = objects.labels.any { it == "vehicle" }
            val type = when {
                hasPerson -> "person"
                hasVehicle -> "vehicle"
                else -> "object"
            }
            val cooldown = if (type == "person") 10_000L else 15_000L
            if (canEmit(type, now, cooldown)) {
                val msg = when (type) {
                    "person" -> "Person detected"
                    "vehicle" -> "Vehicle detected"
                    else -> "Object detected"
                }
                return RuleDecision(true, type, if (type == "person") "warning" else "info", msg)
            }
        }

        // Motion-only event
        if (motionDetected && canEmit("motion", now, 12_000)) {
            return RuleDecision(true, "motion", "info", "Motion detected")
        }

        // Presence: sustained motion over time window
        if (motionDetected) {
            if (presenceStartAt == null) presenceStartAt = now
            val dwell = now - (presenceStartAt ?: now)
            if (dwell > 20_000 && canEmit("presence", now, 60_000)) {
                return RuleDecision(true, "presence", "warning", "Sustained presence detected")
            }
        } else {
            // reset presence if no motion for a while
            if (now - lastMotionAt > 8000) presenceStartAt = null
        }

        // Scene change (large sudden difference)
        val sig = motion.score
        val delta = kotlin.math.abs(sig - lastFrameSignature)
        lastFrameSignature = sig
        if (delta > 0.25f && canEmit("scene_change", now, 30_000)) {
            return RuleDecision(true, "scene_change", "info", "Scene change detected")
        }

        return null
    }

    private fun canEmit(type: String, now: Long, cooldownMs: Long): Boolean {
        val last = lastEventAtByType[type] ?: 0L
        return if (now - last >= cooldownMs) {
            lastEventAtByType[type] = now
            true
        } else false
    }
}
