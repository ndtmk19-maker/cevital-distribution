import { CUSTOMER_BY_ID, SITE_BY_ID, VESSEL_BY_ID } from './catalog'
import { DECL_STATUS } from './customs'
import type { OpsModel } from './model'
import { placeName } from './places'
import { destinationLabel } from './selectors'

export type TraceSystem = 'MAR' | 'CUS' | 'ERP' | 'WMS' | 'TMS'

export interface TraceNode {
  system: TraceSystem
  kind: string
  ref: string
  title: string
  detail: string
  at?: number
  done: boolean
  open: { type: 'vessel' | 'declaration' | 'manifest' | 'order' | 'shipment' | 'truck' | 'site'; id: string }
}

/**
 * Follow one reference through every system: vessel voyage, manifest, declaration, ERP orders,
 * WMS tasks, TMS shipments and trucks. Works from any of those references.
 */
export function buildTrace(m: OpsModel, raw: string): TraceNode[] {
  const ref = raw.trim().toUpperCase()
  if (!ref) return []
  let declIds = new Set<string>()
  let orderIds = new Set<string>()
  const decl = m.declarations.find((d) => d.id === ref || d.bae === ref || d.bl === ref || d.containers.includes(ref))
  if (decl) declIds.add(decl.id)
  const man = m.manifests.find((x) => x.id === ref || x.escale === ref || x.voyage === ref || x.lines.some((l) => l.bl === ref))
  if (man) for (const l of man.lines) if (l.declarationId) declIds.add(l.declarationId)
  const voyage = m.voyages.find((v) => v.voyage === ref || v.inbound === ref)
  if (voyage) {
    const mm = m.manifests.find((x) => x.voyage === voyage.voyage && x.vesselId === voyage.vesselId)
    for (const l of mm?.lines ?? []) if (l.declarationId) declIds.add(l.declarationId)
  }
  const order = m.orders.find((o) => o.id === ref)
  const ship = m.shipments.find((s) => s.id === ref)
  const truck = m.trucks.find((t) => t.id === ref || t.plate === ref)
  if (order) orderIds.add(order.id)
  if (ship) orderIds.add(ship.orderId)
  if (truck) {
    const s = m.shipments.find((x) => x.truckId === truck.id && x.status !== 'delivered') ?? m.shipments.find((x) => x.truckId === truck.id)
    if (s) orderIds.add(s.orderId)
  }
  for (const id of orderIds) {
    const o = m.orders.find((x) => x.id === id)
    if (o?.declarationId) declIds.add(o.declarationId)
  }
  const decls = m.declarations.filter((d) => declIds.has(d.id))
  for (const d of decls) for (const id of d.orderIds) orderIds.add(id)
  declIds = new Set(decls.map((d) => d.id))
  orderIds = new Set(orderIds)

  const nodes: TraceNode[] = []
  for (const d of decls) {
    const v = d.vesselId ? m.voyages.find((x) => x.vesselId === d.vesselId && x.voyage === d.voyage) : undefined
    const mm = d.manifestId ? m.manifests.find((x) => x.id === d.manifestId) : undefined
    if (v) nodes.push({ system: 'MAR', kind: 'Voyage', ref: v.voyage, title: VESSEL_BY_ID[v.vesselId].name, detail: `${VESSEL_BY_ID[v.vesselId].originPort} to ${placeName(v.port)} · ${v.status}`, at: v.arrivedAt ?? v.departAt, done: Boolean(v.arrivedAt), open: { type: 'vessel', id: v.vesselId } })
    if (mm) nodes.push({ system: 'CUS', kind: 'Manifest', ref: mm.id, title: `Bill of lading ${d.bl ?? ''}`, detail: `Port call ${mm.escale} · ${mm.status}`, at: mm.lodgedAt, done: true, open: { type: 'manifest', id: mm.id } })
    nodes.push({ system: 'CUS', kind: d.flow === 'import' ? 'Import declaration' : 'Export declaration', ref: d.id, title: `${DECL_STATUS[d.status].label}${d.circuit ? ` · ${d.circuit} circuit` : ''}`, detail: `${d.items.map((i) => `${i.qty} ${i.unit} ${i.description}`).join(', ')}${d.bae ? ` · release ${d.bae}` : ''}`, at: d.lodgedAt ?? d.createdAt, done: ['released', 'transferred', 'closed'].includes(d.status), open: { type: 'declaration', id: d.id } })
  }
  for (const id of orderIds) {
    const o = m.orders.find((x) => x.id === id)
    if (!o) continue
    const kind = o.kind === 'sales' ? 'Sales order' : o.kind === 'import' ? 'Inbound import order' : o.kind === 'export' ? 'Export order' : 'Transfer order'
    nodes.push({ system: 'ERP', kind, ref: o.id, title: destinationLabel(o), detail: `${o.totalPallets} pallets · ${o.status}${o.container ? ` · container ${o.container}` : ''}`, at: o.createdAt, done: o.status === 'delivered', open: { type: 'order', id: o.id } })
    if (o.siteId) {
      const picks = m.tasks.filter((t) => t.ref === o.id && t.kind === 'pick')
      nodes.push({ system: 'WMS', kind: 'Picking and packing', ref: SITE_BY_ID[o.siteId].code, title: SITE_BY_ID[o.siteId].name, detail: `${o.picked} of ${o.totalPallets} pallets picked · ${picks.filter((t) => t.status === 'done').length} tasks done`, at: o.releasedAt, done: ['ready', 'assigned', 'loading', 'in-transit', 'delivered'].includes(o.status), open: { type: 'site', id: o.siteId } })
    }
    const s = o.shipmentId ? m.shipments.find((x) => x.id === o.shipmentId) : undefined
    if (s) {
      const t = s.truckId ? m.trucks.find((x) => x.id === s.truckId) : undefined
      nodes.push({ system: 'TMS', kind: 'Transport mission', ref: s.id, title: `${placeName(s.origin)} to ${placeName(s.dest)}`, detail: `${s.operator} · ${t ? `${t.id} ${t.plate}, ${t.driver}, ${t.operator === 'NUMILOG' ? 'NUMILOG own means' : 'partner carrier'}` : 'truck not assigned'} · ${s.status}`, at: s.departedAt ?? s.createdAt, done: s.status === 'delivered', open: { type: 'shipment', id: s.id } })
    }
    if (o.kind === 'import' || o.kind === 'transfer') {
      const puts = m.tasks.filter((t) => t.ref === o.id && t.kind === 'putaway')
      if (o.status === 'delivered') nodes.push({ system: 'WMS', kind: 'Goods receipt', ref: SITE_BY_ID[o.destNode]?.code ?? o.destNode, title: `Putaway at ${placeName(o.destNode)}`, detail: `${puts.filter((t) => t.status === 'done').length} of ${o.totalPallets} pallets stored`, at: o.deliveredAt, done: puts.length > 0 && puts.every((t) => t.status === 'done'), open: { type: 'site', id: o.destNode } })
    }
    if (o.kind === 'sales' && o.customerId && o.status === 'delivered') nodes.push({ system: 'ERP', kind: 'Delivery confirmed', ref: o.id, title: CUSTOMER_BY_ID[o.customerId].name, detail: o.onTime ? 'On time · invoice released' : 'Late · invoice released', at: o.deliveredAt, done: true, open: { type: 'order', id: o.id } })
  }
  return nodes
}
