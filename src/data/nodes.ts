import { LOCATION_BY_ID } from './locations'
import { WILAYA_BY_CODE } from './wilayas'
import type { LonLat } from '../sim/geo'

/**
 * Routing nodes are either mapped locations (facility ids) or customer cities
 * ("city-<wilaya code>", placed on the wilaya capital) or "sea".
 */
export function nodePoint(id: string): LonLat {
  if (id.startsWith('city-')) {
    const w = WILAYA_BY_CODE[Number(id.slice(5))]
    return [w.longitude, w.latitude]
  }
  const l = LOCATION_BY_ID[id]
  return l ? [l.coordinates.longitude, l.coordinates.latitude] : [0, 0]
}

export function nodeName(id: string): string {
  if (id === 'sea') return 'Mediterranean approach'
  if (id.startsWith('city-')) return WILAYA_BY_CODE[Number(id.slice(5))]?.capital ?? id
  return LOCATION_BY_ID[id]?.name ?? id
}

export function nodeWilaya(id: string): number | null {
  if (id.startsWith('city-')) return Number(id.slice(5))
  return LOCATION_BY_ID[id]?.wilayaCode ?? null
}
