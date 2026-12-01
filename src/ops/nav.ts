import { CUSTOMER_BY_ID } from './catalog'
import { getModel } from './model'
import { globe } from '../globe/controller'
import { useApp, type BiPage, type Context, type Workspace } from '../store'
import { nodePoint } from '../data/nodes'

/** Cross-system navigation. Every call keeps the related context so other modules open on the same records. */
function go(workspace: Workspace, ctx: Context) {
  const app = useApp.getState()
  app.set({ workspace, modal: null })
  app.setCtx(ctx)
}

export function relatedContext(orderId: string): Context {
  const m = getModel()
  const o = m.orders.find((x) => x.id === orderId)
  if (!o) return { orderId }
  const s = o.shipmentId ? m.shipments.find((x) => x.id === o.shipmentId) : undefined
  return { orderId, shipmentId: s?.id, truckId: s?.truckId ?? undefined, site: o.siteId ?? undefined, customerId: o.customerId ?? undefined }
}

export function openOrder(orderId: string, workspace: Workspace = 'erp') {
  go(workspace, relatedContext(orderId))
  if (workspace === 'erp') useApp.getState().set({ erpView: 'orders' })
  if (workspace === 'wms') useApp.getState().set({ wmsView: 'outbound' })
}

export function openShipment(shipmentId: string) {
  const s = getModel().shipments.find((x) => x.id === shipmentId)
  if (!s) return
  go('tms', { ...relatedContext(s.orderId), shipmentId })
  useApp.getState().set({ tmsView: 'shipments' })
  if (s.truckId && s.status === 'in-transit') trackTruck(s.truckId)
  else flyNode(s.origin)
}

export function openTruck(truckId: string, workspace: Workspace = 'tms') {
  const t = getModel().trucks.find((x) => x.id === truckId)
  if (!t) return
  const s = t.shipmentId ? getModel().shipments.find((x) => x.id === t.shipmentId) : undefined
  go(workspace, s ? { ...relatedContext(s.orderId), truckId } : { truckId, shipmentId: undefined })
  if (workspace === 'tms') useApp.getState().set({ tmsView: 'fleet' })
  if (t.status === 'in-transit') trackTruck(truckId)
  else flyNode(t.location)
}

export function trackTruck(truckId: string) {
  const app = useApp.getState()
  app.select({ type: 'vehicle', id: truckId })
  app.set({ tracking: true })
}

export function openSite(site: string, view: 'overview' | 'inbound' | 'outbound' | 'stock' = 'overview') {
  go('wms', { site })
  useApp.getState().set({ wmsView: view })
}

export function openSku(sku: string) {
  go('erp', { sku })
  useApp.getState().set({ erpView: 'products' })
}

export function openVessel(vesselId: string) {
  go('maritime', { vesselId })
  const app = useApp.getState()
  if (getModel().voyages.find((v) => v.vesselId === vesselId && v.status === 'at-sea')) {
    app.select({ type: 'vehicle', id: vesselId })
    app.set({ tracking: true })
  } else {
    globe.flyToPoint(5.089, 36.7535, 30_000)
  }
}

export function openCustomer(customerId: string) {
  const c = CUSTOMER_BY_ID[customerId]
  if (!c) return
  go('erp', { customerId })
  useApp.getState().set({ erpView: 'customers' })
}

export function flyNode(node: string, range = 60_000) {
  const [lon, lat] = nodePoint(node)
  useApp.getState().set({ tracking: false })
  globe.flyToPoint(lon, lat, range)
}

export function showOnMap(node: string) {
  const app = useApp.getState()
  if (!['overview', 'tms', 'maritime', 'numilog', 'network'].includes(app.workspace)) app.set({ workspace: 'tms' })
  flyNode(node)
}

/** ALCES: open a declaration, or a manifest when no declaration exists yet. */
export function openDeclaration(declarationId?: string, manifestId?: string) {
  const d = declarationId ? getModel().declarations.find((x) => x.id === declarationId) : undefined
  go('customs', { declarationId, manifestId: manifestId ?? d?.manifestId, vesselId: d?.vesselId })
  useApp.getState().set({ customsView: declarationId ? 'declarations' : 'manifests' })
}

export function openNumilog() {
  go('numilog', {})
}

/** Power BI-inspired report page, optionally filtered on a wilaya, site or carrier. */
export function openBi(page: BiPage, focus: { wilaya?: number; site?: string; carrier?: string } | null = null) {
  const app = useApp.getState()
  app.set({ workspace: 'analytics', biPage: page, biFocus: focus, modal: null })
}

/** TMS filtered on an operator, for example from the NUMILOG overview. */
export function openTmsFor(carrier: 'all' | 'NUMILOG' | 'PARTNER', view: 'shipments' | 'fleet' = 'shipments') {
  const app = useApp.getState()
  app.set({ workspace: 'tms', tmsView: view, tmsCarrier: carrier, modal: null })
}

/** Full chain trace for any reference (order, shipment, declaration, manifest, truck, voyage). */
export function openTrace(ref: string) {
  useApp.getState().set({ trace: ref })
}

/** Interactive map focus on a wilaya (used by BI geographic visuals). */
export function showWilaya(code: number) {
  const app = useApp.getState()
  app.set({ workspace: 'network', section: 'wilayas', modal: null })
  app.select({ type: 'wilaya', code })
  globe.flyToWilaya(code)
}
