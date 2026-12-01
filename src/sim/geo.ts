export type LonLat = [number, number]

const R = 6371008.8
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

export function haversine(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1])
  const dLon = rad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Initial bearing in degrees clockwise from north. */
export function bearing(a: LonLat, b: LonLat): number {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]))
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]))
  return (deg(Math.atan2(y, x)) + 360) % 360
}

/** Densified great circle, used only for sea legs and the straight line reference option. */
export function greatCircle(a: LonLat, b: LonLat, steps = 48): LonLat[] {
  const out: LonLat[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

export class Polyline {
  readonly coords: LonLat[]
  readonly cumulative: number[]
  readonly length: number

  constructor(coords: LonLat[]) {
    this.coords = coords
    this.cumulative = [0]
    for (let i = 1; i < coords.length; i++) {
      this.cumulative.push(this.cumulative[i - 1] + haversine(coords[i - 1], coords[i]))
    }
    this.length = this.cumulative[this.cumulative.length - 1] || 0
  }

  /** Position at a distance in metres along the line, clamped to its ends. */
  at(distance: number): LonLat {
    const d = Math.max(0, Math.min(this.length, distance))
    let lo = 0
    let hi = this.cumulative.length - 1
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1
      if (this.cumulative[mid] <= d) lo = mid
      else hi = mid
    }
    const seg = this.cumulative[hi] - this.cumulative[lo]
    const t = seg > 0 ? (d - this.cumulative[lo]) / seg : 0
    const a = this.coords[lo]
    const b = this.coords[hi] ?? a
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }

  /** Heading smoothed over a short window so the vehicle does not snap at every vertex. */
  headingAt(distance: number, window = 220): number {
    const a = this.at(distance - window * 0.3)
    const b = this.at(distance + window)
    if (a[0] === b[0] && a[1] === b[1]) return 0
    return bearing(a, b)
  }
}
