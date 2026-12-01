import { create } from 'zustand'
import { nodePoint } from '../data/nodes'
import { engine, onDelay, START_CLOCK, useSim } from '../sim/engine'
import { haversine } from '../sim/geo'
import { loadRoads, routeSync, seaRoute, type RouteOption } from '../sim/routing'
import { VEHICLE_TYPES, type VehicleType } from '../sim/vehicles'
import {
  CUSTOMERS,
  CUSTOMER_BY_ID,
  CONTAINER_MOVES_PER_HOUR,
  DISCHARGE_TONNES_PER_HOUR,
  DRIVERS,
  FLEET_PLAN,
  FREIGHT_FIXED,
  FREIGHT_RATE,
  FUEL_L_PER_100,
  PARTNER_PLAN,
  PRODUCTS,
  PRODUCT_BY_SKU,
  RAW_MATERIALS,
  SALES_PRODUCTS,
  SEA_LANES,
  SITES,
  SITE_BY_ID,
  TRUCK_CAPACITY,
  VESSELS,
  VESSEL_BY_ID,
  type OperatorId,
  type RawKey,
} from './catalog'
import type { DocType } from './customsData'
import { customsOnArrival, customsOnBerth, customsOnDeparture, customsOnExportDelivered, customsOnImportReceived, isVoyageReleased, runCustoms } from './customs'
import { siteBins } from './layout'
import { placeCode, placeName } from './places'

// ---------------------------------------------------------------- types

export type System = 'ERP' | 'WMS' | 'TMS' | 'MAR' | 'CUS'
export type OrderStatus = 'new' | 'backorder' | 'picking' | 'packing' | 'ready' | 'assigned' | 'loading' | 'in-transit' | 'delivered' | 'cancelled'
export type TruckType = Exclude<VehicleType, 'vessel'>

export interface OrderLine {
  sku: string
  pallets: number
}

export interface HistoryItem {
  at: number
  system: System
  text: string
}

export interface Order {
  id: string
  /** sales: customer order · transfer: replenishment · import: cleared cargo from a port · export: goods to a port */
  kind: 'sales' | 'transfer' | 'import' | 'export'
  customerId: string | null
  destNode: string
  destSite: string | null
  lines: OrderLine[]
  priority: 'standard' | 'urgent'
  temp: 'ambient' | 'chilled'
  createdAt: number
  promisedBy: number
  status: OrderStatus
  siteId: string | null
  shipmentId: string | null
  picked: number
  totalPallets: number
  value: number
  history: HistoryItem[]
  packUntil?: number
  deliveredAt?: number
  onTime?: boolean
  /** Logistics operator responsible for the order (warehouse operation and transport). */
  operator: OperatorId
  releasedAt?: number
  readyAt?: number
  /** Customs declaration (ALCES) behind an import or export order. */
  declarationId?: string
  /** Export orders ship from a chosen warehouse; import orders start at a port. */
  originSite?: string
  originNode?: string
  container?: string
}

export interface Bin {
  id: string
  site: string
  zone: 'A' | 'C'
  state: 'free' | 'stored' | 'reserved' | 'incoming'
  sku: string | null
  cases: number
  receivedAt: number
  ref: string | null
}

export interface Task {
  id: string
  site: string
  kind: 'putaway' | 'pick'
  sku: string
  binId: string
  ref: string
  source: 'production' | 'transfer' | 'order'
  status: 'open' | 'active' | 'done'
  progress: number
  resource: number
  createdAt: number
  doneAt?: number
}

export interface Staged {
  site: string
  area: 'receiving' | 'dispatch'
  sku: string
  pallets: number
  ref: string
}

export interface TrackingEvent {
  at: number
  code: string
  text: string
}

export interface Shipment {
  id: string
  orderId: string
  origin: string
  dest: string
  truckId: string | null
  needs: TruckType
  pallets: number
  status: 'planned' | 'assigned' | 'loading' | 'in-transit' | 'delivered'
  createdAt: number
  departedAt?: number
  deliveredAt?: number
  etaAt?: number
  distance: number
  durationS: number
  routeSource: RouteOption['source']
  cost: number
  progress: number
  until?: number
  events: TrackingEvent[]
  /** Logistics operator responsible for the mission. */
  operator: OperatorId
  /** Who actually drives it: NUMILOG own means or a partner carrier. */
  carrier: OperatorId | null
  fuelL?: number
  incidents: { at: number; text: string }[]
  declarationId?: string
  container?: string
}

export interface Truck {
  id: string
  type: TruckType
  home: string
  status: 'available' | 'positioning' | 'loading' | 'in-transit' | 'returning'
  shipmentId: string | null
  until: number
  location: string
  km: number
  deliveries: number
  operator: OperatorId
  plate: string
  driver: string
  make: string
  fuelL: number
}

export interface Voyage {
  vesselId: string
  voyage: string
  status: 'scheduled' | 'at-sea' | 'anchored' | 'discharging' | 'completed'
  departAt: number
  arrivedAt?: number
  berthAt?: number
  completedAt?: number
  discharged: number
  progress: number
  distance: number
  inbound: string
  events: TrackingEvent[]
  port: string
  manifestId?: string
  /** Tonnes discharged into silos but still under customs control. */
  bonded: number
  /** Containers of the Cevital consignment already discharged to the yard. */
  cnDone: number
}

// ---------------------------------------------------------------- customs (ALCES simulation)

export type DeclStatus = 'draft' | 'lodged' | 'checking' | 'risk' | 'control' | 'liquidated' | 'paid' | 'released' | 'transferred' | 'closed' | 'rejected'

export interface CustomsDoc {
  type: DocType
  ref: string
  status: 'missing' | 'submitted' | 'validated' | 'rejected'
  at: number
}

export interface DeclItem {
  hs: string
  description: string
  origin: string
  qty: number
  unit: 't' | 'pallets'
  currency: 'USD' | 'EUR'
  valueFx: number
  valueDzd: number
  sku?: string
  raw?: RawKey
}

export interface Declaration {
  id: string
  flow: 'import' | 'export'
  regime: string
  office: string
  port: string
  declarant: string
  party: string
  partyNif: string
  transport: 'maritime' | 'road' | 'air'
  vesselId?: string
  voyage?: string
  manifestId?: string
  bl?: string
  containers: string[]
  /** Containers already handed to the logistics operator as transport missions. */
  dispatched: number
  items: DeclItem[]
  destSite?: string
  originSite?: string
  country?: string
  documents: CustomsDoc[]
  status: DeclStatus
  circuit: 'green' | 'orange' | 'red' | null
  risk: number | null
  riskFactors: string[]
  inspection?: { agent: string; result?: 'conform' | 'discrepancy'; at?: number }
  duties: { customsValue: number; dd: number; tva: number; total: number } | null
  avis?: string
  quittance?: string
  bae?: string
  createdAt: number
  lodgedAt?: number
  releasedAt?: number
  closedAt?: number
  nextAt?: number
  orderIds: string[]
  events: TrackingEvent[]
  source: 'auto' | 'user'
  sandbox?: boolean
}

export interface ManifestLine {
  bl: string
  description: string
  hs: string
  qty: number
  unit: 't' | 'pallets'
  consignee: string
  containers: string[]
  declarationId?: string
}

export interface Manifest {
  id: string
  vesselId: string
  voyage: string
  port: string
  escale: string
  lodgedAt: number
  arrivedAt?: number
  status: 'lodged' | 'arrived' | 'discharging' | 'discharged' | 'apured'
  lines: ManifestLine[]
  events: TrackingEvent[]
}

/** Hourly record of stock and activity, used for trends in the analytics reports. */
export interface Snapshot {
  at: number
  /** Utilisation per site, same order as SITES, in per mille. */
  occ: number[]
  inv: number
  raw: [number, number]
  bonded: number
  active: number
  transit: number
  backlog: number
  customs: number
}

/** Guided end-to-end import scenario. Its stages are derived from the linked records. */
export interface E2EScenario {
  id: string
  startedAt: number
  vesselId: string
  voyage: string
  customerId: string
  salesOrderId?: string
  finishedAt?: number
}

export interface OpsEvent {
  id: number
  at: number
  system: System
  text: string
  ref: { orderId?: string; shipmentId?: string; truckId?: string; site?: string; vesselId?: string; sku?: string; declarationId?: string; manifestId?: string }
}

export interface OpsModel {
  schema: number
  clock: number
  seq: { so: number; to: number; sh: number; wt: number; ev: number; vy: number; ib: number; im: number; ex: number; dec: number; man: number; doc: number; pay: number; e2e: number }
  orders: Order[]
  bins: Bin[]
  tasks: Task[]
  staged: Staged[]
  shipments: Shipment[]
  trucks: Truck[]
  voyages: Voyage[]
  manifests: Manifest[]
  declarations: Declaration[]
  snapshots: Snapshot[]
  scenario: E2EScenario | null
  raw: Record<RawKey, number>
  events: OpsEvent[]
  settings: { autopilot: boolean; generator: boolean }
  timers: { gen: number; repl: number; prod: number; alloc: number; snap: number }
  prodAcc: Record<string, number>
  rng: number
}

const SCHEMA = 5
const STORAGE_KEY = 'cevital-ops-v5'
const PICK_S = 4 * 60
const PUTAWAY_S = 3 * 60
const PACK_S = 20 * 60
const LOAD_S = 25 * 60

// ---------------------------------------------------------------- store

export const useOps = create<{ version: number; ready: boolean }>(() => ({ version: 0, ready: false }))

let model: OpsModel = null as unknown as OpsModel
/** True while seeding history: transport is resolved by time instead of the 3D engine. */
let virtual = false
/** Presentation session: the real model is parked untouched and an isolated model runs instead. */
let parked: OpsModel | null = null
let parkedEngine: { speed: number; keepAlive: boolean } | null = null

export function isPresentation() {
  return parked !== null
}
let dirty = false
let lastPublish = 0

export function getModel() {
  return model
}

/** True while the 30 h history is being generated at start (transport resolved by time). */
export function isVirtual() {
  return virtual
}

/** Subscribe a component to model changes (published at most about 4 times a second). */
export function useModel(): OpsModel {
  useOps((s) => s.version)
  return model
}

export function touch(force = false) {
  dirty = true
  const now = performance.now()
  if (!force && now - lastPublish < 250) return
  lastPublish = now
  useOps.setState((s) => ({ version: s.version + 1 }))
}

// ---------------------------------------------------------------- helpers

export function rand() {
  // mulberry32 kept in the model so seeded runs are reproducible
  model.rng = (model.rng + 0x6d2b79f5) | 0
  let t = model.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
export const pad = (n: number, w = 4) => String(n).padStart(w, '0')

export function log(system: System, text: string, ref: OpsEvent['ref'] = {}) {
  model.events.unshift({ id: ++model.seq.ev, at: model.clock, system, text, ref })
  if (model.events.length > 400) model.events.length = 400
}

export function orderLog(o: Order, system: System, text: string) {
  o.history.push({ at: model.clock, system, text })
}

export function shipEvent(s: Shipment, code: string, text: string) {
  s.events.push({ at: model.clock, code, text })
}

export function binsOf(site: string) {
  return model.bins.filter((b) => b.site === site)
}

function siteDistance(site: string, node: string) {
  return haversine(nodePoint(site), nodePoint(node))
}

function speedMps(type: VehicleType) {
  return (VEHICLE_TYPES[type].speedKmh * 1000) / 3600
}

export function orderValue(lines: OrderLine[]) {
  return lines.reduce((s, l) => s + l.pallets * PRODUCT_BY_SKU[l.sku].casesPerPallet * PRODUCT_BY_SKU[l.sku].pricePerCase, 0)
}

export function needsFor(temp: 'ambient' | 'chilled', pallets: number): TruckType {
  if (temp === 'chilled') return 'reefer'
  return pallets > TRUCK_CAPACITY.rigid ? 'semi' : 'rigid'
}

/** Pallets stored and free to allocate for a sku at a site. */
export function availableAt(site: string, sku: string) {
  let n = 0
  for (const b of model.bins) if (b.site === site && b.state === 'stored' && b.sku === sku) n++
  return n
}

// ---------------------------------------------------------------- seeding

function seed(): OpsModel {
  const m: OpsModel = {
    schema: SCHEMA,
    clock: START_CLOCK - 30 * 3600,
    seq: { so: 0, to: 0, sh: 0, wt: 0, ev: 0, vy: 0, ib: 0, im: 0, ex: 0, dec: 0, man: 0, doc: 0, pay: 0, e2e: 0 },
    orders: [],
    bins: [],
    tasks: [],
    staged: [],
    shipments: [],
    trucks: [],
    voyages: [],
    manifests: [],
    declarations: [],
    snapshots: [],
    scenario: null,
    raw: { 'RAW-SUG': 74_300, 'RAW-OIL': 27_900 },
    events: [],
    settings: { autopilot: true, generator: true },
    timers: { gen: 0, repl: 0, prod: 0, alloc: 0, snap: 3600 },
    prodAcc: {},
    rng: 20260911,
  }
  model = m
  // Bins, filled to roughly 55 to 70 percent with the products each zone can hold.
  const inputs = PRODUCTS.filter((p) => p.input)
  for (const site of SITES) {
    const fill = site.kind === 'production' ? 0.45 : 0.55 + rand() * 0.15
    const ambient = SALES_PRODUCTS.filter((p) => p.temp === 'ambient')
    const chilled = SALES_PRODUCTS.filter((p) => p.temp === 'chilled')
    let inputStock = site.kind === 'production' ? 30 : 0
    for (const g of siteBins(site)) {
      const stored = rand() < fill
      // The complex also holds a buffer of imported packaging for its bottling lines.
      const product = g.zone === 'C' ? pick(chilled) : stored && inputStock > 0 && rand() < 0.2 ? (inputStock--, inputs[inputStock % inputs.length]) : pick(ambient)
      m.bins.push({
        id: g.id,
        site: site.id,
        zone: g.zone,
        state: stored ? 'stored' : 'free',
        sku: stored ? product.sku : null,
        cases: stored ? product.casesPerPallet : 0,
        receivedAt: stored ? m.clock - rand() * 0.9 * 86400 : 0,
        ref: null,
      })
    }
  }
  // Fleet
  let n = 0
  const plates: Record<string, string> = { 'cevital-complex': '06', 'plat-bouira': '10', 'plat-setif': '19', 'plat-el-khroub': '25', 'plat-hassi-ameur': '31', 'clr-alger': '16', 'clr-annaba': '23', 'clr-mascara': '29', 'clr-batna': '05' }
  for (const [site, [semi, reefer, rigid]] of Object.entries(FLEET_PLAN)) {
    const partner = [...(PARTNER_PLAN[site] ?? [0, 0, 0])]
    const add = (type: TruckType, count: number) => {
      const k = type === 'semi' ? 0 : type === 'reefer' ? 1 : 2
      for (let i = 0; i < count; i++) {
        const operator: OperatorId = partner[k] > 0 ? (partner[k]--, 'PARTNER') : 'NUMILOG'
        n++
        m.trucks.push({
          id: `TRK-${pad(n, 3)}`,
          type,
          home: site,
          status: 'available',
          shipmentId: null,
          until: 0,
          location: site,
          km: Math.round(40_000 + rand() * 260_000),
          deliveries: 0,
          operator,
          // Algerian plate layout (serial, category and year, wilaya); numbers are fictional.
          plate: `${pad(Math.floor(10_000 + rand() * 89_999), 5)}-${type === 'rigid' ? 3 : 2}${18 + Math.floor(rand() * 7)}-${plates[site]}`,
          driver: DRIVERS[(n - 1) % DRIVERS.length],
          make: operator === 'NUMILOG' ? (type === 'rigid' ? 'Renault Trucks D (simulated)' : 'Renault Trucks T (simulated)') : 'Partner tractor (simulated)',
          fuelL: 0,
        })
      }
    }
    add('semi', semi)
    add('reefer', reefer)
    add('rigid', rigid)
  }
  log('ERP', 'Simulated operational dataset initialised: 9 sites, 32 trucks, 22 customers, 9 products.')
  // Container feeders already on the way, so customs, NUMILOG missions and putaway have history.
  scheduleVoyage('VSL-05', m.clock + 2 * 3600, 'at-sea', 0.55)
  scheduleVoyage('VSL-06', m.clock + 14 * 3600)
  // Warm up 30 simulated hours so ERP, WMS and TMS start with a coherent history.
  virtual = true
  const step = 120
  while (m.clock < START_CLOCK) {
    m.clock += step
    process(step)
  }
  virtual = false
  // Vessels: one discharging, one approaching, two scheduled.
  scheduleVoyage('VSL-01', START_CLOCK - 3 * 3600, 'discharging')
  scheduleVoyage('VSL-02', START_CLOCK - 20 * 3600, 'at-sea', 0.62)
  scheduleVoyage('VSL-03', START_CLOCK + 9 * 3600)
  scheduleVoyage('VSL-04', START_CLOCK + 26 * 3600)
  return m
}

// ---------------------------------------------------------------- ERP: orders

export function createOrder(input: { customerId: string; lines: OrderLine[]; priority?: 'standard' | 'urgent' }): Order {
  const customer = CUSTOMER_BY_ID[input.customerId]
  const lines = input.lines.filter((l) => l.pallets > 0)
  const temp = lines.some((l) => PRODUCT_BY_SKU[l.sku].temp === 'chilled') ? 'chilled' : 'ambient'
  const totalPallets = lines.reduce((s, l) => s + l.pallets, 0)
  const priority = input.priority ?? 'standard'
  const order: Order = {
    id: `SO-26${pad(++model.seq.so, 5)}`,
    kind: 'sales',
    customerId: customer.id,
    destNode: customer.node,
    destSite: null,
    lines,
    priority,
    temp,
    createdAt: model.clock,
    promisedBy: model.clock + (priority === 'urgent' ? 4 : 6) * 3600,
    status: 'new',
    siteId: null,
    shipmentId: null,
    picked: 0,
    totalPallets,
    value: orderValue(lines),
    history: [],
    operator: 'NUMILOG',
  }
  orderLog(order, 'ERP', `Sales order registered for ${customer.name}, ${customer.city}. ${totalPallets} pallets.`)
  model.orders.unshift(order)
  log('ERP', `${order.id} created for ${customer.name} (${totalPallets} pallets).`, { orderId: order.id })
  touch(true)
  return order
}

function createTransfer(site: string, lines: OrderLine[], temp: 'ambient' | 'chilled') {
  const totalPallets = lines.reduce((s, l) => s + l.pallets, 0)
  const order: Order = {
    id: `TO-26${pad(++model.seq.to, 5)}`,
    kind: 'transfer',
    customerId: null,
    destNode: site,
    destSite: site,
    lines,
    priority: 'standard',
    temp,
    createdAt: model.clock,
    promisedBy: model.clock + 16 * 3600,
    status: 'new',
    siteId: null,
    shipmentId: null,
    picked: 0,
    totalPallets,
    value: orderValue(lines),
    history: [],
    operator: 'NUMILOG',
  }
  orderLog(order, 'ERP', `Replenishment transfer proposed: stock at ${SITE_BY_ID[site].name} below reorder point.`)
  model.orders.unshift(order)
  log('ERP', `${order.id} replenishment to ${SITE_BY_ID[site].code} (${totalPallets} pallets).`, { orderId: order.id, site })
  allocate(order)
}

/** ERP export order created when customs releases an export declaration: ship from a warehouse to the port. */
export function createExportOrder(input: { declarationId: string; originSite: string; port: string; lines: OrderLine[] }): Order {
  const totalPallets = input.lines.reduce((s, l) => s + l.pallets, 0)
  const temp = input.lines.some((l) => PRODUCT_BY_SKU[l.sku].temp === 'chilled') ? 'chilled' : 'ambient'
  const order: Order = {
    id: `EX-26${pad(++model.seq.ex, 5)}`,
    kind: 'export',
    customerId: null,
    destNode: input.port,
    destSite: null,
    lines: input.lines,
    priority: 'standard',
    temp,
    createdAt: model.clock,
    promisedBy: model.clock + 24 * 3600,
    status: 'new',
    siteId: null,
    shipmentId: null,
    picked: 0,
    totalPallets,
    value: orderValue(input.lines),
    history: [],
    operator: 'NUMILOG',
    declarationId: input.declarationId,
    originSite: input.originSite,
  }
  orderLog(order, 'ERP', `Export order created from customs declaration ${input.declarationId}: ${totalPallets} pallets from ${SITE_BY_ID[input.originSite].name} to ${placeName(input.port)}.`)
  model.orders.unshift(order)
  log('ERP', `${order.id} export order for ${input.declarationId} (${totalPallets} pallets).`, { orderId: order.id, declarationId: input.declarationId })
  allocate(order)
  return order
}

/**
 * ERP inbound order for cleared import cargo: one per container, starting at the port.
 * The existing TMS plans and assigns the truck; the existing WMS receives it at destination.
 */
export function createImportOrder(input: { declarationId: string; port: string; destSite: string; lines: OrderLine[]; container: string; valueDzd: number }): Order {
  const totalPallets = input.lines.reduce((s, l) => s + l.pallets, 0)
  const order: Order = {
    id: `IM-26${pad(++model.seq.im, 5)}`,
    kind: 'import',
    customerId: null,
    destNode: input.destSite,
    destSite: input.destSite,
    lines: input.lines,
    priority: 'standard',
    temp: 'ambient',
    createdAt: model.clock,
    promisedBy: model.clock + 12 * 3600,
    status: 'ready',
    siteId: null,
    shipmentId: null,
    picked: totalPallets,
    totalPallets,
    value: input.valueDzd,
    history: [],
    operator: 'NUMILOG',
    declarationId: input.declarationId,
    originNode: input.port,
    container: input.container,
    releasedAt: model.clock,
    readyAt: model.clock,
  }
  orderLog(order, 'CUS', `Released by customs (${input.declarationId}). Container ${input.container} handed to NUMILOG at ${placeName(input.port)}.`)
  orderLog(order, 'ERP', `Inbound order registered: ${totalPallets} pallets for ${SITE_BY_ID[input.destSite].name}.`)
  model.orders.unshift(order)
  log('ERP', `${order.id} inbound import order: container ${input.container} to ${SITE_BY_ID[input.destSite].code}.`, { orderId: order.id, declarationId: input.declarationId })
  const s = createShipment(order, input.port)
  s.declarationId = input.declarationId
  s.container = input.container
  if (model.settings.autopilot) assignTruck(s.id)
  return order
}

/** ERP to WMS: choose a site, reserve FIFO bins, create pick tasks. */
export function allocate(order: Order, site?: string): boolean {
  if (order.status !== 'new' && order.status !== 'backorder') return false
  const candidates = site
    ? [site]
    : order.kind === 'transfer'
      ? ['cevital-complex']
      : order.kind === 'export' && order.originSite
        ? [order.originSite]
      : [...SITES]
          .sort((a, b) => (a.kind === 'production' ? 1 : 0) - (b.kind === 'production' ? 1 : 0) || siteDistance(a.id, order.destNode) - siteDistance(b.id, order.destNode))
          .map((s) => s.id)
  for (const site of candidates) {
    if (order.temp === 'chilled' && !SITE_BY_ID[site].coldRacks) continue
    if (order.kind === 'sales' && siteDistance(site, order.destNode) > 700_000) continue
    const ok = order.lines.every((l) => availableAt(site, l.sku) >= l.pallets)
    if (!ok) continue
    for (const line of order.lines) {
      const bins = model.bins
        .filter((b) => b.site === site && b.state === 'stored' && b.sku === line.sku)
        .sort((a, b) => a.receivedAt - b.receivedAt)
        .slice(0, line.pallets)
      for (const bin of bins) {
        bin.state = 'reserved'
        bin.ref = order.id
        model.tasks.push({ id: `WT-${pad(++model.seq.wt, 6)}`, site, kind: 'pick', sku: line.sku, binId: bin.id, ref: order.id, source: 'order', status: 'open', progress: 0, resource: -1, createdAt: model.clock })
      }
    }
    order.siteId = site
    order.status = 'picking'
    order.releasedAt = model.clock
    orderLog(order, 'WMS', `Released to ${SITE_BY_ID[site].name}. Stock checked, ${order.totalPallets} pallets reserved FIFO, ${order.totalPallets} pick tasks created.`)
    log('WMS', `${order.id} released to ${SITE_BY_ID[site].code}: ${order.totalPallets} pick tasks.`, { orderId: order.id, site })
    touch(true)
    return true
  }
  if (order.status !== 'backorder') {
    order.status = 'backorder'
    orderLog(order, 'ERP', 'Insufficient available stock within range. Order placed on backorder; retried automatically.')
    log('ERP', `${order.id} on backorder: stock not available.`, { orderId: order.id })
  }
  touch(true)
  return false
}

export function cancelOrder(id: string) {
  const o = model.orders.find((x) => x.id === id)
  if (!o || !['new', 'backorder', 'picking'].includes(o.status)) return
  for (const t of model.tasks) if (t.ref === id && t.status !== 'done') t.status = 'done'
  for (const b of model.bins) if (b.ref === id && b.state === 'reserved') {
    b.state = 'stored'
    b.ref = null
  }
  // Picked pallets go back to stock as putaway from the dispatch area.
  const staged = model.staged.filter((s) => s.ref === id)
  model.staged = model.staged.filter((s) => s.ref !== id)
  for (const s of staged) for (let i = 0; i < s.pallets; i++) createPutaway(s.site, s.sku, `RET-${id}`, 'order')
  o.status = 'cancelled'
  orderLog(o, 'ERP', 'Order cancelled. Reservations released.')
  log('ERP', `${o.id} cancelled.`, { orderId: o.id })
  touch(true)
}

function maybeGenerateOrder() {
  const customer = pick(CUSTOMERS)
  const chilled = rand() < 0.28
  const pool = SALES_PRODUCTS.filter((p) => (chilled ? p.temp === 'chilled' : p.temp === 'ambient'))
  const lineCount = 1 + Math.floor(rand() * Math.min(3, pool.length))
  const cap = chilled ? 16 : 24
  const lines: OrderLine[] = []
  let total = 0
  const skus = [...pool].sort(() => rand() - 0.5).slice(0, lineCount)
  for (const p of skus) {
    const qty = Math.min(cap - total, 2 + Math.floor(rand() * 7))
    if (qty <= 0) break
    lines.push({ sku: p.sku, pallets: qty })
    total += qty
  }
  createOrder({ customerId: customer.id, lines, priority: rand() < 0.15 ? 'urgent' : 'standard' })
}

// ---------------------------------------------------------------- WMS

function freeBin(site: string, zone: 'A' | 'C') {
  return model.bins.find((b) => b.site === site && b.zone === zone && b.state === 'free')
}

function stage(site: string, area: Staged['area'], sku: string, ref: string, delta: number) {
  let s = model.staged.find((x) => x.site === site && x.area === area && x.sku === sku && x.ref === ref)
  if (!s) {
    s = { site, area, sku, ref, pallets: 0 }
    model.staged.push(s)
  }
  s.pallets += delta
  if (s.pallets <= 0) model.staged = model.staged.filter((x) => x !== s)
}

export function createPutaway(site: string, sku: string, ref: string, source: Task['source']): boolean {
  const zone = PRODUCT_BY_SKU[sku].temp === 'chilled' ? 'C' : 'A'
  const bin = freeBin(site, zone)
  if (!bin) return false
  bin.state = 'incoming'
  bin.ref = ref
  stage(site, 'receiving', sku, ref, 1)
  model.tasks.push({ id: `WT-${pad(++model.seq.wt, 6)}`, site, kind: 'putaway', sku, binId: bin.id, ref, source, status: 'open', progress: 0, resource: -1, createdAt: model.clock })
  return true
}

function completeTask(t: Task) {
  t.status = 'done'
  t.doneAt = model.clock
  const bin = model.bins.find((b) => b.id === t.binId)!
  if (t.kind === 'putaway') {
    bin.state = 'stored'
    bin.sku = t.sku
    bin.cases = PRODUCT_BY_SKU[t.sku].casesPerPallet
    bin.receivedAt = model.clock
    bin.ref = null
    stage(t.site, 'receiving', t.sku, t.ref, -1)
    const remaining = model.tasks.some((x) => x.ref === t.ref && x.kind === 'putaway' && x.status !== 'done') || model.staged.some((x) => x.ref === t.ref && x.area === 'receiving')
    if (!remaining && t.source === 'transfer') {
      const o = model.orders.find((x) => x.id === t.ref)
      if (o) orderLog(o, 'WMS', `Putaway complete at ${SITE_BY_ID[t.site].name}. ERP stock updated.`)
      log('WMS', `${t.ref}: putaway complete at ${SITE_BY_ID[t.site].code}. Stock available.`, { orderId: t.ref, site: t.site })
      if (o?.kind === 'import') customsOnImportReceived(o)
    }
  } else {
    bin.state = 'free'
    bin.sku = null
    bin.cases = 0
    bin.ref = null
    stage(t.site, 'dispatch', t.sku, t.ref, 1)
    const o = model.orders.find((x) => x.id === t.ref)
    if (o && o.status === 'picking') {
      o.picked++
      if (o.picked >= o.totalPallets) {
        o.status = 'packing'
        o.packUntil = model.clock + PACK_S
        orderLog(o, 'WMS', 'All pallets picked to the dispatch area. Packing, wrapping and labelling started.')
      }
    }
  }
}

/** Pallets held in receiving for lack of space get a putaway task as soon as a location frees up. */
function retryHeld() {
  for (const st of model.staged) {
    if (st.area !== 'receiving') continue
    const open = model.tasks.filter((t) => t.site === st.site && t.ref === st.ref && t.sku === st.sku && t.kind === 'putaway' && t.status !== 'done').length
    for (let i = open; i < st.pallets; i++) {
      const bin = freeBin(st.site, PRODUCT_BY_SKU[st.sku].temp === 'chilled' ? 'C' : 'A')
      if (!bin) return
      bin.state = 'incoming'
      bin.ref = st.ref
      model.tasks.push({ id: `WT-${pad(++model.seq.wt, 6)}`, site: st.site, kind: 'putaway', sku: st.sku, binId: bin.id, ref: st.ref, source: st.ref.startsWith('PRD-') ? 'production' : 'transfer', status: 'open', progress: 0, resource: -1, createdAt: model.clock })
    }
  }
}

let heldAcc = 0
function runTasks(simDt: number) {
  heldAcc += simDt
  if (heldAcc >= 60) {
    heldAcc = 0
    retryHeld()
  }
  for (const site of SITES) {
    const active = model.tasks.filter((t) => t.site === site.id && t.status === 'active')
    const used = new Set(active.map((t) => t.resource))
    if (active.length < site.forklifts) {
      const open = model.tasks.filter((t) => t.site === site.id && t.status === 'open')
      // Urgent orders first, then oldest
      open.sort((a, b) => urgency(b) - urgency(a) || a.createdAt - b.createdAt)
      for (const t of open) {
        if (active.length >= site.forklifts) break
        let r = 0
        while (used.has(r)) r++
        used.add(r)
        t.status = 'active'
        t.resource = r
        active.push(t)
      }
    }
    for (const t of active) {
      t.progress += simDt / (t.kind === 'pick' ? PICK_S : PUTAWAY_S)
      if (t.progress >= 1) completeTask(t)
    }
  }
  // Drop finished tasks older than two simulated days
  if (model.tasks.length > 1500) model.tasks = model.tasks.filter((t) => t.status !== 'done' || model.clock - (t.doneAt ?? 0) < 6 * 3600)
}

function urgency(t: Task) {
  if (t.kind !== 'pick') return 0
  return model.orders.find((o) => o.id === t.ref)?.priority === 'urgent' ? 1 : 0
}

function produce(hours: number) {
  const site = SITE_BY_ID['cevital-complex']
  let made = 0
  let issued = 0
  for (const p of PRODUCTS) {
    if (p.input) continue
    model.prodAcc[p.sku] = (model.prodAcc[p.sku] ?? 0) + p.ratePerHour * hours
    while (model.prodAcc[p.sku] >= 1) {
      const raw = p.raw
      const need = raw ? p.tonnesPerPallet * 1.04 : 0
      if (raw && model.raw[raw] < need) break
      if (!createPutaway(site.id, p.sku, `PRD-${p.sku}`, 'production')) break
      if (raw) model.raw[raw] -= need
      model.prodAcc[p.sku] -= 1
      made++
      // Bottled products draw imported preforms; every pallet uses stretch film.
      const bottled = p.category === 'Oils' || p.category === 'Beverages'
      model.prodAcc['PKG-PET'] = (model.prodAcc['PKG-PET'] ?? 0) + (bottled ? 1 / 12 : 0)
      model.prodAcc['PKG-FLM'] = (model.prodAcc['PKG-FLM'] ?? 0) + 1 / 24
    }
    model.prodAcc[p.sku] = Math.min(model.prodAcc[p.sku], 3)
  }
  // Issue packaging inputs to the lines: FIFO pallets leave the finished goods store (goods issue to production).
  for (const sku of ['PKG-PET', 'PKG-FLM']) {
    while ((model.prodAcc[sku] ?? 0) >= 1) {
      const bin = model.bins.filter((b) => b.site === site.id && b.state === 'stored' && b.sku === sku).sort((a, b) => a.receivedAt - b.receivedAt)[0]
      if (!bin) {
        model.prodAcc[sku] = Math.min(model.prodAcc[sku], 1)
        break
      }
      bin.state = 'free'
      bin.sku = null
      bin.cases = 0
      model.prodAcc[sku] -= 1
      issued++
    }
  }
  if (made) log('WMS', `Production output: ${made} pallets staged at BJA receiving for putaway.`, { site: site.id })
  if (issued) log('WMS', `${issued} pallets of imported packaging issued to the bottling lines at BJA.`, { site: site.id })
}

function replenish() {
  for (const site of SITES) {
    if (site.kind === 'production') continue
    const open = model.orders.some((o) => o.kind === 'transfer' && o.destSite === site.id && o.status !== 'delivered' && o.status !== 'cancelled')
    if (open) continue
    for (const temp of ['ambient', 'chilled'] as const) {
      if (temp === 'chilled' && !site.coldRacks) continue
      const zone = temp === 'chilled' ? 'C' : 'A'
      const freeBins = model.bins.filter((b) => b.site === site.id && b.zone === zone && b.state === 'free').length
      const lines: OrderLine[] = []
      let total = 0
      const cap = temp === 'chilled' ? TRUCK_CAPACITY.reefer : TRUCK_CAPACITY.semi
      for (const p of SALES_PRODUCTS.filter((x) => x.temp === temp)) {
        const have = availableAt(site.id, p.sku)
        const reorder = temp === 'chilled' ? 3 : site.kind === 'platform' ? 7 : 4
        const target = temp === 'chilled' ? 7 : site.kind === 'platform' ? 16 : 9
        if (have >= reorder) continue
        const qty = Math.min(target - have, cap - total, freeBins - total)
        const spare = availableAt('cevital-complex', p.sku) - 2
        const q = Math.min(qty, spare)
        if (q > 0) {
          lines.push({ sku: p.sku, pallets: q })
          total += q
        }
      }
      if (total >= 4) createTransfer(site.id, lines, temp)
    }
  }
}

// ---------------------------------------------------------------- TMS

function createShipment(order: Order, from?: string) {
  const origin = from ?? order.siteId!
  const route = routeSync(origin, order.destNode)
  const needs = order.kind === 'import' ? 'semi' : needsFor(order.temp, order.totalPallets)
  const durationS = route.distance / speedMps(needs)
  const s: Shipment = {
    id: `SH-26${pad(++model.seq.sh, 5)}`,
    orderId: order.id,
    origin,
    dest: order.destNode,
    truckId: null,
    needs,
    pallets: order.totalPallets,
    status: 'planned',
    createdAt: model.clock,
    distance: route.distance,
    durationS,
    routeSource: route.source,
    cost: Math.round(FREIGHT_FIXED + (route.distance / 1000) * FREIGHT_RATE[needs]),
    progress: 0,
    events: [],
    operator: order.operator,
    carrier: null,
    incidents: [],
  }
  shipEvent(s, 'PLN', order.kind === 'import' ? `Customs release received (ALCES). Container pick-up at ${placeName(origin)}, ${Math.round(route.distance / 1000)} km by road.` : `Order release received from WMS. Planned ${Math.round(route.distance / 1000)} km by road, ${needs} required.`)
  model.shipments.unshift(s)
  order.shipmentId = s.id
  order.status = 'ready'
  order.readyAt ??= model.clock
  orderLog(order, 'TMS', `Shipment ${s.id} planned. Ready for transport assignment.`)
  log('TMS', `${s.id} planned for ${order.id}: ${placeCode(origin)} to ${order.customerId ? CUSTOMER_BY_ID[order.customerId].city : placeCode(order.destNode)}.`, { shipmentId: s.id, orderId: order.id })
  return s
}

/**
 * Candidate trucks for a shipment, best first: right type, NUMILOG own means before partner
 * carriers when one is close enough, then nearest to the origin.
 */
export function truckCandidates(s: Shipment, carrier?: OperatorId) {
  const allowed: TruckType[] = s.needs === 'reefer' ? ['reefer'] : s.needs === 'rigid' ? ['rigid', 'semi'] : ['semi']
  return model.trucks
    .filter((t) => t.status === 'available' && allowed.includes(t.type) && (!carrier || t.operator === carrier))
    .map((t) => ({ truck: t, deadhead: siteDistance(t.location, s.origin) }))
    .sort((a, b) => {
      // A partner truck is only preferred when it saves more than 150 km of empty running.
      const pa = a.truck.operator === 'NUMILOG' ? 0 : 150_000
      const pb = b.truck.operator === 'NUMILOG' ? 0 : 150_000
      return a.deadhead + pa - (b.deadhead + pb) || allowed.indexOf(a.truck.type) - allowed.indexOf(b.truck.type)
    })
}

export function assignTruck(shipmentId: string, truckId?: string): boolean {
  const s = model.shipments.find((x) => x.id === shipmentId)
  if (!s || s.status !== 'planned') return false
  const candidates = truckCandidates(s)
  const choice = truckId ? candidates.find((c) => c.truck.id === truckId) : candidates[0]
  if (!choice) {
    if (!s.events.some((e) => e.code === 'WAIT')) shipEvent(s, 'WAIT', `No ${s.needs} truck available. Waiting for the next free vehicle.`)
    return false
  }
  const t = choice.truck
  const order = model.orders.find((o) => o.id === s.orderId)!
  t.shipmentId = s.id
  s.truckId = t.id
  s.carrier = t.operator
  s.status = 'assigned'
  order.status = 'assigned'
  if (choice.deadhead > 2000) {
    t.status = 'positioning'
    t.until = model.clock + choice.deadhead / speedMps(t.type)
    shipEvent(s, 'ASG', `${t.id} assigned. Positioning ${Math.round(choice.deadhead / 1000)} km from ${placeCode(t.location)}.`)
  } else {
    t.status = 'loading'
    t.until = model.clock + LOAD_S
    s.status = 'loading'
    order.status = 'loading'
    shipEvent(s, 'ASG', `${t.id} assigned and docked at ${placeCode(s.origin)}. Loading.`)
  }
  orderLog(order, 'TMS', `Truck ${t.id} (${VEHICLE_TYPES[t.type].label}) assigned to ${s.id}. Carrier: ${t.operator === 'NUMILOG' ? 'NUMILOG' : 'partner carrier'}.`)
  log('TMS', `${t.id} assigned to ${s.id}.`, { shipmentId: s.id, truckId: t.id, orderId: order.id })
  touch(true)
  return true
}

function dispatchShipment(s: Shipment, t: Truck) {
  const order = model.orders.find((o) => o.id === s.orderId)!
  s.status = 'in-transit'
  s.departedAt = model.clock
  s.etaAt = model.clock + s.durationS
  s.progress = 0
  t.status = 'in-transit'
  order.status = 'in-transit'
  model.staged = model.staged.filter((x) => !(x.ref === order.id && x.area === 'dispatch'))
  shipEvent(s, 'DEP', `Departed ${placeName(s.origin)}. ETA ${Math.round(s.durationS / 3600)} h.`)
  orderLog(order, 'TMS', `Shipment ${s.id} departed with ${t.id}. Goods issue posted in ERP.`)
  log('TMS', `${t.id} departed ${placeCode(s.origin)} with ${s.id}.`, { shipmentId: s.id, truckId: t.id, orderId: order.id })
  if (!virtual) spawnTruck(s)
}

function spawnTruck(s: Shipment) {
  const t = model.trucks.find((x) => x.id === s.truckId)
  if (!t) return
  const route = routeSync(s.origin, s.dest)
  engine.addOpsVehicle({ id: t.id, type: t.type, cargo: `${s.id} · ${s.orderId} · ${s.pallets} pallets`, livery: t.operator === 'NUMILOG' ? 'numilog' : 'partner', legs: [{ from: s.origin, to: s.dest, mode: 'road', route }], startDistance: s.progress })
}

function deliver(s: Shipment) {
  if (s.status !== 'in-transit') return
  const t = model.trucks.find((x) => x.id === s.truckId)!
  const order = model.orders.find((o) => o.id === s.orderId)!
  s.status = 'delivered'
  s.deliveredAt = model.clock
  s.progress = s.distance
  s.fuelL = Math.round((s.distance / 1000) * (FUEL_L_PER_100[t.type] / 100))
  t.fuelL += s.fuelL
  order.status = 'delivered'
  order.deliveredAt = model.clock
  order.onTime = model.clock <= order.promisedBy
  shipEvent(s, 'D1', `Delivered${order.onTime ? ' on time' : ' late'}. Proof of delivery recorded.`)
  orderLog(order, 'TMS', `Delivered by ${t.id}${order.onTime ? ', on time' : ', after the promised time'}.`)
  orderLog(order, 'ERP', order.kind === 'transfer' ? 'Transfer received; inbound putaway created.' : order.kind === 'import' ? 'Import cargo received at the warehouse; inbound putaway created.' : order.kind === 'export' ? 'Goods delivered to the port for loading. Export goods issue posted.' : 'Order completed. Invoice released.')
  log('TMS', `${s.id} delivered to ${order.customerId ? CUSTOMER_BY_ID[order.customerId].city : placeCode(order.destNode)}${order.onTime ? '' : ' (late)'}.`, { shipmentId: s.id, truckId: t.id, orderId: order.id })
  if (order.kind === 'transfer' || order.kind === 'import') {
    let held = 0
    for (const l of order.lines)
      for (let i = 0; i < l.pallets; i++)
        if (!createPutaway(order.destNode, l.sku, order.id, 'transfer')) {
          stage(order.destNode, 'receiving', l.sku, order.id, 1)
          held++
        }
    if (held) log('WMS', `${order.id}: ${held} pallets held in receiving, no free storage location at ${placeCode(order.destNode)}.`, { orderId: order.id, site: order.destNode })
    if (order.kind === 'import' && held === order.totalPallets) customsOnImportReceived(order)
  }
  if (order.kind === 'export') customsOnExportDelivered(order)
  t.km += Math.round(s.distance / 1000)
  t.deliveries++
  t.status = 'returning'
  t.location = s.dest
  t.until = model.clock + s.durationS
  t.shipmentId = null
  if (!virtual) {
    const id = t.id
    setTimeout(() => {
      if (model.trucks.find((x) => x.id === id)?.status !== 'in-transit') engine.removeVehicle(id)
    }, 5000)
  }
  touch(true)
}

function runTransport() {
  for (const t of model.trucks) {
    if (t.status === 'positioning' && model.clock >= t.until) {
      const s = model.shipments.find((x) => x.id === t.shipmentId)
      if (!s) {
        t.status = 'available'
        continue
      }
      t.location = s.origin
      t.status = 'loading'
      t.until = model.clock + LOAD_S
      s.status = 'loading'
      const order = model.orders.find((o) => o.id === s.orderId)
      if (order) order.status = 'loading'
      shipEvent(s, 'AD', `${t.id} arrived at ${placeCode(s.origin)}. Loading.`)
    } else if (t.status === 'loading' && model.clock >= t.until) {
      const s = model.shipments.find((x) => x.id === t.shipmentId)
      if (s) dispatchShipment(s, t)
      else t.status = 'available'
    } else if (t.status === 'returning' && model.clock >= t.until) {
      t.status = 'available'
      t.location = t.home
    }
  }
  for (const s of model.shipments) {
    if (s.status !== 'in-transit') continue
    if (virtual) {
      s.progress = Math.min(s.distance, ((model.clock - (s.departedAt ?? model.clock)) / s.durationS) * s.distance)
      if (model.clock >= (s.etaAt ?? 0)) deliver(s)
    } else {
      const v = engine.getVehicle(s.truckId!)
      if (v) s.progress = engine.getDistanceOnLeg(s.truckId!)
      // Safety net if the 3D vehicle is missing (for example after a reload error)
      else if (model.clock > (s.etaAt ?? 0) + 2 * 3600) deliver(s)
      else spawnTruck(s)
    }
  }
}

// ---------------------------------------------------------------- maritime

export function laneOf(vesselId: string) {
  return SEA_LANES.find((l) => l.id === VESSEL_BY_ID[vesselId].lane)!
}

/** Name of the berth a vessel uses: the Cevital bulk terminal or the port's container terminal. */
export function terminalOf(v: Voyage) {
  return VESSEL_BY_ID[v.vesselId].cargo === 'CNT' ? `container terminal, ${placeName(v.port)}` : 'Cevital terminal, port of Béjaïa'
}

export function scheduleVoyage(vesselId: string, departAt: number, initial?: 'at-sea' | 'discharging', progress = 0) {
  const profile = VESSEL_BY_ID[vesselId]
  const lane = laneOf(vesselId)
  const route = seaRoute(lane.waypoints)
  const v: Voyage = {
    vesselId,
    voyage: `V26-${pad(++model.seq.vy, 3)}`,
    status: 'scheduled',
    departAt,
    discharged: 0,
    progress: 0,
    distance: route.distance,
    inbound: `IBD-26${pad(++model.seq.ib, 4)}`,
    events: [{ at: model.clock, code: 'SCH', text: `Voyage scheduled from ${profile.originPort}. Mediterranean leg enters at ${lane.gateway}.` }],
    port: lane.port,
    bonded: 0,
    cnDone: 0,
  }
  model.voyages = model.voyages.filter((x) => !(x.vesselId === vesselId && x.status !== 'completed'))
  model.voyages.unshift(v)
  if (initial === 'at-sea') {
    v.status = 'at-sea'
    v.progress = route.distance * progress
    v.events.push({ at: departAt, code: 'ENT', text: `Entered the Mediterranean leg at ${lane.gateway}.` })
    customsOnDeparture(v)
  } else if (initial === 'discharging') {
    v.status = 'discharging'
    v.arrivedAt = departAt
    v.berthAt = departAt
    v.discharged = Math.round(profile.tonnes * 0.38)
    v.events.push({ at: departAt, code: 'ARR', text: 'Berthed at the Cevital terminal, port of Béjaïa.' }, { at: departAt, code: 'DIS', text: `Discharge started at ${DISCHARGE_TONNES_PER_HOUR.toLocaleString('en-US')} t/h.` })
    // Cleared before the simulation starts: manifest and declaration already processed.
    customsOnDeparture(v, true)
  }
  if (model.voyages.length > 24) model.voyages.length = 24
  return v
}

function vesselLabel(v: Voyage) {
  const profile = VESSEL_BY_ID[v.vesselId]
  return profile.cargo === 'CNT' ? `${v.voyage} · containers · ${profile.consignment!.length} for Cevital` : `${v.voyage} · ${RAW_MATERIALS[profile.cargo].name} · ${profile.tonnes.toLocaleString('en-US')} t`
}

function spawnVessel(v: Voyage) {
  const lane = laneOf(v.vesselId)
  engine.addOpsVehicle({ id: v.vesselId, type: 'vessel', cargo: vesselLabel(v), legs: [{ from: 'sea', to: lane.port, mode: 'sea', route: seaRoute(lane.waypoints) }], startDistance: v.progress })
}

function berthBusy(v: Voyage) {
  const container = VESSEL_BY_ID[v.vesselId].cargo === 'CNT'
  return model.voyages.some((x) => x !== v && x.status === 'discharging' && (VESSEL_BY_ID[x.vesselId].cargo === 'CNT') === container && x.port === v.port)
}

function vesselArrived(v: Voyage) {
  v.arrivedAt = model.clock
  v.progress = v.distance
  const profile = VESSEL_BY_ID[v.vesselId]
  customsOnArrival(v)
  if (berthBusy(v)) {
    v.status = 'anchored'
    v.events.push({ at: model.clock, code: 'ANC', text: `Arrived off ${placeName(v.port)}. Anchored, waiting for the ${terminalOf(v)}.` })
    log('MAR', `${profile.name} anchored off ${placeName(v.port)}, berth occupied.`, { vesselId: v.vesselId })
  } else {
    berth(v)
  }
}

function berth(v: Voyage) {
  const profile = VESSEL_BY_ID[v.vesselId]
  v.status = 'discharging'
  v.berthAt = model.clock
  if (profile.cargo === 'CNT') {
    v.events.push({ at: model.clock, code: 'ARR', text: `Berthed at the ${terminalOf(v)}.` }, { at: model.clock, code: 'DIS', text: `Container discharge started, about ${CONTAINER_MOVES_PER_HOUR} moves per hour. Cevital containers go to the customs yard.` })
    log('MAR', `${profile.name} berthed at ${placeName(v.port)}. Container discharge started (${v.inbound}).`, { vesselId: v.vesselId })
  } else {
    v.events.push({ at: model.clock, code: 'ARR', text: 'Berthed at the Cevital terminal, port of Béjaïa.' }, { at: model.clock, code: 'DIS', text: `Discharge started at ${DISCHARGE_TONNES_PER_HOUR.toLocaleString('en-US')} t/h into the complex silos (${v.inbound}).` })
    log('MAR', `${profile.name} berthed at Béjaïa. Inbound ${v.inbound} opened in WMS.`, { vesselId: v.vesselId, site: 'cevital-complex' })
  }
  customsOnBerth(v)
}

/** Silo room left for a raw material, counting stock still under customs control. */
function siloRoom(key: RawKey) {
  let bonded = 0
  for (const v of model.voyages) if (VESSEL_BY_ID[v.vesselId].cargo === key) bonded += v.bonded
  return RAW_MATERIALS[key].capacity - model.raw[key] - bonded
}

/** Customs release of bulk cargo: bonded tonnes become usable raw material stock in ERP. */
export function releaseBonded(v: Voyage) {
  const profile = VESSEL_BY_ID[v.vesselId]
  if (profile.cargo === 'CNT' || v.bonded <= 0) return
  model.raw[profile.cargo] += v.bonded
  log('ERP', `${Math.round(v.bonded).toLocaleString('en-US')} t of ${RAW_MATERIALS[profile.cargo].name.toLowerCase()} released from customs control into raw material stock.`, { vesselId: v.vesselId, site: 'cevital-complex' })
  v.bonded = 0
}

function finishVoyage(v: Voyage) {
  const profile = VESSEL_BY_ID[v.vesselId]
  v.status = 'completed'
  v.completedAt = model.clock
  if (profile.cargo === 'CNT') {
    v.events.push({ at: model.clock, code: 'CMP', text: `Container operations complete. ${profile.consignment!.length} Cevital containers in the customs yard.` })
    log('MAR', `${profile.name} sailed from ${placeName(v.port)}. ${v.inbound} closed.`, { vesselId: v.vesselId })
  } else {
    v.events.push({ at: model.clock, code: 'CMP', text: `Discharge complete: ${Math.round(v.discharged).toLocaleString('en-US')} t received. ERP raw material stock updated.` })
    log('MAR', `${profile.name} discharge complete, ${Math.round(v.discharged).toLocaleString('en-US')} t into silos. ${v.inbound} closed.`, { vesselId: v.vesselId, site: 'cevital-complex' })
  }
  if (!virtual) setTimeout(() => engine.removeVehicle(v.vesselId), 3000)
  // Next voyage of the same charter: bulk 1 to 2 simulated days later, container feeders every 2 to 3 days.
  if (!parked) scheduleVoyage(v.vesselId, model.clock + (profile.cargo === 'CNT' ? 40 + rand() * 24 : 24 + rand() * 24) * 3600)
  const waiting = model.voyages.filter((x) => x.status === 'anchored' && !berthBusy(x)).sort((a, b) => (a.arrivedAt ?? 0) - (b.arrivedAt ?? 0))[0]
  if (waiting) berth(waiting)
}

function runMaritime(simDt: number) {
  for (const v of [...model.voyages]) {
    const profile = VESSEL_BY_ID[v.vesselId]
    if (v.status === 'scheduled' && model.clock >= v.departAt) {
      v.status = 'at-sea'
      v.progress = 0
      v.events.push({ at: model.clock, code: 'ENT', text: 'Entered the Mediterranean leg.' })
      log('MAR', `${profile.name} (${v.voyage}) en route to ${placeName(v.port)} with ${profile.cargo === 'CNT' ? `${profile.teu} containers` : `${profile.tonnes.toLocaleString('en-US')} t`}.`, { vesselId: v.vesselId })
      customsOnDeparture(v)
      if (!virtual) spawnVessel(v)
    } else if (v.status === 'at-sea') {
      if (virtual) {
        v.progress += speedMps('vessel') * simDt
        if (v.progress >= v.distance) vesselArrived(v)
      } else if (engine.getVehicle(v.vesselId)) {
        v.progress = engine.getDistanceOnLeg(v.vesselId)
      } else {
        spawnVessel(v)
      }
    } else if (v.status === 'discharging') {
      if (profile.cargo === 'CNT') {
        v.discharged = Math.min(profile.teu!, v.discharged + (CONTAINER_MOVES_PER_HOUR * simDt) / 3600)
        // Cevital containers are spread through the stow plan.
        const n = profile.consignment!.length
        const done = Math.min(n, Math.floor((v.discharged / profile.teu!) * (n + 1)))
        if (done > v.cnDone) {
          v.cnDone = done
          v.events.push({ at: model.clock, code: 'YRD', text: `Cevital container ${done} of ${n} discharged to the customs yard.` })
        }
        if (v.discharged >= profile.teu! - 0.01) {
          v.cnDone = n
          finishVoyage(v)
        }
        continue
      }
      const amount = Math.min(profile.tonnes - v.discharged, (DISCHARGE_TONNES_PER_HOUR * simDt) / 3600)
      const room = siloRoom(profile.cargo)
      const take = Math.max(0, Math.min(amount, room))
      v.discharged += take
      // Until customs releases the cargo it stays bonded and cannot feed production.
      if (isVoyageReleased(v)) model.raw[profile.cargo] += take
      else v.bonded += take
      if (v.discharged >= profile.tonnes - 0.5 || (room <= 0 && amount > 0)) finishVoyage(v)
    }
  }
}

// ---------------------------------------------------------------- main loop

function process(simDt: number) {
  runTasks(simDt)
  runMaritime(simDt)
  runCustoms()
  // Packing timers and TMS hand-off
  for (const o of model.orders) {
    if (o.status === 'packing' && model.clock >= (o.packUntil ?? 0)) {
      orderLog(o, 'WMS', 'Packed and staged at the dispatch dock. Status: ready for transport.')
      if (parked) {
        // Presentation: the TMS scene plans the mission itself, in front of the audience.
        o.status = 'ready'
        o.readyAt = model.clock
        log('WMS', `${o.id} packed and staged at the dispatch dock.`, { orderId: o.id, site: o.siteId ?? undefined })
        touch(true)
        continue
      }
      const s = createShipment(o)
      if (model.settings.autopilot) assignTruck(s.id)
    }
  }
  runTransport()
  // Presentation: no production batches, replenishment, generated orders or KPI history in the background.
  if (parked) return
  const t = model.timers
  t.alloc += simDt
  t.prod += simDt
  t.repl += simDt
  t.gen += simDt
  if (t.prod >= 15 * 60) {
    produce(t.prod / 3600)
    t.prod = 0
  }
  if (t.alloc >= 10 * 60) {
    t.alloc = 0
    if (model.settings.autopilot) {
      for (const o of [...model.orders].reverse()) if (o.status === 'new' || o.status === 'backorder') allocate(o)
      for (const s of model.shipments) if (s.status === 'planned') assignTruck(s.id)
    }
  }
  if (t.repl >= 60 * 60) {
    t.repl = 0
    if (model.settings.autopilot) replenish()
  }
  t.snap += simDt
  if (t.snap >= 3600) {
    t.snap = 0
    snapshot()
  }
  if (model.settings.generator && t.gen >= 50 * 60) {
    t.gen = -rand() * 30 * 60
    maybeGenerateOrder()
  }
  // Keep the order book to a reasonable size
  if (model.orders.length > 500) {
    const keep = model.orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
    const done = model.orders.filter((o) => o.status === 'delivered' || o.status === 'cancelled').slice(0, 500 - keep.length)
    model.orders = [...keep, ...done].sort((a, b) => b.createdAt - a.createdAt)
    const ids = new Set(model.orders.map((o) => o.id))
    model.shipments = model.shipments.filter((s) => ids.has(s.orderId))
  }
}

function snapshot() {
  let inv = 0
  const occ = SITES.map((site) => {
    let used = 0
    let cap = 0
    for (const b of model.bins) {
      if (b.site !== site.id) continue
      cap++
      if (b.state !== 'free') used++
      if (b.state === 'stored' || b.state === 'reserved') inv++
    }
    return cap ? Math.round((used / cap) * 1000) : 0
  })
  model.snapshots.push({
    at: model.clock,
    occ,
    inv,
    raw: [Math.round(model.raw['RAW-SUG']), Math.round(model.raw['RAW-OIL'])],
    bonded: Math.round(model.voyages.reduce((a, v) => a + v.bonded, 0)),
    active: model.trucks.filter((x) => x.status !== 'available').length,
    transit: model.trucks.filter((x) => x.status === 'in-transit').length,
    backlog: model.orders.filter((o) => o.status === 'backorder').length,
    customs: model.declarations.filter((d) => !['released', 'transferred', 'closed', 'rejected', 'draft'].includes(d.status)).length,
  })
  if (model.snapshots.length > 24 * 7) model.snapshots.splice(0, model.snapshots.length - 24 * 7)
  if (model.declarations.length > 160) model.declarations = model.declarations.filter((d, i) => i < 120 || !['closed', 'rejected'].includes(d.status))
  if (model.manifests.length > 60) model.manifests.length = 60
}

// ---------------------------------------------------------------- lifecycle

let started = false

export async function initOps() {
  if (started) return
  started = true
  await loadRoads()
  let loaded: OpsModel | null = null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as OpsModel
      if (parsed.schema === SCHEMA) loaded = parsed
    }
  } catch {
    loaded = null
  }
  model = loaded ?? seed()
  engine.setClock(model.clock)
  // Rebuild vehicles that were travelling when the page was closed.
  for (const s of model.shipments) if (s.status === 'in-transit') spawnTruck(s)
  for (const v of model.voyages) if (v.status === 'at-sea') spawnVessel(v)
  for (const v of model.voyages) if (v.status === 'discharging') berthMarker(v)

  engine.onTick((simDt, clock) => {
    model.clock = clock
    process(simDt)
    touch()
  })
  onDelay((vehicleId, hours) => {
    const s = model.shipments.find((x) => x.truckId === vehicleId && x.status === 'in-transit')
    if (!s) return
    const text = `Road incident: ${hours} h delay reported by the driver.`
    s.incidents.push({ at: model.clock, text })
    shipEvent(s, 'INC', text)
    s.etaAt = (s.etaAt ?? model.clock) + hours * 3600
    log('TMS', `${s.id}: incident, ${hours} h delay on ${vehicleId}.`, { shipmentId: s.id, truckId: vehicleId, orderId: s.orderId })
    touch(true)
  })
  engine.onArrival((vehicleId, _loc, final, kind) => {
    if (kind !== 'ops' || !final) return
    const s = model.shipments.find((x) => x.truckId === vehicleId && x.status === 'in-transit')
    if (s) return deliver(s)
    const v = model.voyages.find((x) => x.vesselId === vehicleId && x.status === 'at-sea')
    if (v) {
      vesselArrived(v)
      touch(true)
    }
  })
  setInterval(save, 3000)
  window.addEventListener('beforeunload', save)
  useOps.setState({ ready: true, version: useOps.getState().version + 1 })
}

/** Keep a berthed vessel visible at the quay after a reload. */
function berthMarker(v: Voyage) {
  const lane = laneOf(v.vesselId)
  const route = seaRoute(lane.waypoints)
  engine.addOpsVehicle({ id: v.vesselId, type: 'vessel', cargo: `${v.voyage} · discharging`, legs: [{ from: 'sea', to: lane.port, mode: 'sea', route }], startDistance: route.distance - 1 })
}

function save() {
  if (!dirty || !model || parked) return
  dirty = false
  model.clock = engine.getClock()
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(model))
  } catch {
    // Storage full or blocked; the session continues in memory.
  }
}

/** Remove every ops vehicle from the 3D engine, then rebuild the ones the current model has on the move. */
function rebuildVehicles(previous: OpsModel | null) {
  for (const t of previous?.trucks ?? model.trucks) engine.removeVehicle(t.id)
  for (const v of VESSELS) engine.removeVehicle(v.id)
  engine.setClock(model.clock)
  for (const s of model.shipments) if (s.status === 'in-transit') spawnTruck(s)
  for (const v of model.voyages) if (v.status === 'at-sea') spawnVessel(v)
  for (const v of model.voyages) if (v.status === 'discharging') berthMarker(v)
}

/**
 * Start an isolated presentation session. The real model is parked unchanged (not saved, not
 * ticked); the session keeps sites, products, ports, fleet and stored inventory, with empty
 * orders, shipments, deliveries, declarations, missions, events and KPI history.
 */
export function enterPresentation() {
  if (parked || !model) return
  save()
  parked = model
  parkedEngine = { speed: useSim.getState().speed, keepAlive: useSim.getState().clockRunning }
  const base = JSON.parse(JSON.stringify(model)) as OpsModel
  for (const b of base.bins) {
    if (b.state === 'reserved') b.state = 'stored'
    if (b.state === 'incoming') {
      b.state = 'free'
      b.sku = null
      b.cases = 0
    }
    b.ref = null
  }
  // The session starts with the Béjaïa complex at an operating level so the scenario's inbound
  // container and production batch have storage room (session copy only; real data untouched).
  const free = (zone: 'A' | 'C') => base.bins.filter((b) => b.site === 'cevital-complex' && b.zone === zone && b.state === 'free').length
  const surplus = base.bins.filter((b) => b.site === 'cevital-complex' && b.zone === 'A' && b.state === 'stored' && b.sku !== 'OIL-ELIO5' && b.sku !== 'PKG-PET').sort((a, b) => b.receivedAt - a.receivedAt)
  while (free('A') < 60 && surplus.length) {
    const b = surplus.shift()!
    b.state = 'free'
    b.sku = null
    b.cases = 0
  }
  model = {
    ...base,
    seq: { so: 0, to: 0, sh: 0, wt: 0, ev: 0, vy: 0, ib: 0, im: 0, ex: 0, dec: 0, man: 0, doc: 0, pay: 0, e2e: 0 },
    orders: [],
    tasks: [],
    staged: [],
    shipments: [],
    voyages: [],
    manifests: [],
    declarations: [],
    snapshots: [],
    events: [],
    scenario: null,
    settings: { autopilot: false, generator: false },
    timers: { gen: 0, repl: 0, prod: 0, alloc: 0, snap: 0 },
    trucks: base.trucks.map((t) => ({ ...t, status: 'available', shipmentId: null, until: 0, location: t.home, deliveries: 0, fuelL: 0 })),
  }
  rebuildVehicles(parked)
  log('ERP', 'Presentation session started: isolated data, empty order book.')
  touch(true)
}

/** Serialise the presentation session so a scene can be replayed from its starting state. */
export function presentationSnapshot() {
  return JSON.stringify(model)
}

export function restorePresentation(snapshot: string) {
  if (!parked) return
  const previous = model
  model = JSON.parse(snapshot) as OpsModel
  rebuildVehicles(previous)
  touch(true)
}

/** End the session: discard it and give the real model, its vehicles and clock back. */
export function exitPresentation() {
  if (!parked) return
  const previous = model
  model = parked
  parked = null
  rebuildVehicles(previous)
  if (parkedEngine) {
    engine.setSpeed(parkedEngine.speed)
    engine.setKeepAlive(parkedEngine.keepAlive)
  }
  parkedEngine = null
  touch(true)
}

/** Plan the TMS mission for a packed order (presentation TMS scene). */
export function planShipmentFor(orderId: string) {
  const o = model.orders.find((x) => x.id === orderId)
  if (!o || o.status !== 'ready' || o.shipmentId || !o.siteId) return null
  const s = createShipment(o)
  touch(true)
  return s
}

/**
 * Production batch at the Béjaïa complex: crude oil and imported preforms become finished pallets,
 * put away by the existing WMS forklifts. Returns the quantities before and after.
 */
export function produceBatch(sku: string, pallets: number) {
  const site = 'cevital-complex'
  const p = PRODUCT_BY_SKU[sku]
  const before = { raw: p.raw ? model.raw[p.raw] : 0, pet: availableAt(site, 'PKG-PET'), finished: availableAt(site, sku) }
  let made = 0
  for (let i = 0; i < pallets; i++) {
    if (p.raw && model.raw[p.raw] < p.tonnesPerPallet * 1.04) break
    if (!createPutaway(site, sku, `PRD-${sku}`, 'production')) break
    if (p.raw) model.raw[p.raw] -= p.tonnesPerPallet * 1.04
    made++
  }
  // The newest preform pallet (the one just imported) goes to the bottling line.
  const pet = model.bins.filter((b) => b.site === site && b.state === 'stored' && b.sku === 'PKG-PET').sort((a, b) => b.receivedAt - a.receivedAt)[0]
  if (pet) {
    pet.state = 'free'
    pet.sku = null
    pet.cases = 0
  }
  log('WMS', `Production batch: ${made} pallets of ${p.name} staged at BJA receiving; ${pet ? 1 : 0} pallet of imported preforms issued to the bottling line.`, { site, sku })
  touch(true)
  return { made, before, rawKey: p.raw }
}

export function resetOps() {
  for (const t of model.trucks) engine.removeVehicle(t.id)
  for (const v of VESSELS) engine.removeVehicle(v.id)
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  model = seed()
  engine.setClock(model.clock)
  for (const s of model.shipments) if (s.status === 'in-transit') spawnTruck(s)
  for (const v of model.voyages) if (v.status === 'at-sea') spawnVessel(v)
  for (const v of model.voyages) if (v.status === 'discharging') berthMarker(v)
  dirty = true
  save()
  touch(true)
}

export function setOpsSettings(patch: Partial<OpsModel['settings']>) {
  model.settings = { ...model.settings, ...patch }
  log('ERP', `Settings changed: autopilot ${model.settings.autopilot ? 'on' : 'off'}, order generator ${model.settings.generator ? 'on' : 'off'}.`)
  touch(true)
}

/** WMS action: run one production batch now (receipt into the finished goods store). */
export function runProductionNow() {
  produce(2)
  touch(true)
}

export function planShipment(orderId: string) {
  const o = model.orders.find((x) => x.id === orderId)
  if (!o) return
  if (o.status === 'new' || o.status === 'backorder') allocate(o)
  else if (o.status === 'ready' && o.shipmentId) assignTruck(o.shipmentId)
  touch(true)
}

export function scheduleNextVoyage(vesselId: string) {
  const busy = model.voyages.some((v) => v.vesselId === vesselId && ['at-sea', 'anchored', 'discharging'].includes(v.status))
  if (busy) return false
  const v = scheduleVoyage(vesselId, model.clock + 60)
  log('MAR', `${VESSEL_BY_ID[vesselId].name}: voyage ${v.voyage} released by planner.`, { vesselId })
  touch(true)
  return true
}
