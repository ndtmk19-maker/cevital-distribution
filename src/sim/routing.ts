import { nodePoint } from '../data/nodes'
import { greatCircle, type LonLat } from './geo'

export type RouteSource = 'osrm-precomputed' | 'osrm-live' | 'straight-line' | 'sea-illustrative'

export interface RouteOption {
  key: string
  label: string
  coords: LonLat[]
  /** Road distance in metres reported by the routing source (or geodesic for fallbacks). */
  distance: number
  source: RouteSource
  note: string
}

type RoadTable = Record<string, { d: number; t: number; c: LonLat[] }>
let roadsPromise: Promise<RoadTable> | null = null
let roadTable: RoadTable | null = null

export function loadRoads(): Promise<RoadTable> {
  roadsPromise ??= import('../data/roads.json').then((m) => {
    roadTable = m.default as unknown as RoadTable
    return roadTable
  })
  return roadsPromise
}

/** Synchronous lookup once roads are loaded: precomputed OSRM road, else a labelled straight line. */
export function routeSync(fromId: string, toId: string): RouteOption {
  const [a, b] = [fromId, toId].sort()
  const hit = roadTable?.[`${a}|${b}`]
  if (!hit) return straightLine(fromId, toId)
  const coords = a === fromId ? hit.c : [...hit.c].reverse()
  return {
    key: 'road-precomputed',
    label: 'Main road route',
    coords: [point(fromId), ...coords, point(toId)],
    distance: hit.d,
    source: 'osrm-precomputed',
    note: 'Precomputed with OSRM on OpenStreetMap roads, simplified to about 150 m.',
  }
}

const liveCache = new Map<string, RouteOption[]>()

const point = nodePoint

export function straightLine(fromId: string, toId: string): RouteOption {
  const a = point(fromId)
  const b = point(toId)
  const coords = greatCircle(a, b, 32)
  let distance = 0
  for (let i = 1; i < coords.length; i++) {
    const dx = (coords[i][0] - coords[i - 1][0]) * 111320 * Math.cos(((coords[i][1] + coords[i - 1][1]) / 2) * (Math.PI / 180))
    const dy = (coords[i][1] - coords[i - 1][1]) * 110540
    distance += Math.hypot(dx, dy)
  }
  return {
    key: 'straight',
    label: 'Straight line (reference only)',
    coords,
    distance,
    source: 'straight-line',
    note: 'Geodesic approximation. Does not follow roads.',
  }
}

async function precomputed(fromId: string, toId: string): Promise<RouteOption | null> {
  const roads = await loadRoads()
  const [a, b] = [fromId, toId].sort()
  const hit = roads[`${a}|${b}`]
  if (!hit) return null
  const coords = a === fromId ? hit.c : [...hit.c].reverse()
  return {
    key: 'road-precomputed',
    label: 'Main road route',
    coords: [point(fromId), ...coords, point(toId)],
    distance: hit.d,
    source: 'osrm-precomputed',
    note: 'Precomputed with OSRM on OpenStreetMap roads (Nov 2026), simplified to about 150 m.',
  }
}

async function live(fromId: string, toId: string): Promise<RouteOption[]> {
  const cacheKey = `${fromId}>${toId}`
  const cached = liveCache.get(cacheKey)
  if (cached) return cached
  const a = point(fromId)
  const b = point(toId)
  const url = `https://router.project-osrm.org/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson&alternatives=true`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    if (json.code !== 'Ok') throw new Error(json.code)
    const options: RouteOption[] = json.routes.map((r: { distance: number; geometry: { coordinates: LonLat[] } }, i: number) => ({
      key: `road-live-${i}`,
      label: i === 0 ? 'Fastest road route' : `Alternative road ${i}`,
      coords: [a, ...r.geometry.coordinates, b],
      distance: r.distance,
      source: 'osrm-live' as const,
      note: 'Computed live by the public OSRM demo server on OpenStreetMap roads.',
    }))
    liveCache.set(cacheKey, options)
    return options
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Road route options between two mapped locations. Order of preference: precomputed OSRM
 * geometry, live OSRM with alternatives, and finally a clearly labelled straight line.
 */
export async function routeOptions(fromId: string, toId: string, allowLive = true): Promise<{ options: RouteOption[]; warning?: string }> {
  const options: RouteOption[] = []
  let warning: string | undefined
  const base = await precomputed(fromId, toId)
  if (base) options.push(base)
  if (allowLive) {
    try {
      const alts = await live(fromId, toId)
      // Keep the precomputed main route and add live alternatives that differ by more than 3 km.
      for (const alt of alts) {
        if (base && Math.abs(alt.distance - base.distance) < 3000) continue
        options.push(alt)
      }
    } catch {
      if (!base) warning = 'Road routing is unreachable. Showing a straight line reference; distances are approximate.'
    }
  }
  options.push(straightLine(fromId, toId))
  return { options, warning }
}

/** Best road geometry for scripted scenarios; falls back to the straight line. */
export async function bestRoute(fromId: string, toId: string): Promise<RouteOption> {
  const base = await precomputed(fromId, toId)
  if (base) return base
  try {
    const alts = await live(fromId, toId)
    if (alts[0]) return alts[0]
  } catch {
    // fall through
  }
  return straightLine(fromId, toId)
}

/** Illustrative sea route through open water waypoints (lon, lat). */
export function seaRoute(waypoints: LonLat[], label = 'Sea route (illustrative)'): RouteOption {
  let distance = 0
  for (let i = 1; i < waypoints.length; i++) {
    const dx = (waypoints[i][0] - waypoints[i - 1][0]) * 111320 * Math.cos(waypoints[i][1] * (Math.PI / 180))
    const dy = (waypoints[i][1] - waypoints[i - 1][1]) * 110540
    distance += Math.hypot(dx, dy)
  }
  return { key: 'sea', label, coords: waypoints, distance, source: 'sea-illustrative', note: 'Illustrative track through open water. Not an AIS vessel track.' }
}

/** Illustrative inbound sea leg: offshore approach point to the port of Béjaïa. */
export function seaApproach(): RouteOption {
  const coords: LonLat[] = [
    [5.95, 37.55],
    [5.55, 37.2],
    [5.25, 36.9],
    [5.13, 36.775],
    point('port-bejaia'),
  ]
  let distance = 0
  for (let i = 1; i < coords.length; i++) {
    const dx = (coords[i][0] - coords[i - 1][0]) * 111320 * Math.cos(coords[i][1] * (Math.PI / 180))
    const dy = (coords[i][1] - coords[i - 1][1]) * 110540
    distance += Math.hypot(dx, dy)
  }
  return {
    key: 'sea',
    label: 'Sea approach (illustrative)',
    coords,
    distance,
    source: 'sea-illustrative',
    note: 'Illustrative approach track from open sea. Not an actual vessel track.',
  }
}
