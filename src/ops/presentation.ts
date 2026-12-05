import { create } from 'zustand'
import { CATEGORY_META } from '../data/locations'
import type { Category } from '../data/types'
import { globe } from '../globe/controller'
import { engine } from '../sim/engine'
import { useApp, type Workspace } from '../store'
import { CUSTOMER_BY_ID, DRIVERS, PRODUCT_BY_SKU, VESSEL_BY_ID } from './catalog'
import { advance, autoDeclaration, customsOnArrival, customsOnBerth, customsOnDeparture, submitDocument } from './customs'
import { DOC_TYPES, SUPPORTING_DOCS } from './customsData'
import {
  allocate,
  assignTruck,
  availableAt,
  createOrder,
  enterPresentation,
  exitPresentation,
  getModel,
  log,
  orderLog,
  planShipmentFor,
  presentationSnapshot,
  produceBatch,
  restorePresentation,
  scheduleVoyage,
  touch,
  truckCandidates,
} from './model'
import { trackTruck } from './nav'

/**
 * Guided presentation director. Each scene performs real simulated operations on the isolated
 * presentation session (existing ERP, WMS, TMS, maritime and ALCES functions), waits for them to
 * finish, then hands over to the next scene. The session is snapshotted at the start of every scene
 * so Previous and Restart replay from the exact state.
 */

export type SceneView = 'map' | 'customs' | 'tms' | 'wms' | 'erp' | 'analytics'

export interface SceneDef {
  id: string
  eyebrow: string
  title: string
  caption: string
  view: SceneView
}

export const SCENES: SceneDef[] = [
  { id: 'network', eyebrow: 'Scene 01 · Logistics network', title: 'The Cevital and NUMILOG network', caption: 'Documented factories, ports, NUMILOG platforms, regional logistics centres and agencies appear one layer at a time. No order or vehicle is active yet.', view: 'map' },
  { id: 'maritime', eyebrow: 'Scene 02 · Maritime transportation', title: 'A container feeder approaches Algiers', caption: 'One vessel of the existing maritime simulation carries imported PET preforms for the Béjaïa bottling lines.', view: 'map' },
  { id: 'alces', eyebrow: 'Scene 03 · ALCES', title: 'Customs clearance in the ALCES simulation', caption: 'Manifest, arrival, one detailed declaration, supporting documents, verification, risk circuit, assessment, payment and release note.', view: 'customs' },
  { id: 'inbound', eyebrow: 'Scene 04 · NUMILOG inbound transport', title: 'NUMILOG carries the container to the factory', caption: 'The existing TMS creates the mission, assigns a NUMILOG truck and driver, and the 3D truck drives from the port of Algiers to the Béjaïa complex.', view: 'tms' },
  { id: 'production', eyebrow: 'Scene 05 · Production', title: 'Raw materials become finished products', caption: 'Crude vegetable oil from the silos and the imported preforms feed the bottling line. Finished Elio 5 L pallets are put away by the WMS.', view: 'wms' },
  { id: 'erp', eyebrow: 'Scene 06 · ERP', title: 'One customer order', caption: 'The order book is empty. A distributor orders Elio oil; the order is validated and transmitted to the WMS.', view: 'erp' },
  { id: 'wms', eyebrow: 'Scene 07 · WMS', title: 'Reservation, picking, packing and loading', caption: 'The WMS checks availability at the complex, reserves the pallets first in, first out, picks them to the dispatch dock and packs the shipment. A NUMILOG truck then docks and the pallets are loaded into its trailer.', view: 'wms' },
  { id: 'tms', eyebrow: 'Scene 08 · TMS', title: 'Distribution mission for the same order', caption: 'The TMS plans the road route, its duration and freight cost, and assigns a NUMILOG truck and driver.', view: 'tms' },
  { id: 'gps', eyebrow: 'Scene 09 · NUMILOG and GPS tracking', title: 'Following the delivery', caption: 'Only the truck of this order moves. Position, remaining distance, progress and arrival estimate update live; delivery is confirmed on arrival.', view: 'map' },
  { id: 'channel', eyebrow: 'Scene 10 · Distribution channel', title: 'From Cevital to the final consumer', caption: 'NUMILOG delivers the distributor. Downstream steps to retailers and consumers are illustrated only; no further orders are created.', view: 'map' },
  { id: 'bi', eyebrow: 'Scene 11 · Analytics', title: 'Results of this presentation', caption: 'Every indicator is calculated from the events of this session only: one order, one delivery, one customs file, two NUMILOG missions.', view: 'analytics' },
]

export const P = {
  vesselId: 'VSL-07',
  port: 'port-alger',
  factory: 'cevital-complex',
  customerId: 'CUS-1008',
  sku: 'OIL-ELIO5',
  pallets: 8,
}

export interface Op {
  text: string
  done: boolean
}

export interface Refs {
  voyage?: string
  manifestId?: string
  declarationId?: string
  importOrderId?: string
  importShipmentId?: string
  inboundTruckId?: string
  salesOrderId?: string
  salesShipmentId?: string
  salesTruckId?: string
}

export interface Figures {
  rawBefore?: number
  rawAfter?: number
  petBefore?: number
  petAfter?: number
  finishedBefore?: number
  finishedAfter?: number
  stockBefore?: number
  stockReserved?: number
  stockAfterPick?: number
  stockAfterDispatch?: number
  staged?: number
}

export interface DriverCandidateSim {
  id: string
  driver: string
  truckId: string
  plate: string
  status: 'unavailable' | 'low-rest' | 'rested'
  reason: string
  lastTripAgo: string
  selected?: boolean
}

export interface DriverSelectionSim {
  shipmentId: string
  evaluating: boolean
  chosenId?: string
  candidates: DriverCandidateSim[]
}

interface State {
  active: boolean
  scene: number
  status: 'running' | 'done'
  paused: boolean
  auto: boolean
  fast: boolean
  ops: Op[]
  refs: Refs
  figures: Figures
  revealed: Category[]
  channelStep: number
  /** Dispatch-dock loading at the end of the WMS scene: -1 idle, 0 truck docking, 1..pallets loaded, pallets + 1 doors sealed. */
  loadStep: number
  driverSelection?: DriverSelectionSim
}

const initial = (): State => ({ active: false, scene: 0, status: 'running', paused: false, auto: false, fast: false, ops: [], refs: {}, figures: {}, revealed: [], channelStep: -1, loadStep: -1, driverSelection: undefined })
export const usePresentation = create<State>(initial)
const st = () => usePresentation.getState()
const set = (patch: Partial<State>) => usePresentation.setState(patch)

// ---------------------------------------------------------------- run control

class Cancelled extends Error {}
let token = 0
const snapshots: { model: string; refs: Refs; figures: Figures; revealed: Category[] }[] = []
let before: { hidden: Category[]; workspace: Workspace; tracking: boolean } | null = null
let autoTimer: ReturnType<typeof setTimeout> | null = null

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
function guard(t: number) {
  if (t !== token) throw new Cancelled()
}
/** Real-time pause between operations so the audience can follow; frozen while paused. */
async function sleep(ms: number, t: number) {
  let left = ms
  let last = performance.now()
  while (left > 0) {
    await wait(Math.min(100, left))
    guard(t)
    const now = performance.now()
    // Elapsed time, not timer ticks, so throttled timers do not stretch the scene.
    if (!st().paused) left -= (now - last) * (st().fast ? 10 : 1)
    last = now
  }
}
/** Wait for a simulated operation to complete on the shared clock. */
async function until(cond: () => boolean, t: number) {
  while (!cond()) {
    await wait(150)
    guard(t)
  }
}
function speed(n: number) {
  engine.setSpeed(st().fast ? 3600 : n)
  if (!st().paused) engine.setKeepAlive(true)
}
function op(text: string) {
  const ops = st().ops.map((o) => ({ ...o, done: true }))
  set({ ops: [...ops, { text, done: false }].slice(-7) })
}

async function runDriverSelection(
  s: ReturnType<typeof m>['shipments'][number],
  cand: ReturnType<typeof truckCandidates>[number],
  t: number,
) {
  const otherDrivers = DRIVERS.filter((d) => d !== cand.truck.driver)
  const candidates: DriverCandidateSim[] = [
    {
      id: 'drv-1',
      driver: otherDrivers[0] ?? 'Karim B.',
      truckId: 'TRK-04',
      plate: '06142-119-06',
      status: 'unavailable',
      reason: 'On active mission',
      lastTripAgo: 'Active now',
    },
    {
      id: 'drv-2',
      driver: otherDrivers[1] ?? 'Yacine M.',
      truckId: 'TRK-09',
      plate: '08415-119-16',
      status: 'unavailable',
      reason: 'Loading at dock',
      lastTripAgo: 'Active now',
    },
    {
      id: 'drv-3',
      driver: otherDrivers[2] ?? 'Sofiane H.',
      truckId: 'TRK-12',
      plate: '03921-118-06',
      status: 'unavailable',
      reason: 'In maintenance',
      lastTripAgo: '2h 00m ago',
    },
    {
      id: 'drv-4',
      driver: otherDrivers[3] ?? 'Rachid A.',
      truckId: 'TRK-15',
      plate: '07710-120-06',
      status: 'low-rest',
      reason: 'Available · Short rest since last trip',
      lastTripAgo: '1h 15m ago',
    },
    {
      id: cand.truck.id,
      driver: cand.truck.driver,
      truckId: cand.truck.id,
      plate: cand.truck.plate,
      status: 'rested',
      reason: 'Available · Well-rested',
      lastTripAgo: '14h 30m ago',
    },
  ]
  set({ driverSelection: { shipmentId: s.id, evaluating: true, candidates } })
  op('Evaluating 5 drivers: 3 unavailable, 1 short rest, 1 well-rested')
  await sleep(20000, t)
  set({
    driverSelection: {
      shipmentId: s.id,
      evaluating: false,
      chosenId: cand.truck.id,
      candidates: candidates.map((c) => (c.id === cand.truck.id ? { ...c, selected: true } : c)),
    },
  })
  op(`Selected rested driver ${cand.truck.driver} (${cand.truck.id})`)
  await sleep(10000, t)
}
function finishOps() {
  set({ ops: st().ops.map((o) => ({ ...o, done: true })) })
}
function refs(patch: Refs) {
  set({ refs: { ...st().refs, ...patch } })
}
function figures(patch: Figures) {
  set({ figures: { ...st().figures, ...patch } })
}
function view(v: SceneView, extra: Record<string, unknown> = {}) {
  const workspace: Workspace = v === 'map' ? 'network' : v === 'customs' ? 'customs' : v === 'analytics' ? 'analytics' : v
  useApp.getState().set({ workspace, ...extra } as never)
}
function ctx(patch: Record<string, string | undefined>) {
  useApp.getState().setCtx(patch, true)
}

const ALL_CATEGORIES = Object.keys(CATEGORY_META) as Category[]
const REVEAL: Category[] = ['port', 'factory', 'platform', 'warehouse', 'office', 'store']
function applyReveal(revealed: Category[]) {
  useApp.getState().set({ hiddenCategories: ALL_CATEGORIES.filter((c) => !revealed.includes(c)) })
}

// ---------------------------------------------------------------- scenes

const m = () => getModel()
const voyage = () => m().voyages.find((v) => v.vesselId === P.vesselId)

const RUN: ((t: number) => Promise<void>)[] = [
  // 01 network
  async (t) => {
    useApp.getState().set({ tracking: false, selection: null })
    applyReveal([])
    globe.flyAlgeria(3)
    await sleep(2800, t)
    const revealed: Category[] = []
    for (const c of REVEAL) {
      revealed.push(c)
      set({ revealed: [...revealed] })
      applyReveal(revealed)
      op(`${CATEGORY_META[c].plural} revealed`)
      if (c === 'factory') globe.flyToPoint(5.0, 36.6, 260_000, 3)
      if (c === 'warehouse') globe.flyNorth(3)
      await sleep(2000, t)
    }
    op('Network ready: no order, truck or vessel is active')
    await sleep(1500, t)
  },
  // 02 maritime
  async (t) => {
    op('Port of Algiers selected')
    globe.flyToPoint(3.2, 37.05, 240_000, 3)
    await sleep(3000, t)
    const v = scheduleVoyage(P.vesselId, m().clock, 'at-sea', 0.9)
    refs({ voyage: v.voyage })
    touch(true)
    op(`${VESSEL_BY_ID[P.vesselId].name} activated, voyage ${v.voyage}`)
    speed(500)
    await until(() => Boolean(engine.getVehicle(P.vesselId)), t)
    useApp.getState().select({ type: 'vehicle', id: P.vesselId })
    useApp.getState().set({ tracking: true })
    op('Sailing the last miles to Algiers')
    await until(() => ['discharging', 'anchored', 'completed'].includes(voyage()?.status ?? ''), t)
    useApp.getState().set({ tracking: false })
    globe.flyToPoint(3.07, 36.77, 14_000, 2.5)
    op('Arrived and berthed at the container terminal')
    speed(120)
    await sleep(2500, t)
  },
  // 03 ALCES
  async (t) => {
    const v = voyage()!
    view('customs', { customsView: 'manifests' })
    await sleep(1800, t)
    customsOnDeparture(v, false, true)
    const man = m().manifests.find((x) => x.vesselId === v.vesselId && x.voyage === v.voyage)!
    refs({ manifestId: man.id })
    ctx({ manifestId: man.id })
    op(`Cargo manifest ${man.id} registered`)
    await sleep(2400, t)
    customsOnArrival(v, false)
    customsOnBerth(v)
    op('Arrival registered, discharge authorised')
    await sleep(2200, t)
    const d = autoDeclaration(v, man, false)!
    refs({ declarationId: d.id })
    ctx({ declarationId: d.id, manifestId: man.id })
    view('customs', { customsView: 'declarations' })
    op(`Declaration ${d.id} created by NUMILOG freight forwarding`)
    await sleep(2600, t)
    for (const type of SUPPORTING_DOCS) {
      submitDocument(d.id, type)
      op(`${DOC_TYPES[type].en} submitted`)
      await sleep(1300, t)
    }
    advance(d.id)
    op('Declaration registered at the Algiers port office')
    await sleep(2000, t)
    advance(d.id)
    op('Admissibility check: documents verified')
    await sleep(2000, t)
    advance(d.id)
    const decl = () => m().declarations.find((x) => x.id === d.id)!
    op(`Risk assessment: ${decl().circuit} circuit`)
    await sleep(2200, t)
    if (decl().circuit !== 'green') {
      advance(d.id)
      op(decl().circuit === 'red' ? 'Physical inspection in progress' : 'Documentary control in progress')
      await sleep(2400, t)
      advance(d.id, { result: 'conform' })
      op('Inspection result: goods conform')
    } else {
      advance(d.id)
      op('Green circuit: no control required')
    }
    await sleep(2000, t)
    op('Duties and taxes assessed, payment notice issued')
    await sleep(1800, t)
    advance(d.id)
    op('Duties and taxes paid')
    await sleep(1600, t)
    advance(d.id)
    op(`Release note ${decl().bae} issued`)
    await sleep(2400, t)
  },
  // 04 NUMILOG inbound
  async (t) => {
    const d = () => m().declarations.find((x) => x.id === st().refs.declarationId)!
    op('Waiting for the container to reach the customs yard')
    speed(600)
    await until(() => (voyage()?.cnDone ?? 0) >= 1, t)
    advance(d().id)
    const order = m().orders.find((o) => o.id === d().orderIds[0])!
    const s = m().shipments.find((x) => x.id === order.shipmentId)!
    refs({ importOrderId: order.id, importShipmentId: s.id })
    view('tms', { tmsView: 'shipments', tmsCarrier: 'all' })
    ctx({ shipmentId: s.id, orderId: order.id })
    op(`TMS mission ${s.id} created, NUMILOG responsible operator`)
    speed(120)
    await sleep(2800, t)
    const cand = truckCandidates(s, 'NUMILOG')[0] ?? truckCandidates(s)[0]
    if (!cand) throw new Error('No truck available for the inbound mission')
    await runDriverSelection(s, cand, t)
    assignTruck(s.id, cand.truck.id)
    refs({ inboundTruckId: cand.truck.id })
    ctx({ shipmentId: s.id, truckId: cand.truck.id })
    op(`${cand.truck.id} assigned, driver ${cand.truck.driver}, plate ${cand.truck.plate}`)
    await sleep(2400, t)
    set({ driverSelection: undefined })
    view('map')
    op('Truck positioning and loading at the port')
    speed(600)
    await until(() => m().shipments.find((x) => x.id === s.id)?.status === 'in-transit', t)
    await until(() => Boolean(engine.getVehicle(cand.truck.id)), t)
    trackTruck(cand.truck.id)
    op('On the road from Algiers to the Béjaïa complex')
    speed(900)
    await until(() => m().shipments.find((x) => x.id === s.id)?.status === 'delivered', t)
    useApp.getState().set({ tracking: false, selection: null })
    view('wms', { wmsView: 'inbound' })
    ctx({ site: P.factory })
    op('Goods reception registered in the WMS')
    speed(150)
    await until(() => !m().tasks.some((x) => x.ref === order.id && x.kind === 'putaway' && x.status !== 'done'), t)
    op('24 pallets of preforms stored, manifest line cleared')
    await sleep(2200, t)
  },
  // 05 production
  async (t) => {
    view('wms', { wmsView: 'overview' })
    ctx({ site: P.factory })
    await sleep(1600, t)
    op('Bottling line fed with crude oil and imported preforms')
    const r = produceBatch(P.sku, P.pallets)
    figures({ rawBefore: r.before.raw, rawAfter: r.rawKey ? m().raw[r.rawKey] : 0, petBefore: r.before.pet, petAfter: availableAt(P.factory, 'PKG-PET'), finishedBefore: r.before.finished })
    await sleep(2600, t)
    op(`${r.made} pallets of ${PRODUCT_BY_SKU[P.sku].name} produced`)
    speed(150)
    await until(() => !m().tasks.some((x) => x.ref === `PRD-${P.sku}` && x.status !== 'done'), t)
    figures({ finishedAfter: availableAt(P.factory, P.sku) })
    op('Finished pallets put away, availability updated')
    await sleep(2400, t)
  },
  // 06 ERP
  async (t) => {
    view('erp', { erpView: 'orders' })
    ctx({})
    op('Order book empty')
    await sleep(2600, t)
    const o = createOrder({ customerId: P.customerId, lines: [{ sku: P.sku, pallets: P.pallets }] })
    refs({ salesOrderId: o.id })
    ctx({ orderId: o.id, customerId: P.customerId })
    const c = CUSTOMER_BY_ID[P.customerId]
    op(`${o.id}: ${c.name}, ${P.pallets} pallets of ${PRODUCT_BY_SKU[P.sku].name}, to ${c.city}`)
    await sleep(3200, t)
    orderLog(o, 'ERP', 'Order validated: credit and price checks passed (simulated). Transmitted to the WMS.')
    log('ERP', `${o.id} validated and transmitted to the WMS.`, { orderId: o.id })
    touch(true)
    op('Order validated and transmitted to the WMS')
    await sleep(2400, t)
  },
  // 07 WMS
  async (t) => {
    const o = () => m().orders.find((x) => x.id === st().refs.salesOrderId)!
    view('wms', { wmsView: 'outbound' })
    ctx({ site: P.factory, orderId: o().id })
    const have = availableAt(P.factory, P.sku)
    figures({ stockBefore: have })
    op(`Availability verified: ${have} pallets of ${P.sku} at BJA`)
    await sleep(2600, t)
    allocate(o(), P.factory)
    figures({ stockReserved: availableAt(P.factory, P.sku) })
    op(`${P.pallets} pallets reserved first in, first out; pick tasks created`)
    await sleep(2400, t)
    op('Forklifts picking to the dispatch dock')
    speed(90)
    await until(() => o().status === 'packing', t)
    figures({ stockAfterPick: availableAt(P.factory, P.sku), staged: m().staged.filter((x) => x.ref === o().id).reduce((a, x) => a + x.pallets, 0) })
    op('Packing, wrapping and labelling')
    speed(300)
    await until(() => o().status === 'ready', t)
    op('Shipment prepared at the dispatch dock')
    await sleep(1600, t)
    op('NUMILOG truck called to dispatch bay 3 and docking')
    set({ loadStep: 0 })
    await sleep(2400, t)
    op(`Loading ${P.pallets} pallets into the trailer`)
    for (let i = 1; i <= P.pallets; i++) {
      set({ loadStep: i })
      await sleep(750, t)
    }
    set({ loadStep: P.pallets + 1 })
    op(`${P.pallets} pallets loaded, doors closed and sealed`)
    await sleep(2200, t)
  },
  // 08 TMS
  async (t) => {
    const id = st().refs.salesOrderId!
    view('tms', { tmsView: 'shipments', tmsCarrier: 'all' })
    const s = planShipmentFor(id)
    if (!s) throw new Error('The order is not ready for transport')
    refs({ salesShipmentId: s.id })
    ctx({ shipmentId: s.id, orderId: id })
    op(`Mission ${s.id} planned: ${Math.round(s.distance / 1000)} km by road, about ${(s.durationS / 3600).toFixed(1)} h, ${Math.round(s.cost).toLocaleString('en-US')} DA`)
    speed(60)
    await sleep(3400, t)
    const cand = truckCandidates(s, 'NUMILOG')[0] ?? truckCandidates(s)[0]
    if (!cand) throw new Error('No truck available for the distribution mission')
    await runDriverSelection(s, cand, t)
    assignTruck(s.id, cand.truck.id)
    refs({ salesTruckId: cand.truck.id })
    ctx({ shipmentId: s.id, truckId: cand.truck.id, orderId: id })
    op(`NUMILOG ${cand.truck.id} assigned, driver ${cand.truck.driver}`)
    await sleep(2200, t)
    op('Mission validated')
    await sleep(1600, t)
    set({ driverSelection: undefined })
  },
  // 09 GPS
  async (t) => {
    const s = () => m().shipments.find((x) => x.id === st().refs.salesShipmentId)!
    const truck = st().refs.salesTruckId!
    view('map')
    globe.flyToPoint(5.08, 36.74, 30_000, 2.5)
    op('Truck leaving the dispatch dock of the Béjaïa complex')
    speed(600)
    await until(() => s().status === 'in-transit', t)
    await until(() => Boolean(engine.getVehicle(truck)), t)
    figures({ stockAfterDispatch: availableAt(P.factory, P.sku) })
    trackTruck(truck)
    op('Departed: goods issue posted, GPS tracking live')
    speed(500)
    await until(() => s().status === 'delivered', t)
    useApp.getState().set({ tracking: false })
    op('Arrived: delivery confirmed automatically')
    await sleep(2400, t)
  },
  // 10 channel
  async (t) => {
    useApp.getState().set({ selection: null })
    const c = CUSTOMER_BY_ID[P.customerId]
    globe.flyNorth(3)
    const steps = ['Cevital produces at Béjaïa', 'NUMILOG stores and transports', `Distributor ${c.name} receives the order`, 'Retailers are supplied by the distributor (illustrated)', 'Final consumers buy in stores (illustrated)']
    for (let i = 0; i < steps.length; i++) {
      set({ channelStep: i })
      op(steps[i])
      await sleep(2300, t)
    }
    op('ERP, WMS and TMS statuses updated: delivered')
    await sleep(1500, t)
  },
  // 11 BI
  async (t) => {
    view('analytics', { biPage: 'executive', biFocus: null })
    op('Report built from this session only')
    await sleep(3500, t)
    useApp.getState().set({ biPage: 'transport' })
    op('Transport and NUMILOG performance')
    await sleep(3500, t)
    useApp.getState().set({ biPage: 'customs' })
    op('Customs clearance duration')
    await sleep(3500, t)
    useApp.getState().set({ biPage: 'executive' })
    op('Summary of the presentation')
    await sleep(1200, t)
  },
]

async function run(index: number) {
  const t = ++token
  if (autoTimer) clearTimeout(autoTimer)
  set({ scene: index, status: 'running', ops: [], fast: false, loadStep: -1 })
  try {
    await RUN[index](t)
    guard(t)
    finishOps()
    set({ status: 'done', fast: false })
    engine.setSpeed(120)
    if (st().auto && index < SCENES.length - 1) autoTimer = setTimeout(() => st().auto && !st().paused && next(), 2500)
  } catch (e) {
    if (e instanceof Cancelled) return
    op(`Scene stopped: ${(e as Error).message}`)
    set({ status: 'done' })
  }
}

function captureAndRun(index: number) {
  snapshots[index] = { model: presentationSnapshot(), refs: { ...st().refs }, figures: { ...st().figures }, revealed: [...st().revealed] }
  snapshots.length = index + 1
  void run(index)
}

function replay(index: number) {
  token++
  const snap = snapshots[index]
  if (!snap) return
  useApp.getState().set({ tracking: false, selection: null })
  restorePresentation(snap.model)
  set({ refs: { ...snap.refs }, figures: { ...snap.figures }, revealed: [...snap.revealed], channelStep: -1 })
  applyReveal(index === 0 ? [] : snap.revealed.length ? snap.revealed : REVEAL)
  snapshots.length = index + 1
  void run(index)
}

// ---------------------------------------------------------------- public controls

export function startPresentation() {
  if (st().active) return
  const app = useApp.getState()
  before = { hidden: app.hiddenCategories, workspace: app.workspace === 'network' ? 'overview' : app.workspace, tracking: app.tracking }
  engine.clear('automatic')
  enterPresentation()
  set({ ...initial(), active: true })
  snapshots.length = 0
  captureAndRun(0)
}

export function stopPresentation() {
  if (!st().active) return
  token++
  if (autoTimer) clearTimeout(autoTimer)
  exitPresentation()
  const app = useApp.getState()
  app.set({ hiddenCategories: before?.hidden ?? [], workspace: before?.workspace ?? 'overview', tracking: before?.tracking ?? true, selection: null, biFocus: null, biPage: 'executive' })
  app.setCtx({ site: 'plat-bouira' }, true)
  snapshots.length = 0
  set(initial())
  globe.flyAlgeria(2)
}

/** Next: start the next scene when this one is done, otherwise fast-forward the current one. */
export function next() {
  const s = st()
  if (!s.active) return
  if (s.status === 'running') {
    set({ fast: true })
    engine.setSpeed(3600)
    return
  }
  if (s.scene < SCENES.length - 1) captureAndRun(s.scene + 1)
}

export function previous() {
  const s = st()
  if (!s.active) return
  replay(Math.max(0, s.scene - 1))
}

export function restart() {
  if (!st().active) return
  replay(0)
}

export function togglePause() {
  const paused = !st().paused
  set({ paused })
  engine.setKeepAlive(!paused)
}

export function setAuto(auto: boolean) {
  set({ auto })
  if (auto && st().status === 'done') next()
}

export function goTo(index: number) {
  if (index < snapshots.length) replay(index)
}
