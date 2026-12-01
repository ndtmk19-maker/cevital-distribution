import { ArrowRight, Boat, ChartLineUp, Crosshair, Database, GlobeHemisphereWest, Stamp, Truck, Warehouse as WarehouseIcon } from '@phosphor-icons/react'
import { ScenarioPanel } from '../components/ScenarioPanel'
import { useEffect, useState, type ReactNode } from 'react'
import { LOCATIONS } from '../data/locations'
import { SITES, VESSEL_BY_ID } from '../ops/catalog'
import { useModel, type OpsEvent } from '../ops/model'
import { openDeclaration, openOrder, openShipment, openSite, openVessel, trackTruck } from '../ops/nav'
import { destinationLabel, erpKpis, siteKpis, tmsKpis } from '../ops/selectors'
import { formatClock } from '../sim/engine'
import { globe } from '../globe/controller'
import { useApp, type Workspace } from '../store'
import { DocumentFlow, Kpi, OrderPill, SimNotice } from '../components/enterprise'
import { Button, cx } from '../components/ui'

const SYSTEM_COLOR: Record<string, string> = { ERP: '#8FB3FF', WMS: '#A07CF2', TMS: '#46B565', MAR: '#4C8DFF', CUS: '#D8B04A' }

export function OverviewWorkspace() {
  const m = useModel()
  const set = useApp((s) => s.set)
  const ctx = useApp((s) => s.ctx)
  const erp = erpKpis(m)
  const tms = tmsKpis(m)
  const sites = SITES.map((s) => siteKpis(m, s.id))
  const util = sites.reduce((a, s) => a + s.stored + s.reserved + s.incoming, 0) / sites.reduce((a, s) => a + s.capacity, 0)
  const tasks = sites.reduce((a, s) => a + s.activeTasks, 0)
  const atSea = m.voyages.filter((v) => v.status === 'at-sea')
  useEffect(() => {
    globe.flyNorth(2.5)
  }, [])
  const traced = m.orders.find((o) => o.id === ctx.orderId && o.kind === 'sales') ?? m.orders.find((o) => o.status === 'in-transit' && o.kind === 'sales') ?? m.orders.find((o) => o.kind === 'sales')
  const [filter, setFilter] = useState<string>('all')
  const events = m.events.filter((e) => filter === 'all' || e.system === filter).slice(0, 40)

  return (
    <div className="scroll-thin flex h-full min-h-0 flex-col gap-3 max-lg:overflow-y-auto lg:flex-row lg:justify-between">
      <section className="glass pointer-events-auto scroll-thin flex min-h-0 w-full shrink-0 flex-col gap-3 rounded-2xl p-3 lg:max-h-full lg:shrink lg:overflow-y-auto lg:w-[27rem]" aria-label="Control center">
        <div>
          <div className="text-xs text-faint">Central logistics control center</div>
          <h1 className="text-xl font-semibold text-fg">National network, live</h1>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Kpi label="Orders in progress" value={erp.active} onClick={() => set({ workspace: 'erp', erpView: 'orders' })} />
          <Kpi label="Delivered" value={erp.completed} tone="#46B565" onClick={() => set({ workspace: 'analytics' })} />
          <Kpi label="On time" value={erp.otif === null ? 'n/a' : `${Math.round(erp.otif * 100)}%`} />
          <Kpi label="Trucks moving" value={tms.inTransit} sub={`of ${tms.fleet} sample`} onClick={() => set({ workspace: 'tms', tmsView: 'fleet' })} />
          <Kpi label="Vessels at sea" value={atSea.length} onClick={() => set({ workspace: 'maritime' })} />
          <Kpi label="Warehouse use" value={`${Math.round(util * 100)}%`} sub={`${tasks} tasks running`} onClick={() => set({ workspace: 'wms' })} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Launch ws="erp" icon={<Database size={18} />} title="ERP" lines={[`${erp.total} orders`, `${erp.inventoryPallets} pallets in stock`]} />
          <Launch ws="wms" icon={<WarehouseIcon size={18} />} title="WMS" lines={[`${SITES.length} warehouses`, `${tasks} active tasks`]} />
          <Launch ws="tms" icon={<Truck size={18} />} title="TMS" lines={[`${tms.pending} shipments pending`, `${tms.available} trucks free`]} />
          <Launch ws="maritime" icon={<Boat size={18} />} title="Maritime" lines={[`${atSea.length} at sea`, m.voyages.some((v) => v.status === 'discharging') ? 'Berth busy' : 'Berth free']} />
          <Launch ws="customs" icon={<Stamp size={18} />} title="ALCES" lines={[`${m.declarations.filter((d) => !['released', 'transferred', 'closed', 'rejected', 'draft'].includes(d.status)).length} declarations in progress`, `${m.declarations.filter((d) => d.bae).length} release notes`]} />
          <Launch ws="numilog" icon={<GlobeHemisphereWest size={18} />} title="NUMILOG" lines={[`${m.shipments.filter((x) => x.operator === 'NUMILOG' && x.status === 'in-transit').length} missions on the road`, `${m.trucks.filter((t) => t.operator === 'NUMILOG').length} NUMILOG trucks`]} />
          <Launch ws="analytics" icon={<ChartLineUp size={18} />} title="BI reports" lines={['8 report pages', 'Live from all systems']} />
        </div>

        <ScenarioPanel />

        {traced && (
          <div className="space-y-2 rounded-2xl border border-white/5 bg-white/[0.02] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs text-faint">Order to delivery tracer</div>
                <button type="button" className="font-mono text-sm text-fg hover:underline" onClick={() => openOrder(traced.id)}>
                  {traced.id}
                </button>
                <div className="truncate text-xs text-muted">{destinationLabel(traced)} · {traced.totalPallets} pallets</div>
              </div>
              <OrderPill status={traced.status} />
            </div>
            <DocumentFlow compact order={traced} onStage={(sys) => (sys === 'ERP' ? openOrder(traced.id) : sys === 'WMS' && traced.siteId ? openSite(traced.siteId, 'outbound') : traced.shipmentId ? openShipment(traced.shipmentId) : undefined)} />
            <div className="flex flex-wrap gap-2">
              {traced.status === 'in-transit' && traced.shipmentId && (
                <Button size="sm" variant="primary" onClick={() => { const s = m.shipments.find((x) => x.id === traced.shipmentId); if (s?.truckId) trackTruck(s.truckId) }}>
                  <Crosshair size={14} /> Follow its truck
                </Button>
              )}
              <select aria-label="Choose an order to trace" value={traced.id} onChange={(e) => useApp.getState().setCtx({ orderId: e.target.value })} className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg">
                {m.orders.filter((o) => o.kind === 'sales' && o.status !== 'cancelled').slice(0, 40).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id} · {o.status}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="space-y-1 rounded-2xl border border-white/5 p-3 text-xs text-muted">
          <div className="text-sm font-medium text-fg">On the map</div>
          <p>{LOCATIONS.length} sourced Cevital, NUMILOG and UNO sites, 22 simulated customers (white diamonds), TMS trucks with blue labels, vessels on the Mediterranean approach, and Network scenario trucks in green.</p>
        </div>
        <SimNotice />
      </section>

      <aside className="glass pointer-events-auto flex min-h-[18rem] w-full shrink-0 flex-col overflow-hidden rounded-2xl lg:max-h-full lg:min-h-0 lg:shrink lg:w-[24rem]" aria-label="Live event stream">
        <div className="flex items-center justify-between gap-2 p-3">
          <h2 className="text-sm font-semibold text-fg">Live event stream</h2>
          <div className="flex gap-1">
            {['all', 'ERP', 'WMS', 'TMS', 'MAR', 'CUS'].map((s) => (
              <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={cx('rounded-md px-2 py-0.5 text-xs', filter === s ? 'bg-white/15 text-fg' : 'text-muted hover:text-fg')}>
                {s === 'all' ? 'All' : s}
              </button>
            ))}
          </div>
        </div>
        <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2" aria-live="polite">
          {events.map((e) => (
            <EventRow key={e.id} e={e} />
          ))}
        </ul>
      </aside>
    </div>
  )
}

function EventRow({ e }: { e: OpsEvent }) {
  const go = () => {
    if (e.ref.declarationId) openDeclaration(e.ref.declarationId)
    else if (e.ref.manifestId) openDeclaration(undefined, e.ref.manifestId)
    else if (e.ref.shipmentId) openShipment(e.ref.shipmentId)
    else if (e.ref.orderId) openOrder(e.ref.orderId)
    else if (e.ref.vesselId) openVessel(e.ref.vesselId)
    else if (e.ref.site) openSite(e.ref.site)
  }
  return (
    <li>
      <button type="button" onClick={go} className="flex w-full gap-2 rounded-lg px-2 py-2 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/5">
        <span className="mt-0.5 h-8 w-0.5 shrink-0 rounded-full" style={{ background: SYSTEM_COLOR[e.system] }} />
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-xs text-faint">
            <span className="font-mono">{formatClock(e.at).replace('Day ', 'D')}</span>
            <span style={{ color: SYSTEM_COLOR[e.system] }}>{e.system}</span>
            {e.ref.vesselId && <span>{VESSEL_BY_ID[e.ref.vesselId]?.name}</span>}
          </span>
          <span className="block text-sm text-fg">{e.text}</span>
        </span>
      </button>
    </li>
  )
}

function Launch({ ws, icon, title, lines }: { ws: Workspace; icon: ReactNode; title: string; lines: string[] }) {
  const set = useApp((s) => s.set)
  return (
    <button type="button" onClick={() => set({ workspace: ws })} className="group space-y-1 rounded-xl border border-white/5 bg-white/[0.02] p-3 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/[0.06] active:scale-[0.99]">
      <span className="flex items-center justify-between text-fg">
        <span className="inline-flex items-center gap-2 text-sm font-semibold">{icon} {title}</span>
        <ArrowRight size={14} className="text-faint transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
      </span>
      {lines.map((l) => (
        <span key={l} className="block text-xs text-muted">{l}</span>
      ))}
    </button>
  )
}
