import { useEffect, useMemo, useRef, useState } from 'react'
import Layout from '../components/Layout'
import { getCameras, getEvents, getAlerts, getCameraHealth } from '../lib/api'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { Camera, DetectionEvent, Alert, CameraHealth } from '../types'
import { formatDistanceToNow } from 'date-fns'
import { Activity, Eye, Camera as CamIcon, AlertTriangle, Wifi, HardDrive, Battery, Thermometer } from 'lucide-react'

function fmtTime(iso: string) {
  try { return new Date(iso).toLocaleTimeString('en-GB', { hour12: false }) } catch { return '--:--:--' }
}
function fmtDate(iso: string) {
  try { return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) } catch { return iso }
}

export default function DashboardPage() {
  const [cameras, setCameras] = useState<Camera[]>([])
  const [events, setEvents] = useState<DetectionEvent[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [selectedCamId, setSelectedCamId] = useState<string | null>(null)
  const [health, setHealth] = useState<CameraHealth | null>(null)
  const [now, setNow] = useState(new Date())
  const [localCameraUrl, setLocalCameraUrl] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])

  const load = async () => {
    const [c, e, a] = await Promise.all([getCameras(), getEvents(30), getAlerts(10)])
    setCameras(c)
    setEvents(e)
    setAlerts(a)
    if (!selectedCamId && c.length > 0) setSelectedCamId(c[0].id)
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    if (!selectedCamId) return
    getCameraHealth(selectedCamId).then(setHealth)
  }, [selectedCamId])

  // Realtime subscription
  useEffect(() => {
    if (!isSupabaseConfigured) return
    const channel = supabase.channel('dashboard-events')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events' }, (payload) => {
        const row = payload.new as any
        setEvents(prev => [{ ...row, camera_name: row.camera_name || row.camera_id }, ...prev].slice(0, 30))
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const startLocalCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setLocalCameraUrl('local');
      }
    } catch (err) {
      alert('Camera access denied or unavailable: ' + (err as Error).message)
    }
  }

  const stopLocalCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null
    stream?.getTracks().forEach(t => t.stop())
    if (videoRef.current) videoRef.current.srcObject = null
    setLocalCameraUrl(null)
  }

  useEffect(() => () => { const s = videoRef.current?.srcObject as MediaStream | null; s?.getTracks().forEach(t => t.stop()) }, [])

  const selectedCam = cameras.find(c => c.id === selectedCamId) || cameras[0]
  const camEvents = useMemo(() => events.filter(e => !selectedCam || e.camera_id === selectedCam.id), [events, selectedCam])
  const latest = camEvents[0] || events[0]

  const motionActive = latest ? (Date.now() - new Date(latest.created_at).getTime() < 5 * 60 * 1000 && latest.motion_detected) : false
  const objectCount = latest?.object_count ?? 0
  const detectionStatus = latest ? (latest.event_type === 'intrusion' ? 'INTRUSION' : motionActive ? 'ACTIVE' : 'MONITORING') : 'IDLE'
  const recordingStatus = selectedCam?.config?.recording_enabled ? 'RECORDING' : 'STANDBY'

  const recentPersons = events.filter(e => e.event_type === 'person' && Date.now() - new Date(e.created_at).getTime() < 3600000).length
  const recentAlerts = alerts.filter(a => a.status === 'sent' || a.status === 'pending').length

  return (
    <Layout>
      <div className="main-layout">
        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Stats row */}
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">Detection Status</span>
              <div className={`stat-value ${detectionStatus === 'INTRUSION' ? 'danger' : detectionStatus === 'ACTIVE' ? 'warn' : 'ok'}`}>{detectionStatus}</div>
              <div className="stat-sub">{latest ? `Last: ${formatDistanceToNow(new Date(latest.created_at), { addSuffix: true })}` : 'No events'}</div>
            </div>
            <div className="stat-card">
              <span className="stat-label">Object Count</span>
              <div className="stat-value accent">{objectCount}</div>
              <div className="stat-sub">In latest frame analysis</div>
            </div>
            <div className="stat-card">
              <span className="stat-label">Motion Status</span>
              <div className={`stat-value ${motionActive ? 'warn' : 'ok'}`}>{motionActive ? 'MOTION' : 'CLEAR'}</div>
              <div className="stat-sub">{motionActive ? 'Activity in monitored zone' : 'No recent motion'}</div>
            </div>
            <div className="stat-card">
              <span className="stat-label">Recording</span>
              <div className={`stat-value ${recordingStatus === 'RECORDING' ? 'danger' : ''}`} style={recordingStatus === 'RECORDING' ? { fontSize: 24 } : {}}>{recordingStatus}</div>
              <div className="stat-sub">{selectedCam?.name || 'No camera selected'}</div>
            </div>
          </div>

          {/* Live camera panel */}
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title"><span className="dot red"></span>Live Camera — {selectedCam?.name || 'NO CAMERA'}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {localCameraUrl
                  ? <button className="btn-ghost" onClick={stopLocalCamera} style={{ padding: '5px 10px' }}>STOP LOCAL FEED</button>
                  : <button className="btn-ghost" onClick={startLocalCamera} style={{ padding: '5px 10px' }}>START LOCAL FEED</button>}
                <span className="status-badge live"><span className="live-dot"></span>{localCameraUrl ? 'LIVE' : 'DEMO'}</span>
              </div>
            </div>
            <div className="camera-feed">
              {localCameraUrl && (
                <video ref={el => { videoRef.current = el }} playsInline muted autoPlay style={{ position: 'absolute', inset: 0, zIndex: 1 }} />
              )}
              {/* Simulated feed background - shown only when no live source is active */}
              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, #1a2a1a 0%, #0f1a14 30%, #141a16 60%, #0a1210 100%)' }}>
                <svg width="100%" height="100%" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, opacity: 0.55 }}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1a2e28" />
                      <stop offset="100%" stopColor="#0a1210" />
                    </linearGradient>
                    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0d1a24" />
                      <stop offset="100%" stopColor="#162820" />
                    </linearGradient>
                  </defs>
                  <rect width="1200" height="675" fill="url(#sky)" />
                  {/* Ground */}
                  <path d="M0 420 L1200 420 L1200 675 L0 675 Z" fill="#121a14" />
                  <path d="M0 460 L1200 440 L1200 675 L0 675 Z" fill="#0e1612" opacity="0.8" />
                  {/* Building left */}
                  <rect x="0" y="180" width="280" height="280" fill="#141e1c" />
                  <rect x="20" y="210" width="50" height="70" fill="#1f3a32" opacity="0.6" />
                  <rect x="90" y="210" width="50" height="70" fill="#1f3a32" opacity="0.4" />
                  <rect x="160" y="210" width="50" height="70" fill="#243f38" opacity="0.5" />
                  <rect x="20" y="310" width="50" height="70" fill="#1a332c" opacity="0.5" />
                  <rect x="90" y="310" width="50" height="70" fill="#1f3a32" opacity="0.3" />
                  <rect x="160" y="310" width="50" height="70" fill="#1a332c" opacity="0.4" />
                  {/* Gate structure */}
                  <rect x="420" y="260" width="20" height="200" fill="#2a3a38" />
                  <rect x="760" y="260" width="20" height="200" fill="#2a3a38" />
                  <rect x="420" y="260" width="360" height="18" fill="#2a3a38" />
                  <line x1="440" y1="278" x2="440" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="480" y1="278" x2="480" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="520" y1="278" x2="520" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="560" y1="278" x2="560" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="600" y1="278" x2="600" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="640" y1="278" x2="640" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="680" y1="278" x2="680" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="720" y1="278" x2="720" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  <line x1="760" y1="278" x2="760" y2="460" stroke="#3a4a48" strokeWidth="2" />
                  {/* Road markings */}
                  <path d="M500 675 L580 460 L620 460 L700 675 Z" fill="#1a2220" opacity="0.7" />
                  <line x1="600" y1="470" x2="600" y2="520" stroke="#556" strokeWidth="3" strokeDasharray="20 15" />
                  <line x1="600" y1="540" x2="600" y2="590" stroke="#556" strokeWidth="3" strokeDasharray="20 15" />
                  <line x1="600" y1="610" x2="600" y2="660" stroke="#556" strokeWidth="3" strokeDasharray="20 15" />
                  {/* Distant building right */}
                  <rect x="900" y="200" width="300" height="260" fill="#121c1a" />
                  <rect x="930" y="230" width="40" height="50" fill="#1f3530" opacity="0.4" />
                  <rect x="990" y="230" width="40" height="50" fill="#263d38" opacity="0.5" />
                  <rect x="1050" y="230" width="40" height="50" fill="#1f3530" opacity="0.3" />
                  <rect x="1110" y="230" width="60" height="50" fill="#1f3530" opacity="0.4" />
                  {/* Some trees */}
                  <ellipse cx="340" cy="380" rx="60" ry="90" fill="#0f2018" />
                  <ellipse cx="860" cy="390" rx="50" ry="75" fill="#0f2018" />
                </svg>
              </div>

              {/* Detection overlays */}
              {motionActive && (
                <div className="det-box person" style={{ left: '46%', top: '38%', width: '10%', height: '38%', zIndex: 4 }}>
                  <span className="det-label">PERSON 0.91</span>
                </div>
              )}
              {latest?.event_type === 'vehicle' && (
                <div className="det-box vehicle" style={{ left: '58%', top: '52%', width: '22%', height: '22%', zIndex: 4 }}>
                  <span className="det-label">VEHICLE 0.87</span>
                </div>
              )}
              {latest?.event_type === 'intrusion' && (
                <div className="det-box intrusion" style={{ left: '35%', top: '30%', width: '30%', height: '50%', zIndex: 4 }}>
                  <span className="det-label">INTRUSION ZONE</span>
                </div>
              )}

              <div className="feed-overlay">
                <div className="feed-scanlines"></div>
                <div className="feed-vignette"></div>
                <div className="feed-corner tl"></div>
                <div className="feed-corner tr"></div>
                <div className="feed-corner bl"></div>
                <div className="feed-corner br"></div>
                <div className="feed-topline">
                  <span className="feed-rec"><span className="rec-dot"></span>REC</span>
                  <span>CAM-01 {selectedCam?.name || 'FRONT GATE'}</span>
                  <span>{now.toLocaleTimeString('en-GB', { hour12: false })}</span>
                </div>
                <div className="feed-bottomline">
                  <span>{now.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '.')} </span>
                  <span>LIBRA AI ENGINE: {isSupabaseConfigured ? 'LIVE' : 'DEMO FEED'}</span>
                  <span>1080P / 24FPS</span>
                </div>
              </div>
            </div>
            {/* Camera selector */}
            <div style={{ padding: '10px 16px', display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--line-soft)', background: 'rgba(0,0,0,0.2)' }}>
              {cameras.map(c => (
                <button key={c.id} className={'btn-ghost'} onClick={() => setSelectedCamId(c.id)}
                  style={{ padding: '6px 10px', fontSize: 10, borderColor: c.id === selectedCam?.id ? 'rgba(45,212,255,0.5)' : undefined, color: c.id === selectedCam?.id ? '#2dd4ff' : undefined, background: c.id === selectedCam?.id ? 'rgba(45,212,255,0.06)' : undefined }}>
                  <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', marginRight: 6, background: c.status === 'online' ? '#3ddc97' : c.status === 'degraded' ? '#f5c451' : '#5c6f87', boxShadow: c.status === 'online' ? '0 0 6px #3ddc97' : 'none' }}></span>
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {/* Event timeline */}
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title"><span className="dot"></span>Event Timeline</div>
              <span className="muted mono" style={{ fontSize: 10 }}>{events.length} EVENTS</span>
            </div>
            <ul className="event-list" style={{ maxHeight: 340, overflowY: 'auto' }}>
              {events.slice(0, 10).map(ev => (
                <li className="event-item" key={ev.id}>
                  <span className="event-time">{fmtTime(ev.created_at)}</span>
                  <div>
                    <p className="event-title">{formatEventTitle(ev)}</p>
                    <div className="event-meta">{ev.camera_name || ev.camera_id} · {ev.confidence != null ? `CONF ${(ev.confidence * 100).toFixed(0)}%` : 'RULE-BASED'} · {ev.object_count} OBJ</div>
                  </div>
                  <span className={`event-tag ${ev.event_type}`}>{ev.event_type.replace('_', ' ')}</span>
                </li>
              ))}
              {events.length === 0 && <li className="empty-state">NO EVENTS RECORDED</li>}
            </ul>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* AI Analysis */}
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title"><span className="dot green"></span>AI Analysis</div>
              <span className="status-badge ok">ENGINE ACTIVE</span>
            </div>
            <div className="panel-body">
              <div className="ai-grid">
                <div className="ai-metric">
                  <span className="label">Persons (1h)</span>
                  <div className="value accent">{recentPersons}</div>
                </div>
                <div className="ai-metric">
                  <span className="label">Objects Tracked</span>
                  <div className="value">{objectCount}</div>
                </div>
                <div className="ai-metric">
                  <span className="label">Motion State</span>
                  <div className={`value ${motionActive ? 'warn' : 'ok'}`}>{motionActive ? 'ACTIVE' : 'CLEAR'}</div>
                </div>
                <div className="ai-metric">
                  <span className="label">Alerts</span>
                  <div className={`value ${recentAlerts > 0 ? 'danger' : 'ok'}`}>{recentAlerts}</div>
                </div>
              </div>
              <div style={{ marginTop: 16 }}>
                <div className="ai-bar-wrap">
                  <div className="ai-bar-label"><span>Detection Confidence</span><span>{latest?.confidence != null ? `${(latest.confidence * 100).toFixed(0)}%` : 'N/A'}</span></div>
                  <div className="ai-bar"><div className="ai-bar-fill" style={{ width: `${(latest?.confidence ?? 0) * 100}%` }}></div></div>
                </div>
                <div className="ai-bar-wrap">
                  <div className="ai-bar-label"><span>Motion Sensitivity</span><span>{selectedCam?.config?.sensitivity ?? 70}%</span></div>
                  <div className="ai-bar"><div className="ai-bar-fill warn" style={{ width: `${selectedCam?.config?.sensitivity ?? 70}%` }}></div></div>
                </div>
                <div className="ai-bar-wrap">
                  <div className="ai-bar-label"><span>Camera Health</span><span>{selectedCam?.status === 'online' ? '98%' : selectedCam?.status === 'degraded' ? '62%' : '0%'}</span></div>
                  <div className="ai-bar"><div className={`ai-bar-fill ${selectedCam?.status === 'degraded' ? 'warn' : selectedCam?.status === 'offline' ? 'danger' : ''}`} style={{ width: selectedCam?.status === 'online' ? '98%' : selectedCam?.status === 'degraded' ? '62%' : '5%' }}></div></div>
                </div>
              </div>
              <div style={{ marginTop: 16, padding: 12, background: '#0a1220', border: '1px solid var(--line-soft)', borderRadius: 2 }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-muted)', letterSpacing: '0.14em', marginBottom: 8, textTransform: 'uppercase' }}>Active Modules</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {['Motion Detection', 'Object Detection', 'Person Tracking', 'Scene Analysis', 'Intrusion Rules'].map(m => (
                    <span key={m} style={{ fontSize: 9, fontFamily: 'var(--font-mono)', padding: '4px 8px', border: '1px solid #1f3452', color: '#8fb0d0', background: '#0d1828', letterSpacing: '0.06em' }}>{m}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Camera Health */}
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title"><span className="dot"></span>Camera Health</div>
              <span className={`status-badge ${selectedCam?.status === 'online' ? 'ok' : selectedCam?.status === 'degraded' ? 'warn' : 'idle'}`}>{selectedCam?.status || 'UNKNOWN'}</span>
            </div>
            <div className="panel-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <HealthRow icon={<Wifi size={14} />} label="Network" value={health?.network_quality || (selectedCam?.status === 'online' ? 'Good' : 'Unknown')} />
                <HealthRow icon={<Battery size={14} />} label="Battery" value={health?.battery_level != null ? `${health.battery_level}%` : 'N/A'} />
                <HealthRow icon={<HardDrive size={14} />} label="Storage Free" value={health?.storage_free_mb != null ? `${(health.storage_free_mb/1024).toFixed(1)} GB` : 'N/A'} />
                <HealthRow icon={<Thermometer size={14} />} label="Temperature" value={health?.temperature_c != null ? `${health.temperature_c}°C` : 'N/A'} />
                <HealthRow icon={<Activity size={14} />} label="Frame Rate" value={health?.fps != null ? `${health.fps} FPS` : '24 FPS'} />
                <HealthRow icon={<Eye size={14} />} label="Last Seen" value={selectedCam?.last_seen_at ? formatDistanceToNow(new Date(selectedCam.last_seen_at), { addSuffix: true }) : 'Never'} />
              </div>
            </div>
          </div>

          {/* Alerts */}
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title"><span className="dot red"></span>Alert Notifications</div>
              <span className="muted mono" style={{ fontSize: 10 }}>{alerts.length} TOTAL</span>
            </div>
            <ul className="event-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
              {alerts.map(a => (
                <li className="event-item" key={a.id} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                  <div>
                    <p className="event-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <AlertTriangle size={12} color={a.status === 'failed' ? '#ff5f6d' : '#f5c451'} />
                      {a.message || 'Alert'}
                    </p>
                    <div className="event-meta">{a.channel.toUpperCase()} · {fmtDate(a.created_at)}</div>
                  </div>
                  <span className={`status-badge ${a.status === 'sent' ? 'ok' : a.status === 'failed' ? 'warn' : 'idle'}`}>{a.status}</span>
                </li>
              ))}
              {alerts.length === 0 && <li className="empty-state">NO ALERTS</li>}
            </ul>
          </div>
        </div>
      </div>
    </Layout>
  )
}

function HealthRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderBottom: '1px solid #131d2e' }}>
      <span style={{ color: '#5f86ad', marginTop: 2 }}>{icon}</span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontSize: 13, color: '#d7e5f5', marginTop: 3 }}>{value}</div>
      </div>
    </div>
  )
}

function formatEventTitle(ev: DetectionEvent): string {
  switch (ev.event_type) {
    case 'person': return `Person detected${ev.object_count > 1 ? ` (${ev.object_count})` : ''}`
    case 'vehicle': return 'Vehicle detected'
    case 'motion': return 'Motion detected in monitored area'
    case 'intrusion': return 'Intrusion alert — restricted zone'
    case 'scene_change': return 'Scene change detected'
    case 'presence': return 'Human presence detected'
    case 'object': return 'Object detected'
    default: return 'Detection event'
  }
}
