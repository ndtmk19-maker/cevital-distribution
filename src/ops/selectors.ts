import { PRODUCTS, SITES, SITE_BY_ID, CUSTOMER_BY_ID } from './catalog'
import type { OpsModel, Order, Shipment } from './model'
import { nodeName } from '../data/nodes'
import { placeName } from './places'

export const ACTIVE_STATUSES: Order['status'][] = ['new', 'backorder', 'picking', 'packing', 'ready', 'assigned', 'loading', 'in-transit']

export function erpKpis(m: OpsModel) {
  const sales = m.orders.filter((o) => o.kind === 'sales')
  const delivered = m.orders.filter((o) => o.status === 'delivered')
  const deliveredSales = delivered.filter((o) => o.kind === 'sales')
  const onTime = deliveredSales.filter((o) => o.onTime).length
  const lead = deliveredSales.map((o) => ((o.deliveredAt ?? 0) - o.createdAt) / 3600)
  const stored = m.bins.filter((b) => b.state === 'stored' || b.state === 'reserved')
  return {
    total: m.orders.length,
    sales: sales.length,
    transfers: m.orders.length - sales.length,
    active: m.orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length,
    completed: delivered.length,
    backorder: m.orders.filter((o) => o.status === 'backorder').length,
    products: PRODUCTS.length,
    inventoryPallets: stored.length,
    inventoryCases: stored.reduce((s, b) => s + b.cases, 0),
    salesValue: deliveredSales.reduce((s, o) => s + o.value, 0),
    openValue: sales.filter((o) => ACTIVE_STATUSES.includes(o.status)).reduce((s, o) => s + o.value, 0),
    otif: deliveredSales.length ? onTime / deliveredSales.length : null,
    avgLead: lead.length ? lead.reduce((a, b) => a + b, 0) / lead.length : null,
  }
}

export function siteKpis(m: OpsModel, site: string) {
  const bins = m.bins.filter((b) => b.site === site)
  const stored = bins.filter((b) => b.state === 'stored').length
  const reserved = bins.filter((b) => b.state === 'reserved').length
  const incoming = bins.filter((b) => b.state === 'incoming').length
  const capacity = bins.length
  const tasks = m.tasks.filter((t) => t.site === site)
  const pendingOrders = m.orders.filter((o) => o.siteId === site && ['picking', 'packing', 'ready', 'assigned', 'loading'].includes(o.status))
  const receiving = m.staged.filter((s) => s.site === site && s.area === 'receiving').reduce((a, s) => a + s.pallets, 0)
  const dispatch = m.staged.filter((s) => s.site === site && s.area === 'dispatch').reduce((a, s) => a + s.pallets, 0)
  return {
    capacity,
    stored,
    reserved,
    incoming,
    occupied: stored + reserved,
    free: capacity - stored - reserved - incoming,
    utilization: capacity ? (stored + reserved + incoming) / capacity : 0,
    cases: bins.reduce((s, b) => s + b.cases, 0),
    receiving,
    dispatch,
    openPutaway: tasks.filter((t) => t.kind === 'putaway' && t.status !== 'done').length,
    openPicks: tasks.filter((t) => t.kind === 'pick' && t.status !== 'done').length,
    activeTasks: tasks.filter((t) => t.status === 'active').length,
    doneTasks: tasks.filter((t) => t.status === 'done' && m.clock - (t.doneAt ?? 0) < 24 * 3600).length,
    pendingOrders: pendingOrders.length,
  }
}

export function tmsKpis(m: OpsModel) {
  const delivered = m.shipments.filter((s) => s.status === 'delivered')
  const km = delivered.reduce((s, x) => s + x.distance / 1000, 0)
  const cost = delivered.reduce((s, x) => s + x.cost, 0)
  const salesDelivered = m.orders.filter((o) => o.status === 'delivered')
  return {
    fleet: m.trucks.length,
    active: m.trucks.filter((t) => t.status !== 'available').length,
    inTransit: m.trucks.filter((t) => t.status === 'in-transit').length,
    available: m.trucks.filter((t) => t.status === 'available').length,
    completed: delivered.length,
    pending: m.shipments.filter((s) => ['planned', 'assigned', 'loading'].includes(s.status)).length,
    onTime: salesDelivered.length ? salesDelivered.filter((o) => o.onTime).length / salesDelivered.length : null,
    costPerKm: km ? cost / km : null,
    km,
    utilization: m.trucks.length ? m.trucks.filter((t) => t.status !== 'available').length / m.trucks.length : 0,
  }
}

export function stockBySku(m: OpsModel, sku: string) {
  return SITES.map((site) => {
    const bins = m.bins.filter((b) => b.site === site.id && b.sku === sku)
    return {
      site: site.id,
      available: bins.filter((b) => b.state === 'stored').length,
      reserved: bins.filter((b) => b.state === 'reserved').length,
      incoming: m.tasks.filter((t) => t.site === site.id && t.sku === sku && t.kind === 'putaway' && t.status !== 'done').length,
    }
  })
}

export function inTransitPallets(m: OpsModel, sku: string) {
  let n = 0
  for (const s of m.shipments) {
    if (s.status !== 'in-transit') continue
    const o = m.orders.find((x) => x.id === s.orderId)
    for (const l of o?.lines ?? []) if (l.sku === sku) n += l.pallets
  }
  return n
}

export function destinationLabel(o: Order) {
  if (o.kind === 'transfer' || o.kind === 'import') return SITE_BY_ID[o.destNode]?.name ?? nodeName(o.destNode)
  if (o.kind === 'export') return `Export via ${placeName(o.destNode)}`
  const c = o.customerId ? CUSTOMER_BY_ID[o.customerId] : null
  return c ? `${c.name}, ${c.city}` : nodeName(o.destNode)
}

export function shipmentDest(s: Shipment) {
  if (SITE_BY_ID[s.dest]) return SITE_BY_ID[s.dest].name
  return placeName(s.dest)
}

/** Stock movements derived from completed warehouse tasks and transport events. */
export function movements(m: OpsModel) {
  const rows: { id: string; at: number; type: string; site: string; sku: string; qty: number; ref: string }[] = []
  for (const t of m.tasks) {
    if (t.status !== 'done') continue
    rows.push({ id: t.id, at: t.doneAt ?? t.createdAt, type: t.kind === 'pick' ? 'Pick to dispatch' : t.source === 'production' ? 'Production receipt' : t.source === 'transfer' ? 'Transfer receipt' : 'Return to stock', site: t.site, sku: t.sku, qty: t.kind === 'pick' ? -1 : 1, ref: t.ref })
  }
  return rows.sort((a, b) => b.at - a.at)
}

export function toCsv(rows: Record<string, string | number | null | undefined>[]) {
  if (!rows.length) return ''
  const head = Object.keys(rows[0])
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [head.join(','), ...rows.map((r) => head.map((h) => esc(r[h])).join(','))].join('\n')
}

export function downloadCsv(name: string, rows: Record<string, string | number | null | undefined>[]) {
  const blob = new Blob([`# Simulated data, Cevital Distribution Simulator (educational)\n${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
