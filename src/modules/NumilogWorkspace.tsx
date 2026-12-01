import { ArrowSquareOut, ChartBar, Crosshair, GlobeHemisphereWest, MapPin, Stamp, Truck, Warehouse } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { LOCATIONS } from '../data/locations'
import { OPERATORS, SITE_BY_ID } from '../ops/catalog'
import { useModel } from '../ops/model'
import { flyNode, openBi, openDeclaration, openShipment, openSite, openTmsFor, trackTruck } from '../ops/nav'
import { placeCode } from '../ops/places'
import { shipmentDest, siteKpis } from '../ops/selectors'
import { formatClock } from '../sim/engine'
import { globe } from '../globe/controller'
import { useApp } from '../store'
import { Kpi, OperatorBadge, Pill, SHIP_STATUS, SimNotice } from '../components/enterprise'
import { Button, SourceLink, cx } from '../components/ui'
import { ScenarioPanel } from '../components/ScenarioPanel'

const NAVY = '#293D94'
const CYAN = '#00A9D3'

/** Verified public facts about NUMILOG (numilog.dz, read for this project). */
const FACTS: { label: string; value: string; sourceId: string }[] = [
  { label: 'Created', value: '2007, at the initiative of Cevital Group', sourceId: 'numilog-about' },
  { label: 'External market', value: 'Open to clients outside the group since 2014', sourceId: 'numilog-about' },
  { label: 'Services', value: 'Transport, logistics, global solution, cold chain, freight forwarding', sourceId: 'numilog-about' },
  { label: 'Cold chain', value: 'More than 45,000 m² refrigerated storage, 130 geolocated reefer trucks', sourceId: 'numilog-cold' },
  { label: 'Tracking', value: 'Real time tracking stated as TMS + SYNCRO', sourceId: 'numilog-cold' },
  { label: 'Freight forwarding', value: 'Import and export declarations, HS classification, duties and taxes calculation', sourceId: 'numilog-freight' },
  { label: 'Fleet partner', value: 'Long-standing client of Renault Trucks Algérie (Oct 2025)', sourceId: 'numilog-renault' },
]

type Group = 'platform' | 'clr' | 'agency' | 'hq'
const GROUPS: { id: Group; label: string }[] = [
  { id: 'platform', label: 'Logistics platforms' },
  { id: 'clr', label: 'Regional logistics centres (CLR)' },
  { id: 'agency', label: 'Transport agencies' },
  { id: 'hq', label: 'Head office' },
]

export function NumilogWorkspace() {
  const m = useModel()
  const [group, setGroup] = useState<Group>('platform')
  useEffect(() => {
    globe.flyNorth(2.5)
  }, [])
  const facilities = LOCATIONS.filter((l) => l.operator === 'NUMILOG SPA')
  const byGroup = (g: Group) => facilities.filter((l) => (g === 'platform' ? l.category === 'platform' : g === 'clr' ? l.kind === 'NUMILOG regional logistics centre' : g === 'agency' ? l.kind === 'NUMILOG transport agency' : l.id === 'hq-numilog'))
  const missions = m.shipments.filter((s) => s.operator === 'NUMILOG')
  const active = missions.filter((s) => ['assigned', 'loading', 'in-transit'].includes(s.status))
  const delivered = missions.filter((s) => s.status === 'delivered')
  const orders = new Map(m.orders.map((o) => [o.id, o]))
  const onTime = delivered.filter((s) => orders.get(s.orderId)?.onTime).length
  const trucks = m.trucks.filter((t) => t.operator === 'NUMILOG')
  const sites = Object.values(SITE_BY_ID).filter((s) => s.operator === 'NUMILOG')
  const tasks = sites.reduce((a, s) => a + siteKpis(m, s.id).activeTasks, 0)
  const dossiers = m.declarations.filter((d) => d.declarant.startsWith('NUMILOG'))
  const coverage = new Set(delivered.map((s) => orders.get(s.orderId)?.destNode).filter(Boolean)).size
  const events = m.events.filter((e) => e.system === 'CUS' || (e.ref.truckId && m.trucks.find((t) => t.id === e.ref.truckId)?.operator === 'NUMILOG') || (e.ref.site && SITE_BY_ID[e.ref.site]?.operator === 'NUMILOG')).slice(0, 30)

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row lg:justify-between">
      <section className="glass pointer-events-auto scroll-thin flex max-h-full min-h-0 w-full flex-col gap-3 overflow-y-auto rounded-2xl p-3 lg:w-[30rem]" aria-label="NUMILOG operational overview">
        <div className="overflow-hidden rounded-xl" style={{ background: NAVY }}>
          <div className="flex items-center gap-3 px-4 py-3">
            <GlobeHemisphereWest size={34} weight="regular" color="#fff" aria-hidden />
            <div translate="no" className="leading-tight text-white">
              <div className="text-xl font-bold tracking-[0.22em]">NUMILOG</div>
              <div className="text-[10px] font-semibold tracking-[0.3em]" style={{ color: CYAN }}>LE PARTENAIRE DURABLE</div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-1.5 text-[11px] text-white" style={{ background: CYAN }}>
            <span>Logistics operator inside the Cevital ecosystem</span>
            <span className="opacity-80">Overview, not a separate system</span>
          </div>
        </div>
        <p className="text-xs text-muted">Consolidated from the existing ERP, WMS, TMS and ALCES records. Colours sampled from numilog.dz; the wordmark is drawn for this project, not the official logo file.</p>
        <div className="grid grid-cols-3 gap-2">
          <Kpi label="Active missions" value={active.length} tone="#7FA0FF" onClick={() => openTmsFor('all')} />
          <Kpi label="Missions delivered" value={delivered.length} sub={delivered.length ? `${Math.round((onTime / delivered.length) * 100)}% on time` : undefined} />
          <Kpi label="NUMILOG trucks" value={`${trucks.filter((t) => t.status !== 'available').length}/${trucks.length}`} sub="busy / sample fleet" onClick={() => openTmsFor('NUMILOG', 'fleet')} />
          <Kpi label="Warehouses run" value={sites.length} sub={`${tasks} tasks running`} />
          <Kpi label="Customs files" value={dossiers.length} sub="freight forwarding" onClick={() => useApp.getState().set({ workspace: 'customs', customsView: 'declarations' })} />
          <Kpi label="Destinations served" value={coverage} sub="delivery points" onClick={() => openBi('numilog')} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => openTmsFor('NUMILOG')}><Truck size={14} /> Missions in TMS</Button>
          <Button size="sm" variant="secondary" onClick={() => openBi('numilog')}><ChartBar size={14} /> NUMILOG report</Button>
          <Button size="sm" variant="ghost" onClick={() => openBi('transport', { carrier: 'NUMILOG' })}>Transport performance</Button>
        </div>

        <ScenarioPanel />

        <section className="space-y-2 rounded-2xl border border-white/5 p-3" aria-label="Facilities">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-fg">Documented facilities</h2>
            <span className="text-xs text-faint">{facilities.length} on the map</span>
          </div>
          <div role="tablist" className="flex flex-wrap gap-1">
            {GROUPS.map((g) => (
              <button key={g.id} role="tab" type="button" aria-selected={group === g.id} onClick={() => setGroup(g.id)} className={cx('rounded-md px-2 py-1 text-xs', group === g.id ? 'bg-white/15 text-fg' : 'text-muted hover:text-fg')}>
                {g.label} <span className="font-mono text-faint">{byGroup(g.id).length}</span>
              </button>
            ))}
          </div>
          <ul className="space-y-1">
            {byGroup(group).map((l) => {
              const site = SITE_BY_ID[l.id]
              const k = site ? siteKpis(m, site.id) : null
              const based = m.trucks.filter((t) => t.home === l.id)
              return (
                <li key={l.id} className="rounded-lg border border-white/5 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => { useApp.getState().select({ type: 'location', id: l.id }); flyNode(l.id, 40_000) }} className="min-w-0 text-start">
                      <span className="block truncate text-sm text-fg hover:underline">{l.name}</span>
                      <span className="block text-xs text-faint">{l.kind} · precision {l.precision}</span>
                    </button>
                    {site ? <span className="shrink-0 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent">Modelled in WMS</span> : <span className="shrink-0 text-[10px] text-faint">Map only</span>}
                  </div>
                  {k && (
                    <div className="mt-1 text-xs text-muted">
                      {Math.round(k.utilization * 100)}% occupied · {k.openPicks} picks · {k.openPutaway} putaways · {based.length} trucks based · owner {site!.owner}
                    </div>
                  )}
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => flyNode(l.id, 40_000)}><MapPin size={12} /> Map</Button>
                    {site && <Button size="sm" variant="ghost" onClick={() => openSite(site.id)}><Warehouse size={12} /> WMS</Button>}
                    {site && <Button size="sm" variant="ghost" onClick={() => openBi('warehouse', { site: site.code })}><ChartBar size={12} /> Report</Button>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="space-y-2 rounded-2xl border border-white/5 p-3" aria-label="Verified facts">
          <h2 className="text-sm font-semibold text-fg">Verified public information</h2>
          <dl className="space-y-1.5 text-xs">
            {FACTS.map((f) => (
              <div key={f.label} className="grid grid-cols-[7rem_1fr] gap-2">
                <dt className="text-faint">{f.label}</dt>
                <dd className="text-muted">
                  {f.value} <SourceLink id={f.sourceId} compact />
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-faint">Not published, therefore simulated: fleet per site, truck plates, drivers, volumes, costs, and whether a given Cevital flow is handled by NUMILOG. {OPERATORS.PARTNER.role}</p>
        </section>
        <SimNotice />
      </section>

      <aside className="glass pointer-events-auto flex max-h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl lg:w-[24rem]" aria-label="NUMILOG missions">
        <div className="flex items-center justify-between gap-2 p-3">
          <h2 className="text-sm font-semibold text-fg">Missions on the road and at docks</h2>
          <span className="font-mono text-xs text-faint">{active.length}</span>
        </div>
        <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2">
          {active.map((s) => {
            const t = m.trucks.find((x) => x.id === s.truckId)
            return (
              <li key={s.id} className="rounded-lg border border-white/5 p-2">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => openShipment(s.id)} className="font-mono text-sm text-fg hover:underline">{s.id}</button>
                  <Pill {...SHIP_STATUS[s.status]} />
                </div>
                <div className="text-xs text-muted">{placeCode(s.origin)} → {shipmentDest(s)} · {s.pallets} pallets</div>
                <div className="mt-1 flex items-center gap-2 text-xs text-faint">
                  <OperatorBadge id={s.carrier} /> {t ? `${t.id} · ${t.driver}` : 'truck pending'}
                  {s.declarationId && (
                    <button type="button" className="inline-flex items-center gap-1 hover:text-fg" onClick={() => openDeclaration(s.declarationId)}>
                      <Stamp size={12} /> customs
                    </button>
                  )}
                  {s.status === 'in-transit' && t && (
                    <button type="button" className="ms-auto inline-flex items-center gap-1 hover:text-fg" onClick={() => trackTruck(t.id)}>
                      <Crosshair size={12} /> follow
                    </button>
                  )}
                </div>
              </li>
            )
          })}
          {!active.length && <li className="p-4 text-center text-xs text-muted">No mission is active. Start the clock or the scenario.</li>}
        </ul>
        <div className="border-t border-white/5 p-3">
          <h3 className="mb-1 text-xs font-medium tracking-wide text-faint uppercase">Recent NUMILOG events</h3>
          <ul className="scroll-thin max-h-48 space-y-1 overflow-y-auto">
            {events.map((e) => (
              <li key={e.id} className="text-xs">
                <span className="me-1 font-mono text-faint">{formatClock(e.at).replace('Day ', 'D')}</span>
                <span className="me-1 text-faint">{e.system}</span>
                <span className="text-muted">{e.text}</span>
              </li>
            ))}
          </ul>
          <a href="https://numilog.dz/" target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
            numilog.dz <ArrowSquareOut size={12} />
          </a>
        </div>
      </aside>
    </div>
  )
}
