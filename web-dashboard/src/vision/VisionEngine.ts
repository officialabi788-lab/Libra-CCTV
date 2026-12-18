import * as tf from '@tensorflow/tfjs'
import * as cocoSsd from '@tensorflow-models/coco-ssd'
import { FilesetResolver, FaceDetector, PoseLandmarker } from '@mediapipe/tasks-vision'
import { clothingDescription, zoneLabel } from './colorAnalysis'
import type { Calibration, FaceBox, LogLevel, Point, PoseLite, Track } from './types'

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
const POSE_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

const PERSON_CLASSES = new Set(['person'])
const CATEGORY_MAP: Record<string, string> = {
  person: 'Human', car: 'Vehicle', bus: 'Vehicle', truck: 'Vehicle', motorcycle: 'Vehicle', bicycle: 'Vehicle',
  dog: 'Animal', cat: 'Animal', bird: 'Animal', bottle: 'Container', chair: 'Furniture', laptop: 'Electronics',
  'cell phone': 'Electronics', cup: 'Container', backpack: 'Accessory', handbag: 'Accessory', laptop_computer: 'Electronics'
}

export interface EngineCallbacks {
  onLog: (tag: LogLevel, message: string) => void
  onStatus: (status: 'idle' | 'loading' | 'active' | 'degraded' | 'error', backend: string) => void
  onFrame: (tracks: Track[], scans: number, fps: number, faceBoxes: FaceBox[], pose?: PoseLite) => void
}

function iou(a: [number, number, number, number], b: [number, number, number, number]): number {
  const [ax, ay, aw, ah] = a, [bx, by, bw, bh] = b
  const x1 = Math.max(ax, bx), y1 = Math.max(ay, by)
  const x2 = Math.min(ax + aw, bx + bw), y2 = Math.min(ay + ah, by + bh)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const union = aw * ah + bw * bh - inter
  return union > 0 ? inter / union : 0
}

export class VisionEngine {
  private detector: cocoSsd.ObjectDetection | null = null
  private faceDetector: FaceDetector | null = null
  private poseLandmarker: PoseLandmarker | null = null
  private backend = 'initializing'
  private running = false
  private raf = 0
  private tracks: Map<number, Track> = new Map()
  private nextId = 1
  private scans = 0
  private fps = 0
  private frameTimes: number[] = []
  private lastInference = 0
  private lastUiUpdate = 0
  private lastSample = 0
  private sampleCenters = new Map<number, Point>()
  private lastColorSample = 0
  private lastFaceSample = 0
  private minScore = 0.45
  private inferenceTimes: number[] = []
  private video: HTMLVideoElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private calibration: Calibration = { focalLengthPx: null, knownObjectWidthM: null }
  private uniquePersons = 0
  private uniqueObjects = 0
  private detectionEvents = 0
  private seenClasses = new Set<string>()
  private lastFaceBoxes: FaceBox[] = []
  private lastPose: PoseLite | undefined
  private faceOk = false
  private poseOk = false
  private inferenceIntervalMs = 110

  constructor(private cb: EngineCallbacks) {}

  setCalibration(c: Calibration) { this.calibration = c }

  /** Detection confidence gate (0..1), driven by real settings UI. */
  setMinScore(score: number) { this.minScore = Math.max(0.1, Math.min(0.95, score)) }

  /** Adaptive processing interval in milliseconds. */
  setInferenceInterval(ms: number) { this.inferenceIntervalMs = Math.max(60, Math.min(400, ms)) }

  async load(): Promise<void> {
    this.cb.onLog('BOOT', 'Libra Teck Vision Engine')
    this.cb.onStatus('loading', 'initializing')
    try {
      // Prefer WebGL, fall back honestly if unsupported
      try {
        await tf.setBackend('webgl')
        await tf.ready()
        this.backend = tf.getBackend()
        this.cb.onLog('AI', `WebGL backend active (${this.backend})`)
      } catch (e) {
        this.backend = tf.getBackend() || 'cpu'
        this.cb.onLog('ERROR', `WebGL unavailable, using ${this.backend}: ${String(e)}`)
        this.cb.onStatus('degraded', this.backend)
      }

      this.cb.onLog('AI', 'Loading detection model (COCO-SSD / MobileNet)')
      try {
        this.detector = await cocoSsd.load({ base: 'lite_mobilenet_v2' })
      } catch (e) {
        this.cb.onLog('AI', 'Lite model failed, retrying standard MobileNet')
        this.detector = await cocoSsd.load({ base: 'mobilenet_v2' })
      }
      this.cb.onLog('AI', 'Detection model loaded')

      // Auxiliary MediaPipe models are optional; never fake their results if unavailable.
      try {
        const fileset = await FilesetResolver.forVisionTasks(WASM_BASE)

        this.cb.onLog('AI', 'Loading face detector')
        for (const delegate of ['GPU', 'CPU'] as const) {
          try {
            this.faceDetector = await FaceDetector.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: FACE_MODEL, delegate },
              runningMode: 'VIDEO',
              minDetectionConfidence: 0.5
            })
            this.faceOk = true
            this.cb.onLog('AI', `Face detector loaded (${delegate})`)
            break
          } catch (e) {
            this.cb.onLog('ERROR', `Face detector ${delegate} failed: ${String(e)}`)
          }
        }

        this.cb.onLog('AI', 'Loading pose landmarks')
        for (const delegate of ['GPU', 'CPU'] as const) {
          try {
            this.poseLandmarker = await PoseLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: POSE_MODEL, delegate },
              runningMode: 'VIDEO',
              numPoses: 1
            })
            this.poseOk = true
            this.cb.onLog('AI', `Pose landmarks loaded (${delegate})`)
            break
          } catch (e) {
            this.cb.onLog('ERROR', `Pose landmarker ${delegate} failed: ${String(e)}`)
          }
        }
      } catch (e) {
        this.cb.onLog('ERROR', `Auxiliary models unavailable: ${String(e)}`)
      }

      this.cb.onStatus(this.faceOk && this.poseOk ? 'active' : 'degraded', this.backend)
    } catch (e) {
      this.cb.onLog('ERROR', `Engine failed to load: ${String(e)}`)
      this.cb.onStatus('error', this.backend)
      throw e
    }
  }

  start(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
    this.video = video
    this.canvas = canvas
    this.running = true
    this.cb.onLog('CAM', 'Camera stream attached to vision engine')
    this.loop(performance.now())
  }

  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.cb.onLog('CAM', 'Vision loop stopped')
  }

  dispose() {
    this.stop()
    try { this.detector?.dispose?.() } catch { /* noop */ }
    try { this.faceDetector?.close?.() } catch { /* noop */ }
    try { this.poseLandmarker?.close?.() } catch { /* noop */ }
    try { tf.disposeVariables() } catch { /* noop */ }
  }

  getStats() {
    return {
      scans: this.scans, fps: this.fps, active: this.tracks.size,
      uniquePersons: this.uniquePersons, uniqueObjects: this.uniqueObjects,
      detectionEvents: this.detectionEvents, backend: this.backend,
      faceOk: this.faceOk, poseOk: this.poseOk,
      avgInferenceMs: this.inferenceTimes.length
        ? Math.round(this.inferenceTimes.reduce((a, b) => a + b, 0) / this.inferenceTimes.length)
        : 0,
      minScore: this.minScore,
      intervalMs: this.inferenceIntervalMs
    }
  }

  getTracks(): Track[] { return Array.from(this.tracks.values()) }

  private loop = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.loop)
    const video = this.video, canvas = this.canvas
    if (!video || !canvas) return
    if (video.readyState < 2 || video.videoWidth === 0) return

    this.frameTimes.push(now)
    if (this.frameTimes.length > 40) this.frameTimes.shift()
    if (this.frameTimes.length > 2) {
      const dt = this.frameTimes[this.frameTimes.length - 1] - this.frameTimes[0]
      this.fps = dt > 0 ? Math.round(((this.frameTimes.length - 1) * 1000) / dt) : 0
    }

    // Sync canvas to real video frame dimensions (adaptive resolution)
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      this.cb.onLog('CAM', `Analysis resolution ${video.videoWidth}x${video.videoHeight}`)
    }

    if (now - this.lastInference >= this.inferenceIntervalMs) {
      this.lastInference = now
      void this.infer(now)
    }
    this.draw()
    // Throttle React state updates; drawing itself stays at display rate.
    if (now - this.lastUiUpdate > 120) {
      this.lastUiUpdate = now
      this.cb.onFrame(this.getTracks(), this.scans, this.fps, this.lastFaceBoxes, this.lastPose)
    }
  }

  private async infer(now: number) {
    const video = this.video!
    if (!this.detector) return
    const t0 = performance.now()
    try {
      const predictions = await this.detector.detect(video)
      const inferenceMs = performance.now() - t0
      this.inferenceTimes.push(inferenceMs)
      if (this.inferenceTimes.length > 30) this.inferenceTimes.shift()
      this.scans++
      if (this.scans <= 3 || this.scans % 25 === 0) this.cb.onLog('SCAN', `Frame analyzed — ${predictions.length} candidate(s), ${Math.round(inferenceMs)} ms`)

      const w = video.videoWidth, h = video.videoHeight
      const detected: { label: string; bbox: [number, number, number, number]; score: number; isPerson: boolean }[] = predictions
        .filter(p => p.score >= this.minScore)
        .map(p => ({
          label: p.class,
          bbox: [p.bbox[0], p.bbox[1], p.bbox[2], p.bbox[3]],
          score: p.score,
          isPerson: PERSON_CLASSES.has(p.class)
        }))

      // Face + pose inference (real auxiliary models)
      if (this.faceDetector && now - this.lastFaceSample > 100) {
        this.lastFaceSample = now
        try {
          const res = this.faceDetector.detectForVideo(video, now)
          this.lastFaceBoxes = (res.detections || []).map(d => ({
            x: d.boundingBox?.originX ?? 0, y: d.boundingBox?.originY ?? 0,
            w: d.boundingBox?.width ?? 0, h: d.boundingBox?.height ?? 0,
            score: d.categories?.[0]?.score ?? 0
          }))
        } catch { /* keep previous results; never fabricate boxes */ }
      }
      if (this.poseLandmarker) {
        try {
          const res = this.poseLandmarker.detectForVideo(video, now)
          const lm = res.landmarks?.[0]
          if (lm) this.lastPose = {
            nose: { x: lm[0].x * w, y: lm[0].y * h },
            leftShoulder: { x: lm[11].x * w, y: lm[11].y * h },
            rightShoulder: { x: lm[12].x * w, y: lm[12].y * h },
            leftHip: { x: lm[23].x * w, y: lm[23].y * h },
            rightHip: { x: lm[24].x * w, y: lm[24].y * h },
            leftWrist: { x: lm[15].x * w, y: lm[15].y * h },
            rightWrist: { x: lm[16].x * w, y: lm[16].y * h }
          }
          else this.lastPose = undefined
        } catch { this.lastPose = undefined }
      }

      // Track update
      const activeIds = new Set<number>()
      for (const d of detected) {
        const center: Point = { x: d.bbox[0] + d.bbox[2] / 2, y: d.bbox[1] + d.bbox[3] / 2 }
        let match: Track | null = null
        let bestIou = 0.22
        for (const t of this.tracks.values()) {
          if (t.label !== d.label) continue
          const score = iou(t.bbox, d.bbox)
          if (score > bestIou) { bestIou = score; match = t }
        }
        const isNew = !match
        if (isNew) {
          const id = this.nextId++
          match = {
            id, label: d.label, category: CATEGORY_MAP[d.label] || 'Object', score: d.score,
            bbox: d.bbox, center, prevCenter: null, direction: 'Stationary', speed: 0,
            stationary: true, firstSeen: now, lastSeen: now, frames: 1,
            color: 'Unknown', clothing: 'Analyzing…', position: zoneLabel(center, w, h),
            distance: 'CALIBRATION REQUIRED', isPerson: d.isPerson, history: [center]
          }
          this.tracks.set(id, match)
          if (d.isPerson) this.uniquePersons++; else { this.uniqueObjects++; this.seenClasses.add(d.label) }
          this.detectionEvents++
          this.cb.onLog('DETECT', `${d.label.toUpperCase()} detected (${(d.score * 100).toFixed(0)}%)`)
          this.cb.onLog('TRACK', `Tracking ID #${String(id).padStart(3, '0')} assigned`)
        } else if (match) {
          const existing = match
          existing.prevCenter = { ...existing.center }
          existing.bbox = d.bbox
          existing.center = center
          existing.score = d.score
          existing.lastSeen = now
          existing.frames++
          existing.position = zoneLabel(center, w, h)
          existing.history.push(center)
          if (existing.history.length > 30) existing.history.shift()
        }
        if (!match) continue
        const track: Track = match
        activeIds.add(track.id)

        // Movement analysis over a real ~400ms interval (not per-frame jitter)
        if (now - this.lastSample > 400) {
          const prev = this.sampleCenters.get(track.id) || track.prevCenter
          if (prev) {
            const dx = center.x - prev.x
            const dy = center.y - prev.y
            const mag = Math.hypot(dx, dy)
            track.speed = mag
            track.stationary = mag < 6
            if (mag < 6) track.direction = 'Stationary'
            else if (Math.abs(dx) > Math.abs(dy)) track.direction = dx > 0 ? 'Moving right' : 'Moving left'
            else track.direction = dy > 0 ? 'Moving down' : 'Moving up'
          }
          this.sampleCenters.set(track.id, center)
        }

        // Attach face box to nearest person track (no identity recognition)
        if (d.isPerson) {
          const face = this.lastFaceBoxes.find(f =>
            f.x + f.w / 2 >= d.bbox[0] && f.x + f.w / 2 <= d.bbox[0] + d.bbox[2] &&
            f.y + f.h / 2 >= d.bbox[1] && f.y + f.h / 2 <= d.bbox[1] + d.bbox[3]
          )
          track.face = face
        }
      }
      this.lastSample = now

      // Remove stale tracks (exit events)
      for (const [id, t] of this.tracks.entries()) {
        if (!activeIds.has(id) && now - t.lastSeen > 1500) {
          this.tracks.delete(id)
          this.sampleCenters.delete(id)
          this.cb.onLog('TRACK', `Tracking ID #${String(id).padStart(3, '0')} exited frame`)
        }
      }

      // Color / clothing analysis from the actual rendered frame (throttled)
      if (this.canvas && now - this.lastColorSample > 900) {
        this.lastColorSample = now
        let processed = 0
        for (const t of this.tracks.values()) {
          const r = clothingDescription(this.canvas, t.bbox)
          if (r.color !== 'Unknown') { t.color = r.color; t.clothing = r.clothing; processed++ }
        }
        if (processed > 0) this.cb.onLog('ANALYSIS', `Object attributes processed (${processed})`)
      }

      // Distance estimation only with real calibration
      for (const t of this.tracks.values()) {
        const { focalLengthPx, knownObjectWidthM } = this.calibration
        if (focalLengthPx && knownObjectWidthM && t.bbox[2] > 4) {
          const dist = (knownObjectWidthM * focalLengthPx) / t.bbox[2]
          const reliable = dist > 0.2 && dist < 100
          t.distance = reliable ? `${dist.toFixed(1)} m (calibrated)` : 'CALIBRATION REQUIRED'
        } else {
          t.distance = 'CALIBRATION REQUIRED'
        }
      }
    } catch (e) {
      this.cb.onLog('ERROR', `Inference error: ${String(e)}`)
    }
  }

  private draw() {
    const canvas = this.canvas, video = this.video
    if (!canvas || !video) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width, h = canvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.lineWidth = Math.max(2, Math.round(w / 400))
    ctx.font = `${Math.max(12, Math.round(w / 80))}px monospace`

    for (const t of this.tracks.values()) {
      const [x, y, bw, bh] = t.bbox
      const color = t.isPerson ? '#2dd4ff' : t.category === 'Vehicle' ? '#f5c451' : '#3ddc97'
      ctx.strokeStyle = color
      ctx.strokeRect(x, y, bw, bh)
      // corner ticks
      const c = Math.min(bw, bh) * 0.18
      ctx.beginPath()
      ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y)
      ctx.moveTo(x + bw - c, y); ctx.lineTo(x + bw, y); ctx.lineTo(x + bw, y + c)
      ctx.moveTo(x, y + bh - c); ctx.lineTo(x, y + bh); ctx.lineTo(x + c, y + bh)
      ctx.moveTo(x + bw - c, y + bh); ctx.lineTo(x + bw, y + bh); ctx.lineTo(x + bw, y + bh - c)
      ctx.stroke()

      const label = `#${String(t.id).padStart(3, '0')} ${t.label.toUpperCase()} ${(t.score * 100).toFixed(0)}%`
      const tw = ctx.measureText(label).width
      const ly = y > 24 ? y - 4 : y + bh + 2
      ctx.fillStyle = color
      ctx.fillRect(x, ly - 16, tw + 10, 18)
      ctx.fillStyle = '#041018'
      ctx.fillText(label, x + 5, ly - 3)

      // movement trail
      if (t.history.length > 1) {
        ctx.strokeStyle = color + '88'
        ctx.beginPath()
        t.history.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y) })
        ctx.stroke()
      }
    }

    // Face rectangles (no identity recognition)
    for (const f of this.lastFaceBoxes) {
      ctx.strokeStyle = '#ff5f6d'
      ctx.setLineDash([6, 4])
      ctx.strokeRect(f.x, f.y, f.w, f.h)
      ctx.setLineDash([])
      ctx.fillStyle = '#ff5f6d'
      ctx.fillText(`FACE ${(f.score * 100).toFixed(0)}%`, f.x, Math.max(12, f.y - 4))
    }

    // Pose landmarks (skeleton)
    if (this.lastPose) {
      const p = this.lastPose
      const pairs: [Point | undefined, Point | undefined][] = [
        [p.leftShoulder, p.rightShoulder], [p.leftShoulder, p.leftHip], [p.rightShoulder, p.rightHip],
        [p.leftHip, p.rightHip], [p.leftShoulder, p.leftWrist], [p.rightShoulder, p.rightWrist],
        [p.nose, p.leftShoulder], [p.nose, p.rightShoulder]
      ]
      ctx.strokeStyle = '#3ddc97'
      ctx.lineWidth = 2
      for (const [a, b] of pairs) {
        if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke() }
      }
    }
  }
}
