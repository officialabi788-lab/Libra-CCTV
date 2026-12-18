import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Mic, MicOff, Eye, EyeOff, Settings as SettingsIcon, Sun, Moon, Camera as CameraIcon,
  Video, Square, SwitchCamera, Maximize, Trash2, Download, Terminal as TerminalIcon,
  BarChart3, Images, ScanLine, AlertCircle, Loader2, ChevronRight, ShieldCheck
} from 'lucide-react'
import { VisionEngine } from '../vision/VisionEngine'
import { appendLogs, clearLogs, deleteMedia, getLogs, getSetting, listMedia, saveMedia, saveSetting } from '../vision/storage'
import type { Calibration, FaceBox, GalleryItem, LogEntry, LogLevel, PoseLite, Track } from '../vision/types'
import '../styles/vision.css'

type Tab = 'scan' | 'gallery' | 'stats' | 'logs'
type Status = 'idle' | 'loading' | 'active' | 'degraded' | 'error'

const TABS: { id: Tab; label: string; icon: typeof ScanLine }[] = [
  { id: 'scan', label: 'SCAN', icon: ScanLine },
  { id: 'gallery', label: 'GALLERY', icon: Images },
  { id: 'stats', label: 'STATS', icon: BarChart3 },
  { id: 'logs', label: 'LOGS', icon: TerminalIcon }
]

function fmtTime(ms: number) {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function cameraError(err: unknown): string {
  const name = (err as DOMException)?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'Camera permission denied. Allow camera access in your browser settings, then retry.'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'No camera found on this device.'
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'Camera is already in use by another app or tab. Close it and retry.'
  if (name === 'OverconstrainedError') return 'Requested camera mode is not supported. Try switching camera.'
  if (!window.isSecureContext) return 'Camera requires HTTPS (or localhost). Open this page over HTTPS.'
  return `Camera error: ${(err as Error)?.message || String(err)}`
}

function MediaThumb({ item }: { item: GalleryItem }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const u = URL.createObjectURL(item.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [item.blob])
  return item.type === 'image'
    ? <img src={url || undefined} alt={item.name} />
    : <video src={url || undefined} muted playsInline controls />
}

export default function VisionPage() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<VisionEngine | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const logIdRef = useRef(1)
  const pendingLogsRef = useRef<LogEntry[]>([])
  const mountedRef = useRef(true)
  const initRef = useRef(false)
  const sessionStartRef = useRef(Date.now())

  const [tab, setTab] = useState<Tab>('scan')
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [tracks, setTracks] = useState<Track[]>([])
  const [faceBoxes, setFaceBoxes] = useState<FaceBox[]>([])
  const [pose, setPose] = useState<PoseLite | undefined>()
  const [scans, setScans] = useState(0)
  const [fps, setFps] = useState(0)
  const [status, setStatus] = useState<Status>('idle')
  const [backend, setBackend] = useState('initializing')
  const [engineStats, setEngineStats] = useState<ReturnType<VisionEngine['getStats']> | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [starting, setStarting] = useState(false)
  const [feedVisible, setFeedVisible] = useState(true)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [micOn, setMicOn] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [resolution, setResolution] = useState('—')
  const [cameraErrorText, setCameraErrorText] = useState('')
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [gallery, setGallery] = useState<GalleryItem[]>([])
  const [preview, setPreview] = useState<GalleryItem | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [minScore, setMinScore] = useState(0.45)
  const [intervalMs, setIntervalMs] = useState(110)
  const [calibration, setCalibration] = useState<Calibration>({ focalLengthPx: null, knownObjectWidthM: null })
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [now, setNow] = useState(new Date())
  const [sessionMs, setSessionMs] = useState(0)
  const [frameSize, setFrameSize] = useState({ w: 1280, h: 720 })

  const log = useCallback((tag: LogLevel, message: string) => {
    const entry: LogEntry = {
      id: logIdRef.current++,
      time: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      tag, message
    }
    pendingLogsRef.current.push(entry)
    setLogs(prev => [...prev.slice(-299), entry])
  }, [])

  // Persist logs in small batches
  useEffect(() => {
    const t = setInterval(() => {
      if (pendingLogsRef.current.length) {
        const batch = pendingLogsRef.current.splice(0)
        void appendLogs(batch)
      }
    }, 1500)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void (async () => {
      const [savedLogs, savedGallery, savedMin, savedInterval, savedCal, savedTheme] = await Promise.all([
        getLogs(), listMedia(),
        getSetting('minScore', 0.45), getSetting('intervalMs', 110),
        getSetting<Calibration>('calibration', { focalLengthPx: null, knownObjectWidthM: null }),
        getSetting<'dark' | 'light'>('theme', 'dark')
      ])
      if (!mountedRef.current) return
      setLogs(savedLogs)
      logIdRef.current = savedLogs.reduce((m, e) => Math.max(m, e.id), 0) + 1
      setGallery(savedGallery)
      setMinScore(savedMin)
      setIntervalMs(savedInterval)
      setCalibration(savedCal)
      setTheme(savedTheme)
    })()

    const clock = setInterval(() => {
      setNow(new Date())
      setSessionMs(Date.now() - sessionStartRef.current)
    }, 1000)
    return () => { mountedRef.current = false; clearInterval(clock) }
  }, [])

  useEffect(() => { document.documentElement.dataset.theme = theme; void saveSetting('theme', theme) }, [theme])

  // Create + load engine exactly once
  useEffect(() => {
    if (initRef.current) return
    initRef.current = true
    const engine = new VisionEngine({
      onLog: log,
      onStatus: (s, b) => { setStatus(s); setBackend(b) },
      onFrame: (t, sc, fr, fb, ps) => {
        setTracks(t)
        setScans(sc)
        setFps(fr)
        setFaceBoxes(fb)
        setPose(ps)
        setEngineStats(engine.getStats())
        setSelectedId(prev => {
          if (prev !== null && t.some(x => x.id === prev)) return prev
          return t[0]?.id ?? null
        })
      }
    })
    engineRef.current = engine
    engine.setCalibration(calibration)
    engine.setMinScore(minScore)
    engine.setInferenceInterval(intervalMs)
    void engine.load().catch(() => {
      log('ERROR', 'Vision engine could not start. Check network access to model CDN.')
    })
    return () => {
      streamRef.current?.getTracks().forEach(t => t.stop())
      engine.dispose()
      engineRef.current = null
      if (pendingLogsRef.current.length) void appendLogs(pendingLogsRef.current.splice(0))
    }
    // Settings are applied via separate effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { engineRef.current?.setMinScore(minScore); void saveSetting('minScore', minScore) }, [minScore])
  useEffect(() => { engineRef.current?.setInferenceInterval(intervalMs); void saveSetting('intervalMs', intervalMs) }, [intervalMs])
  useEffect(() => { engineRef.current?.setCalibration(calibration); void saveSetting('calibration', calibration) }, [calibration])

  const stopStream = useCallback(() => {
    recorderRef.current?.state === 'recording' && recorderRef.current.stop()
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    engineRef.current?.stop()
    setCameraOn(false)
    setTorchOn(false)
    setTorchAvailable(false)
  }, [])

  const startCamera = useCallback(async (face: 'environment' | 'user', audio = micOn) => {
    setStarting(true)
    setCameraErrorText('')
    stopStream()
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('getUserMedia is not available in this browser/context.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: face },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 }
        },
        audio
      })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) throw new Error('Camera view not ready.')
      video.srcObject = stream
      await video.play()
      const vt = stream.getVideoTracks()[0]
      const s = vt.getSettings()
      setFacing(face)
      setResolution(`${s.width || '?'}x${s.height || '?'}`)
      setFrameSize({ w: s.width || 1280, h: s.height || 720 })
      setCameraOn(true)
      const caps = (vt.getCapabilities?.() || {}) as MediaTrackCapabilities & { torch?: boolean }
      setTorchAvailable(Boolean(caps.torch))
      log('CAM', `Camera initialized — ${vt.label || face} @ ${s.width || '?'}x${s.height || '?'}`)
      if (audio) log('CAM', 'Microphone enabled for recordings')
      if (status !== 'loading' && engineRef.current) engineRef.current.start(video, canvasRef.current!)
    } catch (err) {
      const msg = cameraError(err)
      setCameraErrorText(msg)
      log('ERROR', msg)
    } finally {
      setStarting(false)
    }
  }, [log, micOn, status, stopStream])

  // Start camera once the engine has finished loading (so real inference begins immediately)
  useEffect(() => {
    if ((status === 'active' || status === 'degraded') && !cameraOn && !starting) {
      void startCamera('environment', false)
    }
  }, [status, cameraOn, starting, startCamera])

  const switchCamera = () => {
    const next = facing === 'environment' ? 'user' : 'environment'
    log('CAM', `Switching to ${next === 'user' ? 'front' : 'rear'} camera`)
    void startCamera(next, micOn)
  }

  const toggleMic = () => {
    const next = !micOn
    setMicOn(next)
    log('CAM', next ? 'Microphone requested' : 'Microphone disabled')
    if (cameraOn) void startCamera(facing, next)
  }

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !torchAvailable) return
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] } as MediaTrackConstraints)
      setTorchOn(!torchOn)
      log('CAM', `Flashlight ${!torchOn ? 'on' : 'off'}`)
    } catch (e) {
      log('ERROR', `Flashlight unavailable: ${String(e)}`)
      setTorchAvailable(false)
    }
  }

  const toggleFeedVisibility = () => {
    const next = !feedVisible
    setFeedVisible(next)
    if (next) {
      if (videoRef.current && canvasRef.current && cameraOn) engineRef.current?.start(videoRef.current, canvasRef.current)
      log('SYSTEM', 'Camera feed visible')
    } else {
      engineRef.current?.stop()
      log('SYSTEM', 'Camera shutter closed — inference paused')
    }
  }

  const snapshot = () => {
    const video = videoRef.current, overlay = canvasRef.current
    if (!video || !video.videoWidth) { log('ERROR', 'Snapshot failed — no active camera frame'); return }
    const out = document.createElement('canvas')
    out.width = video.videoWidth
    out.height = video.videoHeight
    const ctx = out.getContext('2d')!
    ctx.drawImage(video, 0, 0, out.width, out.height)
    if (feedVisible && overlay) ctx.drawImage(overlay, 0, 0, out.width, out.height)
    out.toBlob(blob => {
      if (!blob) { log('ERROR', 'Snapshot encoding failed'); return }
      const item: GalleryItem = {
        id: `snap-${Date.now()}`,
        type: 'image', blob, createdAt: Date.now(),
        name: `LIBRA-${new Date().toISOString().replace(/[:.]/g, '-')}.png`,
        size: blob.size
      }
      void saveMedia(item).then(() => { setGallery(g => [item, ...g]); log('SYSTEM', `Snapshot saved (${Math.round(blob.size / 1024)} KB)`) })
    }, 'image/png')
  }

  const startRecording = () => {
    const stream = streamRef.current
    if (!stream || !window.MediaRecorder) { log('ERROR', 'Recording not supported in this browser'); return }
    let mime = ''
    for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']) {
      if (MediaRecorder.isTypeSupported(m)) { mime = m; break }
    }
    try {
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      chunksRef.current = []
      rec.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime || 'video/webm' })
        if (blob.size > 0) {
          const item: GalleryItem = {
            id: `rec-${Date.now()}`, type: 'video', blob, createdAt: Date.now(),
            name: `LIBRA-REC-${new Date().toISOString().replace(/[:.]/g, '-')}.${mime.includes('mp4') ? 'mp4' : 'webm'}`,
            size: blob.size
          }
          void saveMedia(item).then(() => { setGallery(g => [item, ...g]); log('REC', `Recording saved (${Math.round(blob.size / 1024)} KB)`) })
        }
        setRecording(false)
        setRecordSeconds(0)
      }
      rec.start(1000)
      recorderRef.current = rec
      setRecording(true)
      setRecordSeconds(0)
      log('REC', `Recording started (${mime || 'browser default'}) — raw camera feed`)
    } catch (e) {
      log('ERROR', `Recording failed: ${String(e)}`)
    }
  }

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    log('REC', 'Recording stopped')
  }

  useEffect(() => {
    if (!recording) return
    const t = setInterval(() => setRecordSeconds(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [recording])

  const selected = useMemo(() => tracks.find(t => t.id === selectedId) || tracks[0], [tracks, selectedId])

  const headDirection = pose?.nose && pose.leftShoulder && pose.rightShoulder
    ? (() => {
        const mid = (pose.leftShoulder!.x + pose.rightShoulder!.x) / 2
        const d = pose.nose!.x - mid
        return Math.abs(d) < 12 ? 'Facing camera' : d < 0 ? 'Head turned left' : 'Head turned right'
      })()
    : 'Not supported by active model'

  const bodyPosition = pose?.leftShoulder && pose.leftHip
    ? (pose.leftShoulder.y < pose.leftHip.y ? 'Upright' : 'Unclear (landmarks unreliable)')
    : 'Not supported by active model'

  const removeMedia = async (id: string) => {
    await deleteMedia(id)
    setGallery(g => g.filter(x => x.id !== id))
    setPreview(null)
    log('SYSTEM', 'Media deleted from local gallery')
  }

  const downloadMedia = (item: GalleryItem) => {
    const url = URL.createObjectURL(item.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = item.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  const exportLogs = () => {
    const text = logs.map(l => `[${l.time}] [${l.tag}] ${l.message}`).join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `libra-vision-logs-${Date.now()}.txt`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  const clock = now.toLocaleTimeString('en-GB', { hour12: false })
  const dateLabel = now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()

  return (
    <div className="vision-shell">
      <header className="vision-header">
        <div className="vision-brand">
          <ShieldCheck size={22} color="var(--accent)" />
          <div>
            <div className="vision-brand-main">LIBRA TECK <span>/ PYTHON VISION</span></div>
            <div className="vision-brand-sub">REAL-TIME AI VISION ENGINE</div>
          </div>
        </div>
        <div className="vision-header-actions">
          <button className="vision-icon-btn" onClick={toggleMic} title={micOn ? 'Mute microphone' : 'Enable microphone'}>{micOn ? <Mic size={17} /> : <MicOff size={17} />}</button>
          <button className="vision-icon-btn" onClick={toggleFeedVisibility} title={feedVisible ? 'Hide camera feed' : 'Show camera feed'}>{feedVisible ? <Eye size={17} /> : <EyeOff size={17} />}</button>
          <button className={'vision-icon-btn' + (settingsOpen ? ' on' : '')} onClick={() => setSettingsOpen(s => !s)} title="Settings"><SettingsIcon size={17} /></button>
          <button className="vision-icon-btn" onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} title="Toggle theme">{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
          <div className="vision-clock"><span>{clock}</span><small>{dateLabel}</small></div>
        </div>
      </header>

      {settingsOpen && (
        <div className="vision-settings">
          <div className="vs-row">
            <label>Detection confidence <b>{Math.round(minScore * 100)}%</b></label>
            <input type="range" min="10" max="90" value={Math.round(minScore * 100)} onChange={e => setMinScore(Number(e.target.value) / 100)} />
          </div>
          <div className="vs-row">
            <label>Processing interval <b>{intervalMs} ms</b></label>
            <input type="range" min="60" max="400" step="10" value={intervalMs} onChange={e => setIntervalMs(Number(e.target.value))} />
          </div>
          <div className="vs-row vs-grid">
            <label>Focal length (px)<input type="number" min="1" placeholder="optional" value={calibration.focalLengthPx ?? ''} onChange={e => setCalibration(c => ({ ...c, focalLengthPx: e.target.value ? Number(e.target.value) : null }))} /></label>
            <label>Reference width (m)<input type="number" min="0.01" step="0.01" placeholder="optional" value={calibration.knownObjectWidthM ?? ''} onChange={e => setCalibration(c => ({ ...c, knownObjectWidthM: e.target.value ? Number(e.target.value) : null }))} /></label>
          </div>
          <p>Distance is shown only when both calibration values are supplied. Face detection never identifies people.</p>
        </div>
      )}

      <main className="vision-main">
        {tab === 'scan' && (
          <div className="vision-grid">
            <section className="v-panel camera-panel">
              <div className="v-panel-head">
                <span className="v-title"><span className={'live-dot ' + (cameraOn ? '' : 'off')} />LIVE CAMERA</span>
                <span className="v-meta">{resolution} · {facing === 'user' ? 'FRONT' : 'REAR'} · {backend.toUpperCase()}</span>
              </div>
              <div className="camera-stage" ref={stageRef} style={{ aspectRatio: `${frameSize.w} / ${frameSize.h}` }}>
                <video ref={videoRef} playsInline muted autoPlay className={feedVisible ? '' : 'hidden-feed'} />
                <canvas ref={canvasRef} className={feedVisible ? '' : 'hidden-feed'} />
                {!cameraOn && (
                  <div className="camera-placeholder">
                    {starting ? <Loader2 className="spin" size={30} /> : <AlertCircle size={30} />}
                    <strong>{starting ? 'INITIALIZING CAMERA…' : 'CAMERA OFFLINE'}</strong>
                    <span>{cameraErrorText || (status === 'loading' ? 'Loading AI model before camera start…' : 'Grant camera permission to begin real inference.')}</span>
                    {!starting && <button className="v-btn primary" onClick={() => void startCamera(facing, micOn)}>RETRY CAMERA</button>}
                  </div>
                )}
                {cameraOn && feedVisible && (
                  <>
                    <div className="cam-timestamp">{new Date().toLocaleString('en-GB', { hour12: false })}</div>
                    <div className="cam-crosshair" />
                    <div className="cam-corner tl" /><div className="cam-corner tr" /><div className="cam-corner bl" /><div className="cam-corner br" />
                    {recording && <div className="rec-badge"><span />REC {fmtTime(recordSeconds * 1000)}</div>}
                  </>
                )}
                {!feedVisible && <div className="shutter">CAMERA SHUTTER CLOSED — INFERENCE PAUSED</div>}
              </div>

              <div className="camera-controls">
                <button className="v-btn" onClick={switchCamera} disabled={!cameraOn}><SwitchCamera size={15} /> SWITCH</button>
                <button className="v-btn" onClick={snapshot} disabled={!cameraOn}><CameraIcon size={15} /> SNAPSHOT</button>
                {recording ? <button className="v-btn danger" onClick={stopRecording}><Square size={15} /> STOP {fmtTime(recordSeconds * 1000)}</button>
                  : <button className="v-btn" onClick={startRecording} disabled={!cameraOn}><Video size={15} /> RECORD</button>}
                <button className="v-btn" onClick={toggleTorch} disabled={!torchAvailable} title={torchAvailable ? 'Flashlight' : 'Flashlight not supported on this camera'}>FLASH {torchOn ? 'ON' : 'OFF'}</button>
                <button className="v-btn" onClick={() => stageRef.current?.requestFullscreen?.()} title="Full screen"><Maximize size={15} /></button>
              </div>
              {snapshotsHint()}
            </section>

            <section className="v-panel analysis-panel">
              <div className="v-panel-head">
                <span className="v-title">AI ANALYSIS</span>
                <span className="v-meta">{selected ? `ID #${String(selected.id).padStart(3, '0')}` : 'NO TARGET'}</span>
              </div>
              {!selected ? (
                <div className="empty-analysis">
                  <ScanLine size={34} />
                  <strong>AWAITING REAL DETECTION</strong>
                  <span>Analysis appears only when the model detects an object in the live camera feed.</span>
                </div>
              ) : (
                <div className="analysis-body">
                  <div className="analysis-heading">
                    <span className="target-kind">{selected.isPerson ? 'PERSON' : selected.label.toUpperCase()}</span>
                    <span className="target-id">#{String(selected.id).padStart(3, '0')}</span>
                  </div>
                  {selected.isPerson ? (
                    <>
                      <Field k="Detection" v={`Person (${selected.label})`} />
                      <Field k="Tracking ID" v={`#${String(selected.id).padStart(3, '0')} · ${selected.frames} frames`} />
                      <Field k="Estimated age group" v="Unavailable — no validated age model loaded" muted />
                      <Field k="Clothing color" v={selected.color} />
                      <Field k="Visible clothing" v={selected.clothing} />
                      <Field k="Head direction" v={headDirection} muted={headDirection.startsWith('Not supported')} />
                      <Field k="Body position" v={bodyPosition} muted={bodyPosition.startsWith('Not supported')} />
                      <Field k="Movement" v={`${selected.direction} · ${selected.speed.toFixed(1)} px/sample (relative)`} />
                      <Field k="Face region" v={faceBoxes.length ? `Detected — ${Math.round((faceBoxes[0].score || 0) * 100)}% (no identity recognition)` : 'No face region detected'} muted />
                      <Field k="Position in frame" v={selected.position} />
                      <Field k="Distance" v={selected.distance} warn={selected.distance.includes('CALIBRATION')} />
                      <Field k="Confidence" v={`${(selected.score * 100).toFixed(1)}%`} good />
                    </>
                  ) : (
                    <>
                      <Field k="Object" v={selected.label} />
                      <Field k="Category" v={selected.category} />
                      <Field k="Color" v={selected.color} />
                      <Field k="Approx. dimensions" v={`${Math.round(selected.bbox[2])} x ${Math.round(selected.bbox[3])} px${calibration.focalLengthPx ? ' · physical size requires calibration' : ''}`} />
                      <Field k="Tracking ID" v={`#${String(selected.id).padStart(3, '0')} · ${selected.frames} frames`} />
                      <Field k="Movement" v={`${selected.direction} · ${selected.speed.toFixed(1)} px/sample (relative)`} />
                      <Field k="Position" v={selected.position} />
                      <Field k="Distance" v={selected.distance} warn={selected.distance.includes('CALIBRATION')} />
                      <Field k="Confidence" v={`${(selected.score * 100).toFixed(1)}%`} good />
                    </>
                  )}
                  {tracks.length > 1 && (
                    <div className="track-chips">
                      {tracks.map(t => <button key={t.id} className={'chip ' + (t.id === selected.id ? 'active' : '')} onClick={() => setSelectedId(t.id)}>#{String(t.id).padStart(3, '0')} {t.label}</button>)}
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="v-stats">
              <StatCard label="SCANS" value={String(scans)} sub="real frames analyzed" />
              <StatCard label="TRACKING" value={String(tracks.length)} sub={`${engineStats?.uniquePersons || 0} persons observed`} />
              <StatCard label="FPS" value={String(fps)} sub={`${engineStats?.avgInferenceMs || 0} ms inference`} />
              <StatCard label="ENGINE STATUS" value={status.toUpperCase()} sub={backend} tone={status === 'active' ? 'good' : status === 'error' ? 'bad' : 'warn'} />
            </section>

            <section className="v-panel terminal-panel">
              <div className="v-panel-head">
                <span className="v-title">SYSTEM TERMINAL</span>
                <span className="v-meta">{logs.length} EVENTS</span>
              </div>
              <div className="terminal-body">
                {logs.slice(-10).map(l => <div key={l.id} className={'log-line tag-' + l.tag.toLowerCase()}><span className="log-time">[{l.time}]</span> <span className="log-tag">[{l.tag}]</span> {l.message}</div>)}
                {!logs.length && <div className="log-line">[BOOT] Libra Teck Vision Engine</div>}
              </div>
            </section>
          </div>
        )}

        {tab === 'gallery' && (
          <section className="v-panel gallery-panel">
            <div className="v-panel-head"><span className="v-title">GALLERY — REAL CAPTURES</span><span className="v-meta">{gallery.length} ITEMS · LOCAL ENCRYPTED-DEVICE STORAGE</span></div>
            {!gallery.length ? <div className="empty-analysis"><Images size={34} /><strong>NO CAPTURES YET</strong><span>Use SNAPSHOT or RECORD on the SCAN tab. Media is stored locally in this browser only.</span></div> : (
              <div className="gallery-grid">
                {gallery.map(item => (
                  <div className="gallery-card" key={item.id}>
                    <button className="thumb" onClick={() => setPreview(item)}><MediaThumb item={item} /></button>
                    <div className="gallery-meta">
                      <span>{new Date(item.createdAt).toLocaleString('en-GB', { hour12: false })}</span>
                      <small>{item.type.toUpperCase()} · {Math.round(item.size / 1024)} KB</small>
                    </div>
                    <div className="gallery-actions">
                      <button onClick={() => downloadMedia(item)} title="Download"><Download size={14} /></button>
                      <button onClick={() => void removeMedia(item.id)} title="Delete"><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'stats' && (
          <div className="stats-page">
            <div className="v-stats">
              <StatCard label="UNIQUE PERSONS" value={String(engineStats?.uniquePersons || 0)} sub="observed this session" />
              <StatCard label="UNIQUE OBJECTS" value={String(engineStats?.uniqueObjects || 0)} sub="observed this session" />
              <StatCard label="DETECTION EVENTS" value={String(engineStats?.detectionEvents || 0)} sub="new track assignments" />
              <StatCard label="AVG FPS" value={String(fps)} sub={`${engineStats?.avgInferenceMs || 0} ms per inference`} />
            </div>
            <section className="v-panel">
              <div className="v-panel-head"><span className="v-title">SESSION</span><span className="v-meta">LIVE MEASUREMENTS</span></div>
              <div className="kv-grid">
                <Field k="Session duration" v={fmtTime(sessionMs)} />
                <Field k="Inference backend" v={backend} />
                <Field k="Face model" v={engineStats?.faceOk ? 'Loaded' : 'Unavailable'} muted={!engineStats?.faceOk} />
                <Field k="Pose model" v={engineStats?.poseOk ? 'Loaded' : 'Unavailable'} muted={!engineStats?.poseOk} />
                <Field k="Confidence threshold" v={`${Math.round(minScore * 100)}%`} />
                <Field k="Processing interval" v={`${intervalMs} ms`} />
                <Field k="Camera resolution" v={resolution} />
                <Field k="Gallery items" v={`${gallery.length}`} />
              </div>
            </section>
            <section className="v-panel">
              <div className="v-panel-head"><span className="v-title">TRACKING HISTORY</span><span className="v-meta">{tracks.length} ACTIVE</span></div>
              {!tracks.length ? <div className="empty-analysis small"><ScanLine size={26} /><strong>NO ACTIVE TRACKS</strong></div> : (
                <div className="history-list">
                  {tracks.map(t => <div key={t.id} className="history-row"><span className="hid">#{String(t.id).padStart(3, '0')}</span><span>{t.label}</span><span>{t.position}</span><span>{t.direction}</span><span>{fmtTime(Date.now() - t.firstSeen)}</span><span>{Math.round(t.score * 100)}%</span></div>)}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'logs' && (
          <section className="v-panel logs-panel">
            <div className="v-panel-head">
              <span className="v-title">SYSTEM LOGS — ACTUAL EVENTS</span>
              <span className="v-meta"><button className="link-btn" onClick={exportLogs}>EXPORT</button><button className="link-btn danger" onClick={() => { void clearLogs(); setLogs([]); log('SYSTEM', 'Log buffer cleared') }}>CLEAR</button></span>
            </div>
            <div className="terminal-body tall">
              {logs.map(l => <div key={l.id} className={'log-line tag-' + l.tag.toLowerCase()}><span className="log-time">[{l.time}]</span> <span className="log-tag">[{l.tag}]</span> {l.message}</div>)}
              {!logs.length && <div className="log-line">[BOOT] Libra Teck Vision Engine</div>}
            </div>
          </section>
        )}
      </main>

      <nav className="vision-nav">
        {TABS.map(t => <button key={t.id} className={'vision-nav-btn ' + (tab === t.id ? 'active' : '')} onClick={() => setTab(t.id)}><t.icon size={17} /><span>{t.label}</span>{t.id === 'gallery' && gallery.length > 0 && <em>{gallery.length}</em>}</button>)}
      </nav>

      {preview && (
        <div className="modal-backdrop" onClick={() => setPreview(null)}>
          <div className="preview-modal" onClick={e => e.stopPropagation()}>
            <div className="v-panel-head"><span className="v-title">{preview.name}</span><button className="vision-icon-btn" onClick={() => setPreview(null)}>✕</button></div>
            <MediaThumb item={preview} />
            <div className="preview-actions">
              <button className="v-btn" onClick={() => downloadMedia(preview)}><Download size={14} /> DOWNLOAD</button>
              <button className="v-btn danger" onClick={() => void removeMedia(preview.id)}><Trash2 size={14} /> DELETE</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  function snapshotsHint() {
    return <div className="cam-hint"><ChevronRight size={12} /> Frames processed locally. No footage is uploaded. Detection boxes are drawn from real model output.</div>
  }
}

function Field({ k, v, muted, warn, good }: { k: string; v: string; muted?: boolean; warn?: boolean; good?: boolean }) {
  return <div className="a-field"><span className="a-key">{k}</span><span className={'a-val' + (muted ? ' muted' : '') + (warn ? ' warn' : '') + (good ? ' good' : '')}>{v}</span></div>
}

function StatCard({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'good' | 'bad' | 'warn' }) {
  return <div className={'stat-card ' + (tone || '')}><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-sub">{sub}</span></div>
}
