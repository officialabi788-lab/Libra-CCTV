export type UserRole = 'admin' | 'operator' | 'viewer'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  role: UserRole
  created_at: string
}

export interface Camera {
  id: string
  name: string
  location: string | null
  device_id: string | null
  status: 'online' | 'offline' | 'degraded' | 'unknown'
  last_seen_at: string | null
  config: CameraConfig
  created_at: string
}

export interface CameraConfig {
  sensitivity?: number
  motion_enabled?: boolean
  object_detection_enabled?: boolean
  recording_enabled?: boolean
  alerts_enabled?: boolean
  intrusion_zone?: { x: number; y: number; w: number; h: number } | null
  schedule?: { start: string; end: string } | null
  [key: string]: unknown
}

export type EventType =
  | 'motion'
  | 'person'
  | 'vehicle'
  | 'object'
  | 'intrusion'
  | 'scene_change'
  | 'presence'
  | 'unknown'

export interface DetectionEvent {
  id: string
  camera_id: string | null
  camera_name?: string
  event_type: EventType
  confidence: number | null
  object_count: number
  motion_detected: boolean
  snapshot_url: string | null
  clip_url: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface Alert {
  id: string
  event_id: string | null
  camera_id: string | null
  channel: 'in_app' | 'push' | 'telegram' | 'email' | 'sound'
  status: 'pending' | 'sent' | 'failed'
  message: string | null
  created_at: string
}

export interface AuditLog {
  id: string
  user_id: string | null
  user_email?: string
  action: string
  resource: string
  details: Record<string, unknown>
  created_at: string
}

export interface CameraHealth {
  id: string
  camera_id: string
  battery_level: number | null
  storage_free_mb: number | null
  network_quality: string | null
  fps: number | null
  temperature_c: number | null
  reported_at: string
}
