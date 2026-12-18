package com.libra.cctv.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "events")
data class EventEntity(
    @PrimaryKey val id: String,
    val cameraId: String,
    val cameraName: String,
    val eventType: String, // motion, person, vehicle, object, intrusion, scene_change, presence
    val confidence: Float?,
    val objectCount: Int,
    val motionDetected: Boolean,
    val snapshotPath: String?,
    val clipPath: String?,
    val metadataJson: String,
    val createdAt: Long,
    val synced: Boolean = false,
    val snapshotUrl: String? = null,
    val clipUrl: String? = null
)

@Entity(tableName = "camera_config")
data class CameraConfigEntity(
    @PrimaryKey val id: String = "local",
    val name: String = "LIBRA-CAM-01",
    val location: String = "",
    val sensitivity: Int = 70,
    val motionEnabled: Boolean = true,
    val objectDetectionEnabled: Boolean = true,
    val recordingEnabled: Boolean = true,
    val alertsEnabled: Boolean = true,
    val soundAlertEnabled: Boolean = true,
    val telegramEnabled: Boolean = false,
    val telegramBotToken: String = "",
    val telegramChatId: String = "",
    val emailEnabled: Boolean = false,
    val emailTo: String = "",
    val intrusionZoneEnabled: Boolean = false,
    val intrusionX: Float = 0.2f,
    val intrusionY: Float = 0.2f,
    val intrusionW: Float = 0.6f,
    val intrusionH: Float = 0.6f
)
