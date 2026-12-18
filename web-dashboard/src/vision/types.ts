export type LogLevel = 'BOOT' | 'CAM' | 'AI' | 'SCAN' | 'DETECT' | 'TRACK' | 'ANALYSIS' | 'REC' | 'ERROR' | 'SYSTEM'

export interface LogEntry {
  id: number
  time: string
  tag: LogLevel
  message: string
}

export interface Point { x: number; y: number }

export interface FaceBox { x: number; y: number; w: number; h: number; score: number }

export interface PoseLite {
  leftShoulder?: Point
  rightShoulder?: Point
  nose?: Point
  leftHip?: Point
  rightHip?: Point
  leftWrist?: Point
  rightWrist?: Point
}

export interface Track {
  id: number
  label: string
  category: string
  score: number
  bbox: [number, number, number, number] // x, y, w, h in pixels
  center: Point
  prevCenter: Point | null
  direction: string
  speed: number          // px per sample, relative estimate
  stationary: boolean
  firstSeen: number
  lastSeen: number
  frames: number
  color: string
  clothing: string
  position: string
  distance: string
  isPerson: boolean
  face?: { x: number; y: number; w: number; h: number; score: number }
  poseLandmarks?: Point[]
  history: Point[]
}

export interface AnalysisResult {
  tracks: Track[]
  faceBoxes: FaceBox[]
  pose?: PoseLite
  scans: number
  fps: number
  trackedCount: number
  uniquePersons: number
  uniqueObjects: number
  detectionEvents: number
  engineStatus: 'idle' | 'loading' | 'active' | 'degraded' | 'error'
  backend: string
}

export interface GalleryItem {
  id: string
  type: 'image' | 'video'
  blob: Blob
  createdAt: number
  name: string
  size: number
}

export interface Calibration {
  focalLengthPx: number | null
  knownObjectWidthM: number | null
}
