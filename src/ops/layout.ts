import type { Site } from './catalog'

/** Geometry of the scaled warehouse model, shared by stock logic and the 3D twin. Metres. */
export const BAY_W = 2.8
export const LEVEL_H = 1.75
export const RACK_D = 1.2
export const AISLE = 3.4
export const FRONT = 16

export interface BinGeom {
  id: string
  zone: 'A' | 'C'
  rack: number
  bay: number
  level: number
  x: number
  y: number
  z: number
}

export function rackX(index: number) {
  return Math.floor(index / 2) * (2 * RACK_D + AISLE) + (index % 2) * RACK_D
}

export function siteBins(site: Site): BinGeom[] {
  const out: BinGeom[] = []
  const total = site.ambientRacks + site.coldRacks
  for (let r = 0; r < total; r++) {
    // Cold racks sit after an extra gap, inside the cold room.
    const zone: 'A' | 'C' = r < site.ambientRacks ? 'A' : 'C'
    const gap = zone === 'C' ? 4 : 0
    const x = rackX(r) + gap + RACK_D / 2
    const rackNo = zone === 'A' ? r + 1 : r - site.ambientRacks + 1
    for (let b = 0; b < site.bays; b++) {
      for (let l = 0; l < site.levels; l++) {
        out.push({
          id: `${site.code}-${zone}${String(rackNo).padStart(2, '0')}-${String(b + 1).padStart(2, '0')}-${l + 1}`,
          zone,
          rack: r,
          bay: b,
          level: l,
          x,
          y: l * LEVEL_H + 0.15,
          z: FRONT + b * BAY_W + BAY_W / 2,
        })
      }
    }
  }
  return out
}

export function siteSize(site: Site) {
  const total = site.ambientRacks + site.coldRacks
  const width = rackX(total - 1) + RACK_D + (site.coldRacks ? 4 : 0) + 6
  const length = FRONT + site.bays * BAY_W + 4
  return { width: Math.max(width, site.docks * 4.5 * 2 + 8), length }
}
