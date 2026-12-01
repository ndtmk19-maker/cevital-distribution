import type { Category } from '../data/types'

const cache = new Map<string, HTMLCanvasElement>()

/** Distinct shape per category so markers stay readable for colour blind viewers. */
function shapePath(ctx: CanvasRenderingContext2D, category: Category, cx: number, cy: number, r: number) {
  ctx.beginPath()
  switch (category) {
    case 'port': // circle
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      break
    case 'factory': // rounded square
      ctx.roundRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8, r * 0.35)
      break
    case 'platform': // diamond
      ctx.moveTo(cx, cy - r * 1.15)
      ctx.lineTo(cx + r * 1.15, cy)
      ctx.lineTo(cx, cy + r * 1.15)
      ctx.lineTo(cx - r * 1.15, cy)
      ctx.closePath()
      break
    case 'warehouse': // hexagon
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6
        const x = cx + Math.cos(a) * r * 1.05
        const y = cy + Math.sin(a) * r * 1.05
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      break
    case 'store': // triangle
      ctx.moveTo(cx, cy - r * 1.1)
      ctx.lineTo(cx + r * 1.1, cy + r * 0.85)
      ctx.lineTo(cx - r * 1.1, cy + r * 0.85)
      ctx.closePath()
      break
    default: // small square
      ctx.rect(cx - r * 0.7, cy - r * 0.7, r * 1.4, r * 1.4)
  }
}

export function markerIcon(category: Category, color: string, state: 'default' | 'selected' | 'dim' = 'default'): HTMLCanvasElement {
  const key = `${category}|${color}|${state}`
  const hit = cache.get(key)
  if (hit) return hit
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  const r = state === 'selected' ? 17 : 14
  ctx.globalAlpha = state === 'dim' ? 0.35 : 1
  // soft halo
  ctx.shadowColor = color
  ctx.shadowBlur = state === 'selected' ? 18 : 8
  shapePath(ctx, category, c, c, r)
  ctx.fillStyle = 'rgba(16,18,20,0.92)'
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.lineWidth = state === 'selected' ? 4 : 3
  ctx.strokeStyle = color
  ctx.stroke()
  shapePath(ctx, category, c, c, r * 0.42)
  ctx.fillStyle = color
  ctx.fill()
  cache.set(key, canvas)
  return canvas
}

export function dotIcon(color: string, radius = 5, ring = 'rgba(0,0,0,0.6)'): HTMLCanvasElement {
  const key = `dot|${color}|${radius}|${ring}`
  const hit = cache.get(key)
  if (hit) return hit
  const size = radius * 2 + 8
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = ring
  ctx.stroke()
  cache.set(key, canvas)
  return canvas
}

export function chevronIcon(color: string): HTMLCanvasElement {
  const key = `chev|${color}`
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 24
  canvas.height = 24
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.moveTo(6, 17)
  ctx.lineTo(12, 7)
  ctx.lineTo(18, 17)
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.stroke()
  cache.set(key, canvas)
  return canvas
}

export function ringIcon(color: string): HTMLCanvasElement {
  const key = `ring|${color}`
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(64, 64, 58, 0, Math.PI * 2)
  ctx.lineWidth = 4
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(64, 64, 40, 0, Math.PI * 2)
  ctx.lineWidth = 2
  ctx.globalAlpha = 0.5
  ctx.stroke()
  cache.set(key, canvas)
  return canvas
}

export function vesselIcon(color: string): HTMLCanvasElement {
  const key = `vessel|${color}`
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 48
  const ctx = canvas.getContext('2d')!
  // hull pointing up; rotated on the globe by heading
  ctx.beginPath()
  ctx.moveTo(24, 4)
  ctx.quadraticCurveTo(34, 14, 33, 40)
  ctx.lineTo(15, 40)
  ctx.quadraticCurveTo(14, 14, 24, 4)
  ctx.closePath()
  ctx.fillStyle = 'rgba(16,18,20,0.95)'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = color
  ctx.fillRect(20, 24, 8, 10)
  cache.set(key, canvas)
  return canvas
}
