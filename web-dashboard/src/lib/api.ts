import { supabase, isSupabaseConfigured } from './supabase'
import type { DetectionEvent, Camera, Alert, AuditLog, Profile, CameraHealth } from '../types'

export type { DetectionEvent, Camera, Alert, AuditLog, Profile, CameraHealth }

const DEMO_CAMERAS: Camera[] = [
  { id: 'cam-1', name: 'FRONT GATE', location: 'Main Entrance', device_id: 'ANDROID-001', status: 'online', last_seen_at: new Date().toISOString(), config: { sensitivity: 70, motion_enabled: true, object_detection_enabled: true, recording_enabled: true }, created_at: new Date().toISOString() },
  { id: 'cam-2', name: 'WAREHOUSE BAY', location: 'Loading Dock', device_id: 'ANDROID-002', status: 'online', last_seen_at: new Date(Date.now() - 60000).toISOString(), config: { sensitivity: 60, motion_enabled: true, object_detection_enabled: true, recording_enabled: false }, created_at: new Date().toISOString() },
  { id: 'cam-3', name: 'REAR PERIMETER', location: 'South Fence', device_id: 'ANDROID-003', status: 'degraded', last_seen_at: new Date(Date.now() - 300000).toISOString(), config: { sensitivity: 50, motion_enabled: true, object_detection_enabled: false, recording_enabled: true }, created_at: new Date().toISOString() },
]

function demoEvents(): DetectionEvent[] {
  const now = Date.now()
  const types: DetectionEvent['event_type'][] = ['person', 'motion', 'vehicle', 'object', 'intrusion', 'presence', 'scene_change']
  return Array.from({ length: 18 }).map((_, i) => {
    const t = types[i % types.length]
    return {
      id: `evt-${1000 + i}`,
      camera_id: DEMO_CAMERAS[i % 3].id,
      camera_name: DEMO_CAMERAS[i % 3].name,
      event_type: t,
      confidence: t === 'motion' ? null : 0.62 + (i % 4) * 0.09,
      object_count: t === 'vehicle' ? 1 : t === 'person' ? 1 + (i % 3) : t === 'motion' ? 0 : 1,
      motion_detected: t !== 'presence',
      snapshot_url: null,
      clip_url: null,
      metadata: { zone: i % 2 === 0 ? 'A' : 'B', source: 'demo' },
      created_at: new Date(now - i * 1000 * 60 * 7).toISOString(),
    }
  })
}

export async function getCameras(): Promise<Camera[]> {
  if (!isSupabaseConfigured) return DEMO_CAMERAS
  const { data, error } = await supabase.from('cameras').select('*').order('name')
  if (error) { console.warn('getCameras fallback:', error.message); return DEMO_CAMERAS }
  return (data as Camera[]) || []
}

export async function getEvents(limit = 50): Promise<DetectionEvent[]> {
  if (!isSupabaseConfigured) return demoEvents().slice(0, limit)
  const { data, error } = await supabase
    .from('events')
    .select('*, cameras(name)')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) { console.warn('getEvents fallback:', error.message); return demoEvents().slice(0, limit) }
  return (data || []).map((row: any) => ({
    ...row,
    camera_name: row.cameras?.name || row.camera_id || 'Unknown',
  })) as DetectionEvent[]
}

export async function getAlerts(limit = 20): Promise<Alert[]> {
  if (!isSupabaseConfigured) {
    return [
      { id: 'a1', event_id: 'evt-1000', camera_id: 'cam-1', channel: 'in_app', status: 'sent', message: 'Person detected at FRONT GATE', created_at: new Date(Date.now() - 60000).toISOString() },
      { id: 'a2', event_id: 'evt-1004', camera_id: 'cam-1', channel: 'telegram', status: 'sent', message: 'Intrusion alert: FRONT GATE zone A', created_at: new Date(Date.now() - 1800000).toISOString() },
      { id: 'a3', event_id: 'evt-1002', camera_id: 'cam-2', channel: 'email', status: 'pending', message: 'Vehicle detected at WAREHOUSE BAY', created_at: new Date(Date.now() - 900000).toISOString() },
    ]
  }
  const { data, error } = await supabase.from('alerts').select('*').order('created_at', { ascending: false }).limit(limit)
  if (error) { console.warn('getAlerts fallback:', error.message); return [] }
  return (data as Alert[]) || []
}

export async function getAuditLogs(limit = 50): Promise<AuditLog[]> {
  if (!isSupabaseConfigured) {
    return [
      { id: 'l1', user_id: 'u1', user_email: 'admin@libra.local', action: 'LOGIN', resource: 'auth', details: {}, created_at: new Date(Date.now() - 3600000).toISOString() },
      { id: 'l2', user_id: 'u1', user_email: 'admin@libra.local', action: 'UPDATE_CAMERA', resource: 'cam-1', details: { sensitivity: 70 }, created_at: new Date(Date.now() - 7200000).toISOString() },
      { id: 'l3', user_id: 'u2', user_email: 'operator@libra.local', action: 'ACK_ALERT', resource: 'a2', details: {}, created_at: new Date(Date.now() - 5400000).toISOString() },
    ]
  }
  const { data, error } = await supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit)
  if (error) { console.warn('getAuditLogs:', error.message); return [] }
  return (data as AuditLog[]) || []
}

export async function getProfiles(): Promise<Profile[]> {
  if (!isSupabaseConfigured) {
    return [
      { id: 'u1', email: 'admin@libra.local', full_name: 'Master Administrator', role: 'admin', created_at: new Date().toISOString() },
      { id: 'u2', email: 'operator@libra.local', full_name: 'Security Operator', role: 'operator', created_at: new Date().toISOString() },
      { id: 'u3', email: 'viewer@libra.local', full_name: 'Viewer Account', role: 'viewer', created_at: new Date().toISOString() },
    ]
  }
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false })
  if (error) { console.warn('getProfiles:', error.message); return [] }
  return (data as Profile[]) || []
}

export async function getCameraHealth(cameraId: string): Promise<CameraHealth | null> {
  if (!isSupabaseConfigured) {
    return { id: 'h1', camera_id: cameraId, battery_level: 84, storage_free_mb: 12400, network_quality: 'good', fps: 24, temperature_c: 36.5, reported_at: new Date().toISOString() }
  }
  const { data, error } = await supabase.from('camera_health').select('*').eq('camera_id', cameraId).order('reported_at', { ascending: false }).limit(1).maybeSingle()
  if (error) { console.warn('getCameraHealth:', error.message); return null }
  return data as CameraHealth | null
}

export async function createAuditLog(action: string, resource: string, details: Record<string, unknown> = {}) {
  if (!isSupabaseConfigured) return
  const { data: { user } } = await supabase.auth.getUser()
  await supabase.from('audit_logs').insert({ user_id: user?.id || null, action, resource, details })
}

export async function deleteEvent(id: string) {
  if (!isSupabaseConfigured) return { error: null }
  return await supabase.from('events').delete().eq('id', id)
}

export async function updateCamera(id: string, patch: Partial<Camera>) {
  if (!isSupabaseConfigured) return { error: null }
  return await supabase.from('cameras').update(patch).eq('id', id)
}
