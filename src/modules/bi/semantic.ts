import { CUSTOMER_BY_ID, DIESEL_DZD, FREIGHT_RATE, HANDLING_DZD, PRODUCT_BY_SKU, SITES, SITE_BY_ID, VESSEL_BY_ID, type OperatorId } from '../../ops/catalog'
import type { OpsModel } from '../../ops/model'
import { nodeWilaya } from '../../data/nodes'
import { WILAYA_BY_CODE } from '../../data/wilayas'
import { placeCode } from '../../ops/places'

/**
 * Semantic model for the Power BI-inspired reports. Every row is derived from the shared
 * operational model (ERP orders, WMS tasks and bins, TMS shipments, maritime voyages, ALCES
 * declarations): nothing here is random, so a delivery, a putaway or a release note changes the
 * figures on the next refresh.
 */

export type Region = 'Centre' | 'East' | 'West' | 'South'
const REGION_CODES: Record<Region, number[]> = {
  Centre: [9, 10, 15, 16, 26, 28, 35, 42, 44],
  East: [4, 5, 6, 12, 18, 19, 21, 23, 24, 25, 34, 36, 40, 41, 43],
  West: [2, 13, 14, 20, 22, 27, 29, 31, 38, 46, 48],
  South: [1, 3, 7, 8, 11, 17, 30, 32, 33, 37, 39, 45, 47, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58],
}
export const REGIONS = Object.keys(REGION_CODES) as Region[]
export function regionOf(code: number | null): Region {
  if (!code) return 'Centre'
  for (const r of REGIONS) if (REGION_CODES[r].includes(code)) return r
  return 'South'
}
export const wilayaName = (code: number) => WILAYA_BY_CODE[code]?.name ?? `W${code}`

export type Field = 'region' | 'wilaya' | 'category' | 'site' | 'carrier' | 'channel' | 'customer' | 'circuit' | 'vessel' | 'kind' | 'status' | 'lane' | 'sku'

export interface LineRow {
  date: number
  orderId: string
  kind: string
  status: string
  delivered?: number
  onTime?: boolean
  region: Region
  wilaya: number
  customer: string
  channel: string
  site: string
  siteOp: string
  carrier: string
  category: string
  sku: string
  pallets: number
  value: number
  leadH?: number
  prepH?: number
}

export interface ShipRow {
  date: number
  id: string
  orderId: string
  kind: string
  status: string
  delivered?: number
  region: Region
  wilaya: number
  site: string
  carrier: string
  lane: string
  km: number
  cost: number
  fuel: number
  durH?: number
  onTime?: boolean
  late: boolean
  incidents: number
  pallets: number
  truck: string
}

export interface TaskRow {
  date: number
  site: string
  siteOp: string
  kind: 'pick' | 'putaway'
  source: string
  sku: string
  category: string
}

export interface StockRow {
  site: string
  siteOp: string
  sku: string
  category: string
  available: number
  reserved: number
  incoming: number
}

export interface VoyRow {
  date: number
  vessel: string
  voyage: string
  kind: string
  port: string
  status: string
  qty: number
  unit: string
  discharged: number
  progress: number
  waitH?: number
  arrived?: number
  berth?: number
  done?: number
  cost: number
}

export interface DeclRow {
  date: number
  id: string
  flow: string
  status: string
  circuit: string
  port: string
  hsChapter: string
  dd: number
  tva: number
  value: number
  durH?: number
  delayH?: number
  released: boolean
  inspected: boolean
  qty: number
  unit: string
}

export interface SiteRow {
  site: string
  name: string
  operator: OperatorId
  capacity: number
  stored: number
  reserved: number
  incoming: number
  openPicks: number
  openPutaway: number
  dispatch: number
  forklifts: number
}

export interface Dataset {
  at: number
  sites: SiteRow[]
  minDate: number
  lines: LineRow[]
  ships: ShipRow[]
  tasks: TaskRow[]
  stock: StockRow[]
  voyages: VoyRow[]
  decls: DeclRow[]
  snapshots: OpsModel['snapshots']
  trucks: { id: string; operator: OperatorId; status: string; home: string; type: string; km: number; fuel: number }[]
  fleetTotal: number
}

export function buildDataset(m: OpsModel): Dataset {
  const shipBy = new Map(m.shipments.map((s) => [s.id, s]))
  const truckBy = new Map(m.trucks.map((t) => [t.id, t]))
  const lines: LineRow[] = []
  for (const o of m.orders) {
    if (o.status === 'cancelled') continue
    const s = o.shipmentId ? shipBy.get(o.shipmentId) : undefined
    const cust = o.customerId ? CUSTOMER_BY_ID[o.customerId] : null
    const wil = cust ? cust.wilayaCode : nodeWilaya(o.destNode) ?? 16
    const site = o.siteId ? SITE_BY_ID[o.siteId].code : o.originNode ? placeCode(o.originNode) : ''
    for (const l of o.lines) {
      const p = PRODUCT_BY_SKU[l.sku]
      lines.push({
        date: o.createdAt,
        orderId: o.id,
        kind: o.kind,
        status: o.status,
        delivered: o.deliveredAt,
        onTime: o.onTime,
        region: regionOf(wil),
        wilaya: wil,
        customer: cust?.name ?? (o.kind === 'import' ? 'Import receipt' : o.kind === 'export' ? 'Export' : 'Internal transfer'),
        channel: cust?.channel ?? (o.kind === 'transfer' ? 'Replenishment' : o.kind === 'import' ? 'Import' : 'Export'),
        site,
        siteOp: SITE_BY_ID[o.siteId ?? '']?.operator ?? 'NUMILOG',
        carrier: s?.carrier ?? '',
        category: p.category,
        sku: l.sku,
        pallets: l.pallets,
        value: l.pallets * p.casesPerPallet * p.pricePerCase,
        leadH: o.deliveredAt ? (o.deliveredAt - o.createdAt) / 3600 : undefined,
        prepH: o.releasedAt && o.readyAt ? (o.readyAt - o.releasedAt) / 3600 : undefined,
      })
    }
  }
  const ships: ShipRow[] = m.shipments.map((s) => {
    const o = m.orders.find((x) => x.id === s.orderId)
    const wil = o?.customerId ? CUSTOMER_BY_ID[o.customerId].wilayaCode : nodeWilaya(s.dest) ?? 16
    const t = s.truckId ? truckBy.get(s.truckId) : undefined
    const fuel = s.fuelL ?? 0
    return {
      date: s.createdAt,
      id: s.id,
      orderId: s.orderId,
      kind: o?.kind ?? 'sales',
      status: s.status,
      delivered: s.deliveredAt,
      region: regionOf(wil),
      wilaya: wil,
      site: placeCode(s.origin),
      carrier: s.carrier ?? 'Unassigned',
      lane: `${placeCode(s.origin)} → ${o?.customerId ? CUSTOMER_BY_ID[o.customerId].city : placeCode(s.dest)}`,
      km: s.distance / 1000,
      cost: s.cost,
      fuel,
      durH: s.deliveredAt && s.departedAt ? (s.deliveredAt - s.departedAt) / 3600 : undefined,
      onTime: o?.onTime,
      late: o?.onTime === false || s.incidents.length > 0 || (s.status !== 'delivered' && Boolean(o && m.clock > o.promisedBy)),
      incidents: s.incidents.length,
      pallets: s.pallets,
      truck: t?.id ?? '',
    }
  })
  const tasks: TaskRow[] = []
  for (const t of m.tasks) {
    if (t.status !== 'done') continue
    tasks.push({ date: t.doneAt ?? t.createdAt, site: SITE_BY_ID[t.site].code, siteOp: SITE_BY_ID[t.site].operator, kind: t.kind, source: t.source, sku: t.sku, category: PRODUCT_BY_SKU[t.sku].category })
  }
  const stockMap = new Map<string, StockRow>()
  for (const b of m.bins) {
    if (!b.sku || b.state === 'free') continue
    const key = `${b.site}|${b.sku}`
    let r = stockMap.get(key)
    if (!r) {
      r = { site: SITE_BY_ID[b.site].code, siteOp: SITE_BY_ID[b.site].operator, sku: b.sku, category: PRODUCT_BY_SKU[b.sku].category, available: 0, reserved: 0, incoming: 0 }
      stockMap.set(key, r)
    }
    if (b.state === 'stored') r.available++
    else if (b.state === 'reserved') r.reserved++
  }
  for (const t of m.tasks) {
    if (t.kind !== 'putaway' || t.status === 'done') continue
    const key = `${t.site}|${t.sku}`
    const r = stockMap.get(key) ?? { site: SITE_BY_ID[t.site].code, siteOp: SITE_BY_ID[t.site].operator, sku: t.sku, category: PRODUCT_BY_SKU[t.sku].category, available: 0, reserved: 0, incoming: 0 }
    r.incoming++
    stockMap.set(key, r)
  }
  const voyages: VoyRow[] = m.voyages.map((v) => {
    const p = VESSEL_BY_ID[v.vesselId]
    const qty = p.cargo === 'CNT' ? p.consignment!.length : p.tonnes
    const discharged = p.cargo === 'CNT' ? v.cnDone : v.discharged
    return {
      date: v.arrivedAt ?? v.departAt,
      vessel: p.name,
      voyage: v.voyage,
      kind: p.kind,
      port: placeCode(v.port),
      status: v.status,
      qty,
      unit: p.cargo === 'CNT' ? 'containers' : 't',
      discharged,
      progress: qty ? discharged / qty : 0,
      waitH: v.arrivedAt && v.berthAt ? (v.berthAt - v.arrivedAt) / 3600 : v.arrivedAt && v.status === 'anchored' ? (m.clock - v.arrivedAt) / 3600 : undefined,
      arrived: v.arrivedAt,
      berth: v.berthAt,
      done: v.completedAt,
      // Simulated sea freight and port dues: per tonne for bulk, per box for containers.
      cost: p.cargo === 'CNT' ? p.consignment!.length * 410_000 : p.tonnes * 5_600,
    }
  })
  const decls: DeclRow[] = m.declarations
    .filter((d) => d.status !== 'draft')
    .map((d) => {
      const voyage = d.vesselId ? m.voyages.find((v) => v.vesselId === d.vesselId && v.voyage === d.voyage) : undefined
      const end = d.releasedAt
      return {
        date: d.lodgedAt ?? d.createdAt,
        id: d.id,
        flow: d.flow,
        status: d.status,
        circuit: d.circuit ?? 'pending',
        port: placeCode(d.port),
        hsChapter: d.items[0]?.hs.slice(0, 2) ?? '',
        dd: d.duties?.dd ?? 0,
        tva: d.duties?.tva ?? 0,
        value: d.duties?.customsValue ?? d.items.reduce((a, i) => a + i.valueDzd, 0),
        durH: end && d.lodgedAt ? (end - d.lodgedAt) / 3600 : undefined,
        // Time cargo waited in port after discharge for its release note.
        delayH: voyage?.berthAt && end ? Math.max(0, (end - voyage.berthAt) / 3600) : undefined,
        released: ['released', 'transferred', 'closed'].includes(d.status),
        inspected: d.circuit === 'red' || d.circuit === 'orange',
        qty: d.items.reduce((a, i) => a + i.qty, 0),
        unit: d.items[0]?.unit ?? '',
      }
    })
  const dates = [...lines.map((l) => l.date), ...ships.map((s) => s.date)]
  const sites: SiteRow[] = SITES.map((site) => {
    let capacity = 0
    let stored = 0
    let reserved = 0
    let incoming = 0
    for (const b of m.bins) {
      if (b.site !== site.id) continue
      capacity++
      if (b.state === 'stored') stored++
      else if (b.state === 'reserved') reserved++
      else if (b.state === 'incoming') incoming++
    }
    const open = m.tasks.filter((t) => t.site === site.id && t.status !== 'done')
    return {
      site: site.code,
      name: site.name,
      operator: site.operator,
      capacity,
      stored,
      reserved,
      incoming,
      openPicks: open.filter((t) => t.kind === 'pick').length,
      openPutaway: open.filter((t) => t.kind === 'putaway').length,
      dispatch: m.staged.filter((x) => x.site === site.id && x.area === 'dispatch').reduce((a, x) => a + x.pallets, 0),
      forklifts: site.forklifts,
    }
  })
  return {
    at: m.clock,
    sites,
    minDate: dates.length ? Math.min(...dates) : m.clock - 86400,
    lines,
    ships,
    tasks,
    stock: [...stockMap.values()],
    voyages,
    decls,
    snapshots: m.snapshots,
    trucks: m.trucks.map((t) => ({ id: t.id, operator: t.operator, status: t.status, home: t.home, type: t.type, km: t.km, fuel: t.fuelL })),
    fleetTotal: m.trucks.length,
  }
}

// ---------------------------------------------------------------- filter context

export interface Filters {
  from: number | null
  to: number | null
  region: string[]
  category: string[]
  site: string[]
  carrier: string[]
  channel: string[]
  wilaya: number[]
}
export const NO_FILTERS: Filters = { from: null, to: null, region: [], category: [], site: [], carrier: [], channel: [], wilaya: [] }

export interface Selection {
  field: Field
  value: string
  visual: string
}

type AnyRow = Partial<Record<Field, unknown>> & { date?: number }

function match(row: AnyRow, f: Filters, sel: Selection | null, visual?: string) {
  if (row.date !== undefined) {
    if (f.from !== null && row.date < f.from) return false
    if (f.to !== null && row.date > f.to) return false
  }
  if (f.region.length && row.region !== undefined && !f.region.includes(String(row.region))) return false
  if (f.category.length && row.category !== undefined && !f.category.includes(String(row.category))) return false
  if (f.site.length && row.site !== undefined && !f.site.includes(String(row.site))) return false
  if (f.carrier.length && row.carrier !== undefined && row.carrier !== '' && !f.carrier.includes(String(row.carrier))) return false
  if (f.channel.length && row.channel !== undefined && !f.channel.includes(String(row.channel))) return false
  if (f.wilaya.length && row.wilaya !== undefined && !f.wilaya.includes(Number(row.wilaya))) return false
  // Cross-filter from another visual. The source visual keeps all its points and highlights instead.
  if (sel && sel.visual !== visual && row[sel.field] !== undefined && String(row[sel.field]) !== sel.value) return false
  return true
}

export function where<T extends object>(rows: T[], f: Filters, sel: Selection | null, visual?: string): T[] {
  return rows.filter((r) => match(r as AnyRow, f, sel, visual))
}

// ---------------------------------------------------------------- measures (DAX-like helpers)

export const sum = <T,>(rows: T[], fn: (r: T) => number) => rows.reduce((a, r) => a + fn(r), 0)
export const avg = <T,>(rows: T[], fn: (r: T) => number | undefined) => {
  const v = rows.map(fn).filter((x): x is number => x !== undefined && Number.isFinite(x))
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}
export const distinct = <T,>(rows: T[], fn: (r: T) => string) => new Set(rows.map(fn)).size
export function groupBy<T>(rows: T[], key: (r: T) => string) {
  const out = new Map<string, T[]>()
  for (const r of rows) {
    const k = key(r)
    let list = out.get(k)
    if (!list) out.set(k, (list = []))
    list.push(r)
  }
  return out
}

/** Hourly buckets between two clock values. */
export function hours(from: number, to: number, max = 48) {
  const end = Math.ceil(to / 3600) * 3600
  const n = Math.max(1, Math.min(max, Math.ceil((end - from) / 3600)))
  return Array.from({ length: n }, (_, i) => end - (n - i) * 3600)
}

export function freightPerKm(type: 'semi' | 'reefer' | 'rigid') {
  return FREIGHT_RATE[type]
}

export const COSTS = { handling: HANDLING_DZD, diesel: DIESEL_DZD }
export const SITE_CODES = SITES.map((s) => s.code)
