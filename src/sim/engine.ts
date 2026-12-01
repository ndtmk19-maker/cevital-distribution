import { create } from 'zustand'
import { nodeName } from '../data/nodes'
import { Polyline, type LonLat } from './geo'
import { bestRoute, seaApproach, type RouteOption } from './routing'
import { SCENARIO_BY_ID, type ScenarioLeg } from './scenarios'
import { DWELL_SECONDS, VEHICLE_TYPES, type VehicleType } from './vehicles'

export type LegStatus = 'pending' | 'active' | 'completed'
export type VehicleStatus = 'queued' | 'en-route' | 'arrived' | 'unloading' | 'delayed' | 'completed'
export type SimState = 'idle' | 'ready' | 'running' | 'paused' | 'awaiting' | 'completed'
/** scenario and manual vehicles belong to the Network tab; ops vehicles belong to ERP/WMS/TMS shipments and vessels. */
export type VehicleKind = 'scenario' | 'manual' | 'ops'

export interface SimLeg extends ScenarioLeg {
  fromName: string
  toName: string
  route: RouteOption
  line: Polyline
  status: LegStatus
}

interface SimVehicle {
  id: string
  type: VehicleType
  cargo: string
  dataType: 'simulation'
  isRealFleetTracking: false
  origin: string
  destination: string
  origin_kind: VehicleKind
  legs: SimLeg[]
  legIndex: number
  distanceOnLeg: number
  status: VehicleStatus
  waitRemaining: number
  odometer: number
  departedAt: number | null
  /** Truck livery on the globe: Cevital (Network tab), NUMILOG or a neutral partner carrier. */
  livery?: 'cevital' | 'numilog' | 'partner'
}

export interface VehicleSnapshot {
  id: string
  type: VehicleType
  typeLabel: string
  cargo: string
  dataType: 'simulation'
  isRealFleetTracking: false
  originName: string
  destinationName: string
  status: VehicleStatus
  legIndex: number
  legCount: number
  currentLeg: { fromName: string; toName: string; to: string; mode: 'road' | 'sea'; source: RouteOption['source']; distance: number } | null
  legs: { from: string; to: string; fromName: string; toName: string; status: LegStatus; distance: number; mode: 'road' | 'sea' }[]
  position: LonLat
  progress: number
  legProgress: number
  totalDistance: number
  odometer: number
  speedKmh: number
  etaClock: number
  kind: VehicleKind
}

export interface SimEvent {
  id: number
  clock: number
  kind: 'start' | 'depart' | 'arrive' | 'delay' | 'complete' | 'info' | 'pause'
  text: string
  vehicleId?: string
  locationId?: string
}

export interface HistoryEntry {
  id: string
  title: string
  mode: 'automatic' | 'manual' | 'guided'
  startedAt: string
  simulatedHours: number
  distanceKm: number
  deliveries: number
  vehicles: number
}

interface SimSnapshot {
  state: SimState
  mode: 'automatic' | 'manual' | 'guided'
  scenarioId: string | null
  clock: number
  speed: number
  pauseAtStops: boolean
  /** Network tab vehicles (scenario and manual). */
  vehicles: VehicleSnapshot[]
  /** Ecosystem vehicles (TMS trucks and vessels). */
  opsVehicles: VehicleSnapshot[]
  events: SimEvent[]
  awaiting: { vehicleId: string; locationId: string; caption: string } | null
  loading: boolean
  history: HistoryEntry[]
  revision: number
  clockRunning: boolean
}

const HISTORY_KEY = 'cevital-sim-history-v1'
/** The shared clock starts on day 3 so seeded ERP history can sit on days 1 and 2. */
export const START_CLOCK = 2 * 86400 + 6 * 3600

function readHistory(): HistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
  } catch {
    return []
  }
}

export const useSim = create<SimSnapshot>(() => ({
  state: 'idle',
  mode: 'automatic',
  scenarioId: null,
  clock: START_CLOCK,
  speed: 600,
  pauseAtStops: true,
  vehicles: [],
  opsVehicles: [],
  events: [],
  awaiting: null,
  loading: false,
  history: readHistory(),
  revision: 0,
  clockRunning: false,
}))

type ArrivalListener = (vehicleId: string, locationId: string, final: boolean, kind: VehicleKind) => void
type TickListener = (simDt: number, clock: number) => void

const nameOf = nodeName

class SimulationEngine {
  private vehicles: SimVehicle[] = []
  private state: SimState = 'idle'
  private clock = START_CLOCK
  private speed = 600
  private pauseAtStops = true
  private events: SimEvent[] = []
  private eventId = 0
  private awaiting: SimSnapshot['awaiting'] = null
  private raf = 0
  private lastFrame = 0
  private lastPublish = 0
  private manualCount = 0
  private runStartedAt: string | null = null
  private runStartClock = START_CLOCK
  private title = ''
  private mode: SimSnapshot['mode'] = 'automatic'
  private scenarioId: string | null = null
  private arrivalListeners = new Set<ArrivalListener>()
  private tickListeners = new Set<TickListener>()
  private loadToken = 0
  /** When true the shared clock keeps running for the ecosystem even without a Network scenario. */
  private keepAlive = false
  /** Incremented when vehicles or routes are added or removed, so the globe can sync. */
  revision = 0

  onArrival(fn: ArrivalListener): () => void {
    this.arrivalListeners.add(fn)
    return () => {
      this.arrivalListeners.delete(fn)
    }
  }

  onTick(fn: TickListener): () => void {
    this.tickListeners.add(fn)
    return () => {
      this.tickListeners.delete(fn)
    }
  }

  private networkVehicles() {
    return this.vehicles.filter((v) => v.origin_kind !== 'ops')
  }

  private opsOnly() {
    return this.vehicles.filter((v) => v.origin_kind === 'ops')
  }

  // ---------- shared clock ----------

  getClock() {
    return this.clock
  }

  setClock(clock: number) {
    this.clock = Math.max(START_CLOCK - 3 * 86400, clock)
    this.publish(true)
  }

  isClockRunning() {
    return this.loopActive()
  }

  /** Ecosystem play and pause. Pausing also pauses any running Network scenario. */
  setKeepAlive(on: boolean) {
    this.keepAlive = on
    if (on) {
      if (this.state === 'paused') this.state = 'running'
      this.startLoop()
    } else if (this.state === 'running') {
      this.state = 'paused'
      this.stopLoop()
    } else {
      this.stopLoop()
    }
    this.publish(true)
  }

  private loopActive() {
    if (this.state === 'running') return true
    return this.keepAlive && (this.state === 'idle' || this.state === 'ready' || this.state === 'completed')
  }

  // ---------- ecosystem vehicles ----------

  /** Add a TMS truck or vessel on prepared legs. It starts moving immediately while the clock runs. */
  addOpsVehicle(spec: { id: string; type: VehicleType; cargo: string; livery?: SimVehicle['livery']; legs: { from: string; to: string; mode: 'road' | 'sea'; route: RouteOption }[]; startDistance?: number }) {
    this.vehicles = this.vehicles.filter((v) => v.id !== spec.id)
    const legs: SimLeg[] = spec.legs.map((l) => ({
      from: l.from,
      to: l.to,
      mode: l.mode,
      caption: '',
      arrival: '',
      fromName: nameOf(l.from),
      toName: nameOf(l.to),
      route: l.route,
      line: new Polyline(l.route.coords),
      status: 'pending',
    }))
    const v = this.makeVehicle(spec.id, spec.type, spec.cargo, legs, 'ops')
    v.livery = spec.livery
    v.legs[0].status = 'active'
    v.status = 'en-route'
    v.departedAt = this.clock
    v.distanceOnLeg = Math.min(spec.startDistance ?? 0, v.legs[0].line.length)
    v.odometer = v.distanceOnLeg
    this.vehicles.push(v)
    this.revision++
    this.publish(true)
  }

  removeVehicle(id: string) {
    const before = this.vehicles.length
    this.vehicles = this.vehicles.filter((v) => v.id !== id)
    if (this.vehicles.length !== before) {
      this.revision++
      this.publish(true)
    }
  }

  getVehicle(id: string) {
    return this.vehicles.find((v) => v.id === id)
  }

  // ---------- setup ----------

  async loadScenario(id: string, mode: 'automatic' | 'guided' = 'automatic') {
    const scenario = SCENARIO_BY_ID[id]
    if (!scenario) return
    if (!this.keepAlive) this.stopLoop()
    this.recordHistory()
    const token = ++this.loadToken
    useSim.setState({ loading: true })
    const vehicles: SimVehicle[] = []
    for (const v of scenario.vehicles) {
      const legs: SimLeg[] = []
      for (const leg of v.legs) {
        const route = leg.mode === 'sea' ? seaApproach() : await bestRoute(leg.from, leg.to)
        legs.push({ ...leg, fromName: nameOf(leg.from), toName: nameOf(leg.to), route, line: new Polyline(route.coords), status: 'pending' })
      }
      vehicles.push(this.makeVehicle(v.id, v.type, v.cargo, legs, 'scenario'))
    }
    if (token !== this.loadToken) return
    this.vehicles = [...this.opsOnly(), ...vehicles]
    this.events = []
    this.awaiting = null
    this.mode = mode
    this.scenarioId = id
    this.title = scenario.title
    this.state = 'ready'
    this.runStartedAt = null
    this.revision++
    this.log('info', `Scenario loaded: ${scenario.title}. Educational simulation.`)
    useSim.setState({ loading: false })
    this.publish(true)
  }

  private makeVehicle(id: string, type: VehicleType, cargo: string, legs: SimLeg[], kind: VehicleKind): SimVehicle {
    return {
      id,
      type,
      cargo,
      dataType: 'simulation',
      isRealFleetTracking: false,
      origin: legs[0].from,
      destination: legs[legs.length - 1].to,
      origin_kind: kind,
      legs,
      legIndex: 0,
      distanceOnLeg: 0,
      status: 'queued',
      waitRemaining: 0,
      odometer: 0,
      departedAt: null,
    }
  }

  /** Manual dispatch: adds a vehicle on a chosen route and starts it immediately. */
  dispatch(from: string, to: string, type: VehicleType, route: RouteOption) {
    if (this.mode !== 'manual') {
      this.recordHistory()
      this.vehicles = this.opsOnly()
      this.events = []
      this.mode = 'manual'
      this.scenarioId = null
      this.title = 'Manual dispatch'
      this.runStartedAt = null
    }
    this.manualCount++
    const id = `MAN-${String(this.manualCount).padStart(2, '0')}`
    const leg: SimLeg = {
      from,
      to,
      mode: 'road',
      caption: `Manual run from ${nameOf(from)} to ${nameOf(to)}.`,
      arrival: '',
      fromName: nameOf(from),
      toName: nameOf(to),
      route,
      line: new Polyline(route.coords),
      status: 'pending',
    }
    this.vehicles.push(this.makeVehicle(id, type, 'Operator defined load (illustrative)', [leg], 'manual'))
    this.revision++
    this.awaiting = null
    this.start()
    return id
  }

  // ---------- controls ----------

  start() {
    const network = this.networkVehicles()
    if (!network.length) return
    if (this.state === 'completed') this.resetVehicles()
    if (!this.runStartedAt) {
      this.runStartedAt = new Date().toISOString()
      this.runStartClock = this.clock
    }
    for (const v of network) {
      if (v.status === 'queued') this.depart(v)
    }
    this.state = 'running'
    this.startLoop()
    this.publish(true)
  }

  pause() {
    if (this.state !== 'running') return
    this.state = 'paused'
    this.log('pause', 'Simulation paused by presenter.')
    this.stopLoop()
    this.publish(true)
  }

  resume() {
    if (this.state === 'paused') {
      this.state = 'running'
      this.startLoop()
      this.publish(true)
    } else if (this.state === 'awaiting') {
      this.continueFromStop()
    } else if (this.state === 'ready' || this.state === 'completed') {
      this.start()
    }
  }

  toggle() {
    if (this.state === 'running') this.pause()
    else this.resume()
  }

  continueFromStop() {
    if (this.state !== 'awaiting' || !this.awaiting) return
    const v = this.vehicles.find((x) => x.id === this.awaiting!.vehicleId)
    this.awaiting = null
    if (v) this.advanceLeg(v)
    this.state = 'running'
    this.startLoop()
    this.publish(true)
  }

  reset() {
    this.recordHistory()
    if (this.mode === 'manual') {
      this.vehicles = this.opsOnly()
      this.manualCount = 0
      this.state = 'idle'
    } else {
      this.resetVehicles()
      this.state = this.networkVehicles().length ? 'ready' : 'idle'
    }
    if (!this.loopActive()) this.stopLoop()
    else this.startLoop()
    this.events = []
    this.awaiting = null
    this.runStartedAt = null
    this.revision++
    this.publish(true)
  }

  /** Remove Network tab vehicles, used when switching modes. Ecosystem vehicles stay. */
  clear(mode: SimSnapshot['mode']) {
    this.recordHistory()
    this.vehicles = this.opsOnly()
    this.state = 'idle'
    this.mode = mode
    this.scenarioId = null
    this.events = []
    this.awaiting = null
    this.manualCount = 0
    if (!this.loopActive()) this.stopLoop()
    else this.startLoop()
    this.revision++
    this.publish(true)
  }

  private resetVehicles() {
    for (const v of this.networkVehicles()) {
      v.legIndex = 0
      v.distanceOnLeg = 0
      v.status = 'queued'
      v.waitRemaining = 0
      v.odometer = 0
      v.departedAt = null
      for (const l of v.legs) l.status = 'pending'
    }
  }

  setSpeed(speed: number) {
    this.speed = speed
    this.publish(true)
  }

  setPauseAtStops(value: boolean) {
    this.pauseAtStops = value
    this.publish(true)
  }

  injectDelay(vehicleId: string, hours = 2) {
    const v = this.vehicles.find((x) => x.id === vehicleId)
    if (!v || v.status !== 'en-route') return
    v.status = 'delayed'
    v.waitRemaining = hours * 3600
    this.log('delay', `${v.id}: simulated ${hours} h road delay near km ${Math.round(v.distanceOnLeg / 1000)} of ${v.legs[v.legIndex].fromName} to ${v.legs[v.legIndex].toName}.`, v.id)
    for (const fn of delayListeners) fn(v.id, hours)
    this.publish(true)
  }

  skipToArrival() {
    const v = this.networkVehicles()[0]
    if (!v || (v.status !== 'en-route' && v.status !== 'delayed')) return
    const leg = v.legs[v.legIndex]
    v.odometer += leg.line.length - v.distanceOnLeg
    v.distanceOnLeg = leg.line.length
    if (this.state !== 'running') this.state = 'running'
    this.arrive(v)
    const network = this.networkVehicles()
    if (network.every((x) => x.status === 'completed')) {
      this.state = 'completed'
      this.log('complete', `${this.title} complete.`)
      this.recordHistory()
    }
    if (this.loopActive()) this.startLoop()
    else this.stopLoop()
    this.publish(true)
  }

  // ---------- queries ----------

  getVehicles() {
    return this.vehicles
  }

  getVehiclePose(id: string): { position: LonLat; heading: number; mode: 'road' | 'sea' } | null {
    const v = this.vehicles.find((x) => x.id === id)
    if (!v) return null
    const leg = v.legs[Math.min(v.legIndex, v.legs.length - 1)]
    const d = v.status === 'completed' ? leg.line.length : v.distanceOnLeg
    return { position: leg.line.at(d), heading: leg.line.headingAt(d), mode: leg.mode }
  }

  getLegProgress(vehicleId: string, legIndex: number): number {
    const v = this.vehicles.find((x) => x.id === vehicleId)
    if (!v) return 0
    if (legIndex < v.legIndex || v.status === 'completed') return 1
    if (legIndex > v.legIndex) return 0
    const leg = v.legs[legIndex]
    return leg.line.length ? v.distanceOnLeg / leg.line.length : 0
  }

  /** Distance travelled on the current leg in metres (persisted for ecosystem vehicles). */
  getDistanceOnLeg(vehicleId: string) {
    return this.vehicles.find((x) => x.id === vehicleId)?.distanceOnLeg ?? 0
  }

  // ---------- loop ----------

  private startLoop() {
    if (this.raf || !this.loopActive()) return
    this.lastFrame = performance.now()
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - this.lastFrame) / 1000)
      this.lastFrame = now
      this.step(dt * this.speed)
      this.publish(!this.loopActive())
      this.raf = this.loopActive() ? requestAnimationFrame(frame) : 0
    }
    this.raf = requestAnimationFrame(frame)
  }

  private stopLoop() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private step(simDt: number) {
    if (!this.loopActive()) return
    this.clock += simDt
    for (const v of this.vehicles) {
      if (!this.loopActive()) break
      const leg = v.legs[v.legIndex]
      if (v.status === 'en-route') {
        const mps = (VEHICLE_TYPES[leg.mode === 'sea' ? 'vessel' : v.type].speedKmh * 1000) / 3600
        const advance = mps * simDt
        v.distanceOnLeg += advance
        v.odometer += advance
        if (v.distanceOnLeg >= leg.line.length) {
          v.odometer -= v.distanceOnLeg - leg.line.length
          v.distanceOnLeg = leg.line.length
          this.arrive(v)
        }
      } else if (v.status === 'delayed') {
        v.waitRemaining -= simDt
        if (v.waitRemaining <= 0) {
          v.status = 'en-route'
          this.log('info', `${v.id}: delay cleared, journey resumed.`, v.id)
        }
      } else if (v.status === 'unloading') {
        v.waitRemaining -= simDt
        if (v.waitRemaining <= 0) this.advanceLeg(v)
      }
    }
    const network = this.networkVehicles()
    if (this.state === 'running' && network.length && network.every((v) => v.status === 'completed')) {
      this.state = 'completed'
      this.log('complete', `${this.title} complete. ${network.length} simulated vehicle${network.length > 1 ? 's' : ''}, ${Math.round(this.totalKm())} km.`)
      this.recordHistory()
      this.publish(true)
    } else if (this.state === 'running' && !network.length && !this.keepAlive) {
      this.state = 'idle'
    }
    for (const fn of this.tickListeners) fn(simDt, this.clock)
  }

  private depart(v: SimVehicle) {
    const leg = v.legs[v.legIndex]
    leg.status = 'active'
    v.status = 'en-route'
    v.departedAt ??= this.clock
    if (v.origin_kind !== 'ops') this.log('depart', `${v.id} departs ${leg.fromName} for ${leg.toName}.`, v.id, leg.from)
  }

  private arrive(v: SimVehicle) {
    const leg = v.legs[v.legIndex]
    leg.status = 'completed'
    const final = v.legIndex === v.legs.length - 1
    const isOps = v.origin_kind === 'ops'
    if (!isOps) this.log('arrive', `${v.id} arrives at ${leg.toName}.`, v.id, leg.to)
    const primary = !isOps && v === this.networkVehicles()[0]
    if (final) {
      v.status = 'completed'
    } else if (this.pauseAtStops && primary && this.mode !== 'manual') {
      v.status = 'arrived'
      this.state = 'awaiting'
      this.awaiting = { vehicleId: v.id, locationId: leg.to, caption: leg.arrival }
    } else {
      v.status = 'unloading'
      v.waitRemaining = DWELL_SECONDS
    }
    for (const fn of this.arrivalListeners) fn(v.id, leg.to, final, v.origin_kind)
  }

  private advanceLeg(v: SimVehicle) {
    if (v.legIndex >= v.legs.length - 1) {
      v.status = 'completed'
      return
    }
    v.legIndex++
    v.distanceOnLeg = 0
    this.depart(v)
  }

  private totalKm() {
    return this.networkVehicles().reduce((s, v) => s + v.odometer, 0) / 1000
  }

  private log(kind: SimEvent['kind'], text: string, vehicleId?: string, locationId?: string) {
    this.events = [{ id: ++this.eventId, clock: this.clock, kind, text, vehicleId, locationId }, ...this.events].slice(0, 80)
  }

  private recordHistory() {
    const network = this.networkVehicles()
    if (!this.runStartedAt || !network.length) return
    const km = this.totalKm()
    if (km < 1) {
      this.runStartedAt = null
      return
    }
    const entry: HistoryEntry = {
      id: `${Date.now()}`,
      title: this.title,
      mode: this.mode,
      startedAt: this.runStartedAt,
      simulatedHours: Math.round(((this.clock - this.runStartClock) / 3600) * 10) / 10,
      distanceKm: Math.round(km),
      deliveries: network.reduce((s, v) => s + v.legs.filter((l) => l.status === 'completed').length, 0),
      vehicles: network.length,
    }
    this.runStartedAt = null
    const history = [entry, ...useSim.getState().history].slice(0, 30)
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
    } catch {
      // storage unavailable; keep in memory
    }
    useSim.setState({ history })
  }

  clearHistory() {
    try {
      localStorage.removeItem(HISTORY_KEY)
    } catch {
      // ignore
    }
    useSim.setState({ history: [] })
  }

  // ---------- snapshot ----------

  private snapshotVehicle(v: SimVehicle): VehicleSnapshot {
    const totalDistance = v.legs.reduce((s, l) => s + l.line.length, 0)
    const done = v.legs.slice(0, v.legIndex).reduce((s, l) => s + l.line.length, 0) + (v.status === 'completed' ? v.legs[v.legIndex].line.length : v.distanceOnLeg)
    const leg = v.legs[v.legIndex]
    const type = leg.mode === 'sea' ? 'vessel' : v.type
    const speedKmh = VEHICLE_TYPES[type].speedKmh
    let remainingSeconds = 0
    v.legs.forEach((l, i) => {
      if (i < v.legIndex) return
      const left = i === v.legIndex ? l.line.length - (v.status === 'completed' ? l.line.length : v.distanceOnLeg) : l.line.length
      remainingSeconds += left / ((VEHICLE_TYPES[l.mode === 'sea' ? 'vessel' : v.type].speedKmh * 1000) / 3600)
      if (i > v.legIndex) remainingSeconds += DWELL_SECONDS
    })
    if (v.status === 'delayed' || v.status === 'unloading') remainingSeconds += Math.max(0, v.waitRemaining)
    const pose = this.getVehiclePose(v.id)!
    return {
      id: v.id,
      type: v.type,
      typeLabel: VEHICLE_TYPES[type].label,
      cargo: v.cargo,
      dataType: 'simulation',
      isRealFleetTracking: false,
      originName: nameOf(v.origin),
      destinationName: nameOf(v.destination),
      status: v.status,
      legIndex: v.legIndex,
      legCount: v.legs.length,
      currentLeg: leg ? { fromName: leg.fromName, toName: leg.toName, to: leg.to, mode: leg.mode, source: leg.route.source, distance: leg.line.length } : null,
      legs: v.legs.map((l) => ({ from: l.from, to: l.to, fromName: l.fromName, toName: l.toName, status: l.status, distance: l.line.length, mode: l.mode })),
      position: pose.position,
      progress: totalDistance ? done / totalDistance : 0,
      legProgress: leg.line.length ? (v.status === 'completed' ? 1 : v.distanceOnLeg / leg.line.length) : 1,
      totalDistance,
      odometer: v.odometer,
      speedKmh: v.status === 'en-route' ? speedKmh : 0,
      etaClock: this.clock + remainingSeconds,
      kind: v.origin_kind,
    }
  }

  private publish(force: boolean) {
    const now = performance.now()
    if (!force && now - this.lastPublish < 120) return
    this.lastPublish = now
    const snaps = this.vehicles.map((v) => this.snapshotVehicle(v))
    useSim.setState({
      state: this.state,
      mode: this.mode,
      scenarioId: this.scenarioId,
      clock: this.clock,
      speed: this.speed,
      pauseAtStops: this.pauseAtStops,
      vehicles: snaps.filter((v) => v.kind !== 'ops'),
      opsVehicles: snaps.filter((v) => v.kind === 'ops'),
      events: this.events,
      awaiting: this.awaiting,
      revision: this.revision,
      clockRunning: this.loopActive(),
    })
  }
}

const delayListeners = new Set<(vehicleId: string, hours: number) => void>()
export function onDelay(fn: (vehicleId: string, hours: number) => void) {
  delayListeners.add(fn)
  return () => {
    delayListeners.delete(fn)
  }
}

export const engine = new SimulationEngine()

export function formatClock(seconds: number) {
  const day = Math.floor(seconds / 86400) + 1
  const h = Math.floor((((seconds % 86400) + 86400) % 86400) / 3600)
  const m = Math.floor((((seconds % 3600) + 3600) % 3600) / 60)
  return `Day ${day} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function formatDuration(seconds: number) {
  const s = Math.max(0, seconds)
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`
}
