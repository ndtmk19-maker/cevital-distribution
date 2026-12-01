import { bestRoute, seaApproach } from './routing'
import { SCENARIO_BY_ID } from './scenarios'
import { DWELL_SECONDS, VEHICLE_TYPES } from './vehicles'

export interface ScenarioMetrics {
  distanceKm: number
  roadKm: number
  seaKm: number
  driveHours: number
  stops: number
  legs: number
  vehicles: number
  straightLineLegs: number
}

const cache = new Map<string, Promise<ScenarioMetrics>>()

/** Totals for scenario comparison, computed from the same geometry the engine uses. */
export function scenarioMetrics(id: string): Promise<ScenarioMetrics> {
  const hit = cache.get(id)
  if (hit) return hit
  const promise = (async () => {
    const scenario = SCENARIO_BY_ID[id]
    let roadKm = 0
    let seaKm = 0
    let hours = 0
    let legs = 0
    let straight = 0
    for (const v of scenario.vehicles) {
      for (const leg of v.legs) {
        const route = leg.mode === 'sea' ? seaApproach() : await bestRoute(leg.from, leg.to)
        const km = route.distance / 1000
        if (leg.mode === 'sea') seaKm += km
        else roadKm += km
        if (route.source === 'straight-line') straight++
        hours += km / VEHICLE_TYPES[leg.mode === 'sea' ? 'vessel' : v.type].speedKmh
        legs++
      }
      hours += ((v.legs.length - 1) * DWELL_SECONDS) / 3600
    }
    return {
      distanceKm: Math.round(roadKm + seaKm),
      roadKm: Math.round(roadKm),
      seaKm: Math.round(seaKm),
      driveHours: Math.round(hours * 10) / 10,
      stops: legs,
      legs,
      vehicles: scenario.vehicles.length,
      straightLineLegs: straight,
    }
  })()
  cache.set(id, promise)
  return promise
}
