import type { Point } from './types'

export interface ColorResult { name: string; confidence: number; rgb: [number, number, number] }

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return [h, max === 0 ? 0 : d / max, max]
}

function classify(rgb: [number, number, number]): string {
  const [h, s, v] = rgbToHsv(...rgb)
  if (v < 0.16) return 'Black'
  if (s < 0.14 && v > 0.82) return 'White'
  if (s < 0.14) return 'Gray'
  if (v < 0.35 && s > 0.25) return 'Dark ' + classifyHue(h)
  if (h < 15 || h >= 345) return 'Red'
  if (h < 45) return s < 0.35 ? 'Brown' : 'Orange'
  if (h < 70) return 'Yellow'
  if (h < 160) return 'Green'
  if (h < 200) return 'Cyan'
  if (h < 255) return 'Blue'
  if (h < 290) return 'Purple'
  if (h < 345) return 'Pink'
  return 'Unknown'
}

function classifyHue(h: number): string {
  if (h < 15 || h >= 345) return 'red'
  if (h < 45) return 'orange/brown'
  if (h < 70) return 'yellow'
  if (h < 160) return 'green'
  if (h < 255) return 'blue'
  if (h < 345) return 'purple'
  return 'unknown'
}

/** Samples the dominant color inside a normalized box region of the given canvas. */
export function dominantColor(
  canvas: HTMLCanvasElement,
  region: { x: number; y: number; w: number; h: number },
  sampleStep = 5
): ColorResult | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const x0 = Math.max(0, Math.floor(region.x))
  const y0 = Math.max(0, Math.floor(region.y))
  const x1 = Math.min(canvas.width, Math.ceil(region.x + region.w))
  const y1 = Math.min(canvas.height, Math.ceil(region.y + region.h))
  const w = x1 - x0, h = y1 - y0
  if (w < 8 || h < 8) return null

  let data: ImageData
  try { data = ctx.getImageData(x0, y0, w, h) } catch { return null }
  const counts = new Map<string, { n: number; r: number; g: number; b: number }>()
  let total = 0
  for (let y = 0; y < h; y += sampleStep) {
    for (let x = 0; x < w; x += sampleStep) {
      const i = (y * w + x) * 4
      const a = data.data[i + 3]
      if (a < 128) continue
      const rgb: [number, number, number] = [data.data[i], data.data[i + 1], data.data[i + 2]]
      const name = classify(rgb)
      const cur = counts.get(name) || { n: 0, r: 0, g: 0, b: 0 }
      cur.n++; cur.r += rgb[0]; cur.g += rgb[1]; cur.b += rgb[2]
      counts.set(name, cur)
      total++
    }
  }
  if (total === 0) return null
  let bestName = '', best = { n: 0, r: 0, g: 0, b: 0 }
  counts.forEach((v, k) => { if (v.n > best.n) { best = v; bestName = k } })
  const confidence = best.n / total
  // Reject highly ambiguous samples
  if (confidence < 0.3) return null
  return {
    name: bestName,
    confidence,
    rgb: [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)]
  }
}

export function clothingDescription(
  canvas: HTMLCanvasElement,
  bbox: [number, number, number, number]
): { clothing: string; color: string } {
  const [x, y, w, h] = bbox
  const upper = dominantColor(canvas, { x: x + w * 0.2, y: y + h * 0.12, w: w * 0.6, h: h * 0.32 }, 4)
  const lower = dominantColor(canvas, { x: x + w * 0.22, y: y + h * 0.55, w: w * 0.56, h: h * 0.35 }, 4)
  const overall = dominantColor(canvas, { x: x + w * 0.15, y: y + h * 0.1, w: w * 0.7, h: h * 0.8 }, 5)
  const color = overall?.name || 'Unknown'
  let clothing = 'Clothing not discernible'
  if (upper && lower) clothing = `${upper.name.toLowerCase()} upper / ${lower.name.toLowerCase()} lower`
  else if (upper) clothing = `${upper.name.toLowerCase()} upper garment`
  else if (overall) clothing = `${overall.name.toLowerCase()} clothing`
  return { clothing, color }
}

export function zoneLabel(center: Point, width: number, height: number): string {
  const nx = center.x / width, ny = center.y / height
  const col = nx < 0.33 ? 'Left' : nx > 0.67 ? 'Right' : 'Center'
  const row = ny < 0.33 ? 'Upper' : ny > 0.67 ? 'Lower' : 'Middle'
  return `${row} ${col}`
}
