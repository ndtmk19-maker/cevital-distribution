import { Crosshair, MapPin, Truck, Warehouse as WarehouseIcon, Database, X, Stamp, TreeStructure, ChartBar, UserCheck } from '@phosphor-icons/react'
import { useState } from 'react'
import { DZD, FREIGHT_FIXED, FREIGHT_RATE, FUEL_L_PER_100, SITE_BY_ID } from '../ops/catalog'
import { placeCode, placeName } from '../ops/places'
import { assignTruck, truckCandidates, useModel, type Shipment, type Truck as TruckT } from '../ops/model'
import { flyNode, openBi, openDeclaration, openOrder, openShipment, openSite, openTrace, openTruck, trackTruck } from '../ops/nav'
import { usePresentation, type DriverSelectionSim } from '../ops/presentation'
import { shipmentDest, tmsKpis } from '../ops/selectors'
import { engine, formatClock, formatDuration, useSim } from '../sim/engine'
import { VEHICLE_TYPES } from '../sim/vehicles'
import { useApp } from '../store'
import { DataTable, DocumentFlow, FilterChips, Kpi, OperatorBadge, Pill, Progress, SHIP_STATUS, SimNotice, Tabs, TRUCK_STATUS, Timeline } from '../components/enterprise'
import { Button, IconButton, cx } from '../components/ui'

const time = (t: number) => formatClock(t).replace('Day ', 'D')
const km = (m: number) => `${Math.round(m / 1000).toLocaleString('en-US')} km`
const SOURCE: Record<string, string> = { 'osrm-precomputed': 'OSRM road', 'osrm-live': 'OSRM road (live)', 'straight-line': 'Straight line estimate', 'sea-illustrative': 'Sea' }

export function TmsWorkspace() {
  const m = useModel()
  const view = useApp((s) => s.tmsView)
  const set = useApp((s) => s.set)
  const ctx = useApp((s) => s.ctx)
  const carrier = useApp((s) => s.tmsCarrier)
  const shipments = m.shipments.filter((s) => carrier === 'all' || (s.carrier ? s.carrier === carrier : carrier === 'NUMILOG'))
  const trucks = m.trucks.filter((t) => carrier === 'all' || t.operator === carrier)
  const k = tmsKpis({ ...m, shipments, trucks, orders: m.orders.filter((o) => !o.shipmentId || shipments.some((s) => s.id === o.shipmentId)) })
  const shipment = m.shipments.find((s) => s.id === ctx.shipmentId)
  const truck = m.trucks.find((t) => t.id === ctx.truckId)
  const driverSelection = usePresentation((s) => (s.active ? s.driverSelection : undefined))
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row lg:justify-between">
      <section className="glass pointer-events-auto flex max-h-full min-h-0 w-full flex-col gap-3 overflow-hidden rounded-2xl p-3 lg:w-[36rem]" aria-label="Transportation workbench">
        <div>
          <div className="text-xs text-faint">TMS · Transportation workbench</div>
          <h1 className="text-xl font-semibold text-fg">Fleet and shipments</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Logistics operator">
          <span className="text-xs text-faint">Carrier</span>
          {(['all', 'NUMILOG', 'PARTNER'] as const).map((c) => (
            <button key={c} type="button" aria-pressed={carrier === c} onClick={() => set({ tmsCarrier: c })} className={cx('rounded-md border px-2 py-1 text-xs transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', carrier === c ? 'border-white/25 bg-white/10 text-fg' : 'border-white/5 text-muted hover:text-fg')}>
              {c === 'all' ? 'All operators' : c === 'NUMILOG' ? 'NUMILOG own means' : 'Partner carriers'}
            </button>
          ))}
          <span className="ms-auto text-xs text-faint">Responsible operator for every mission: <span translate="no">NUMILOG</span></span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <Kpi label="Fleet" value={k.fleet} sub="sample trucks" onClick={() => set({ tmsView: 'fleet' })} />
          <Kpi label="Active" value={k.active} sub={`${Math.round(k.utilization * 100)}% utilised`} />
          <Kpi label="In transit" value={k.inTransit} tone="#46B565" onClick={() => set({ tmsView: 'shipments' })} />
          <Kpi label="Pending" value={k.pending} sub="planned or loading" onClick={() => set({ tmsView: 'planning' })} />
          <Kpi label="Delivered" value={k.completed} onClick={() => set({ tmsView: 'history' })} />
          <Kpi label="On time" value={k.onTime === null ? 'n/a' : `${Math.round(k.onTime * 100)}%`} />
          <Kpi label="Cost per km" value={k.costPerKm ? `${Math.round(k.costPerKm)} DA` : 'n/a'} sub="simulated rates" />
          <Kpi label="Distance run" value={`${Math.round(k.km).toLocaleString('en-US')}`} sub="km delivered" />
        </div>
        <Tabs
          value={view}
          onChange={(v) => set({ tmsView: v })}
          items={[
            { id: 'shipments', label: 'Shipments', count: shipments.filter((s) => s.status !== 'delivered').length },
            { id: 'fleet', label: 'Fleet', count: trucks.length },
            { id: 'planning', label: 'Planning', count: m.shipments.filter((s) => s.status === 'planned').length },
            { id: 'history', label: 'Delivery history' },
          ]}
        />
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-white/5">
          {view === 'shipments' && <ShipmentsTable rows={shipments.filter((s) => s.status !== 'delivered')} />}
          {view === 'history' && <ShipmentsTable rows={shipments.filter((s) => s.status === 'delivered')} history />}
          {view === 'fleet' && <FleetTable rows={trucks} />}
          {view === 'planning' && <Planning />}
        </div>
        <p className="text-xs text-faint">Trucks, drivers, plates, shipments and costs are simulated. NUMILOG reports 800 trucks in total; this sample has {m.trucks.length}, {m.trucks.filter((t) => t.operator === 'PARTNER').length} of them partner carriers.</p>
      </section>
      {(shipment || truck || driverSelection) && (
        <aside className="glass pointer-events-auto flex max-h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl lg:w-[25rem]" aria-label="Transport detail">
          <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {driverSelection && <DriverSelectionCard sim={driverSelection} />}
            {shipment ? <ShipmentDetail s={shipment} /> : truck ? <TruckDetail t={truck} /> : null}
          </div>
        </aside>
      )}
    </div>
  )
}

function ShipmentsTable({ rows, history }: { rows: Shipment[]; history?: boolean }) {
  const ctx = useApp((s) => s.ctx)
  const [status, setStatus] = useState<Shipment['status'] | 'all'>('all')
  const filtered = rows.filter((s) => status === 'all' || s.status === status)
  return (
    <div className="flex h-full min-h-0 flex-col">
      {!history && (
        <div className="border-b border-white/5 p-2">
          <FilterChips value={status} onChange={setStatus} items={(['planned', 'assigned', 'loading', 'in-transit'] as const).map((s) => ({ id: s, label: SHIP_STATUS[s].label, color: SHIP_STATUS[s].color, count: rows.filter((x) => x.status === s).length }))} />
        </div>
      )}
      <DataTable
        dense
        rows={filtered}
        rowKey={(s) => s.id}
        selectedKey={ctx.shipmentId}
        onRowClick={(s) => openShipment(s.id)}
        empty={history ? 'No deliveries yet.' : 'No open shipments.'}
        columns={[
          { key: 'id', header: 'Shipment', cell: (s) => <span className="font-mono">{s.id}</span>, sort: (s) => s.id },
          { key: 'lane', header: 'Lane', cell: (s) => <span className="block max-w-[11rem] truncate">{placeCode(s.origin)} → {shipmentDest(s)}</span> },
          { key: 'truck', header: 'Truck', cell: (s) => <span className="font-mono text-xs">{s.truckId ?? '—'}</span> },
          { key: 'car', header: 'Carrier', cell: (s) => <OperatorBadge id={s.carrier} />, sort: (s) => s.carrier ?? '' },
          { key: 'km', header: 'Km', align: 'right', cell: (s) => <span className="font-mono">{Math.round(s.distance / 1000)}</span>, sort: (s) => s.distance },
          history
            ? { key: 'd', header: 'Delivered', cell: (s) => <span className="font-mono text-xs text-muted">{time(s.deliveredAt ?? 0)}</span>, sort: (s) => s.deliveredAt ?? 0 }
            : { key: 'p', header: 'Progress', cell: (s) => <Progress value={s.distance ? s.progress / s.distance : 0} /> },
          { key: 's', header: 'Status', cell: (s) => <Pill {...SHIP_STATUS[s.status]} /> },
        ]}
      />
    </div>
  )
}

function FleetTable({ rows: all }: { rows: TruckT[] }) {
  const ctx = useApp((s) => s.ctx)
  const [status, setStatus] = useState<TruckT['status'] | 'all'>('all')
  const rows = all.filter((t) => status === 'all' || t.status === status)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-white/5 p-2">
        <FilterChips value={status} onChange={setStatus} items={(Object.keys(TRUCK_STATUS) as TruckT['status'][]).map((s) => ({ id: s, label: TRUCK_STATUS[s].label, color: TRUCK_STATUS[s].color, count: all.filter((t) => t.status === s).length }))} />
      </div>
      <DataTable
        dense
        rows={rows}
        rowKey={(t) => t.id}
        selectedKey={ctx.truckId}
        onRowClick={(t) => openTruck(t.id)}
        columns={[
          { key: 'id', header: 'Truck', cell: (t) => <span className="font-mono">{t.id}</span>, sort: (t) => t.id },
          { key: 'type', header: 'Type', cell: (t) => <span className="text-xs">{VEHICLE_TYPES[t.type].label}</span>, sort: (t) => t.type },
          { key: 'home', header: 'Base', cell: (t) => <span className="font-mono text-xs">{SITE_BY_ID[t.home].code}</span>, sort: (t) => t.home },
          { key: 'op', header: 'Operator', cell: (t) => <OperatorBadge id={t.operator} />, sort: (t) => t.operator },
          { key: 'drv', header: 'Driver', cell: (t) => <span className="text-xs text-muted">{t.driver}</span> },
          { key: 'sh', header: 'Shipment', cell: (t) => <span className="font-mono text-xs">{t.shipmentId ?? '—'}</span> },
          { key: 'del', header: 'Deliveries', align: 'right', cell: (t) => <span className="font-mono">{t.deliveries}</span>, sort: (t) => t.deliveries },
          { key: 's', header: 'Status', cell: (t) => <Pill {...TRUCK_STATUS[t.status]} />, sort: (t) => t.status },
        ]}
      />
    </div>
  )
}

function Planning() {
  const m = useModel()
  const planned = m.shipments.filter((s) => s.status === 'planned')
  if (!planned.length) return <div className="p-6 text-center text-sm text-muted">No shipment is waiting for a truck. With autopilot on, trucks are assigned as soon as WMS releases a shipment.</div>
  return (
    <div className="scroll-thin h-full space-y-3 overflow-y-auto p-3">
      {planned.map((s) => {
        const options = truckCandidates(s).slice(0, 3)
        return (
          <div key={s.id} className="space-y-2 rounded-xl border border-white/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <button type="button" className="font-mono text-sm text-fg hover:underline" onClick={() => openShipment(s.id)}>
                {s.id}
              </button>
              <span className="text-xs text-muted">
                {placeCode(s.origin)} → {shipmentDest(s)} · {s.pallets} pallets · {km(s.distance)}
              </span>
            </div>
            <div className="text-xs text-faint">Needs a {VEHICLE_TYPES[s.needs].label.toLowerCase()}. Estimated freight {DZD(s.cost)} ({DZD(FREIGHT_FIXED)} fixed + {FREIGHT_RATE[s.needs]} DA per km, simulated).</div>
            {options.length ? (
              <div className="flex flex-wrap gap-2">
                {options.map((o, i) => (
                  <Button key={o.truck.id} size="sm" variant={i === 0 ? 'primary' : 'secondary'} onClick={() => assignTruck(s.id, o.truck.id)} title={`Deadhead ${km(o.deadhead)} · ${o.truck.driver}`}>
                    <Truck size={14} /> {o.truck.id} <OperatorBadge id={o.truck.operator} /> {o.deadhead < 2000 ? 'on site' : `${km(o.deadhead)} away`}
                  </Button>
                ))}
              </div>
            ) : (
              <div className="text-xs text-historical">No suitable truck available. It will be assigned when one returns.</div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ShipmentDetail({ s }: { s: Shipment }) {
  const m = useModel()
  const setCtx = useApp((st) => st.setCtx)
  const order = m.orders.find((o) => o.id === s.orderId)
  const truck = m.trucks.find((t) => t.id === s.truckId)
  const live = useSim((st) => st.opsVehicles.find((v) => v.id === s.truckId))
  const progress = s.distance ? s.progress / s.distance : 0
  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs text-faint">Shipment · road · {s.pallets} pallets</div>
          <h2 className="font-mono text-xl text-fg">{s.id}</h2>
          <div className="mt-1"><Pill {...SHIP_STATUS[s.status]} /></div>
        </div>
        <IconButton label="Close" onClick={() => setCtx({ shipmentId: undefined, truckId: undefined })}>
          <X size={16} />
        </IconButton>
      </header>
      <ol className="space-y-2" aria-label="Stops">
        <Stop label="Origin" name={placeName(s.origin)} at={s.departedAt ? `Departed ${time(s.departedAt)}` : 'Not departed'} done={Boolean(s.departedAt)} onClick={() => flyNode(s.origin)} />
        <Stop label="Destination" name={shipmentDest(s)} at={s.deliveredAt ? `Delivered ${time(s.deliveredAt)}` : s.etaAt ? `ETA ${time(live ? live.etaClock : s.etaAt)}` : `About ${formatDuration(s.durationS)} drive`} done={Boolean(s.deliveredAt)} onClick={() => flyNode(s.dest)} />
      </ol>
      <div className="space-y-1">
        <div className="flex justify-between text-xs">
          <span className="text-muted">Route progress</span>
          <span className="font-mono text-fg">{km(s.progress)} of {km(s.distance)}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full origin-left rtl:origin-right rounded-full bg-accent transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <D label="Responsible operator"><OperatorBadge id={s.operator} /></D>
        <D label="Carrier">{s.carrier ? <OperatorBadge id={s.carrier} /> : 'Not assigned'}</D>
        <D label="Truck">{truck ? `${truck.id} · ${VEHICLE_TYPES[truck.type].label}` : 'Not assigned'}</D>
        <D label="Driver and plate">{truck ? `${truck.driver} · ${truck.plate}` : '—'}</D>
        <D label="Fuel (simulated)">{s.fuelL ? `${s.fuelL.toLocaleString('en-US')} L` : `≈ ${Math.round((s.distance / 1000) * (FUEL_L_PER_100[s.needs] / 100)).toLocaleString('en-US')} L planned`}</D>
        <D label="Incidents">{s.incidents.length ? `${s.incidents.length} reported` : 'None'}</D>
        {s.container && <D label="Container">{s.container}</D>}
        <D label="Travel time">{formatDuration(s.durationS)}</D>
        <D label="Route">{SOURCE[s.routeSource]}</D>
        <D label="Freight cost">{DZD(s.cost)}</D>
        <D label="Speed (assumed)">{live?.speedKmh ? `${live.speedKmh} km/h` : '—'}</D>
        <D label="Order">{s.orderId}</D>
      </dl>
      <div className="flex flex-wrap gap-2">
        {s.status === 'in-transit' && s.truckId && (
          <Button size="sm" variant="primary" onClick={() => trackTruck(s.truckId!)}>
            <Crosshair size={14} /> Follow truck
          </Button>
        )}
        {s.status === 'in-transit' && s.truckId && (
          <Button size="sm" variant="danger" onClick={() => engine.injectDelay(s.truckId!)} title="Simulated disruption">
            Inject 2 h delay
          </Button>
        )}
        {s.status === 'planned' && (
          <Button size="sm" variant="primary" onClick={() => assignTruck(s.id)}>
            Assign best truck
          </Button>
        )}
      </div>
      {order && (
        <div className="space-y-2">
          <div className="text-xs font-medium tracking-wide text-faint uppercase">Document flow</div>
          <DocumentFlow compact order={order} onStage={(sys) => (sys === 'WMS' && order.siteId ? openSite(order.siteId, 'outbound') : sys === 'ERP' ? openOrder(order.id) : undefined)} />
        </div>
      )}
      <div className="space-y-2">
        <div className="text-xs font-medium tracking-wide text-faint uppercase">Tracking events</div>
        <Timeline items={[...s.events].reverse().map((e) => ({ at: e.at, title: e.text, tag: e.code }))} />
      </div>
      <div className="flex flex-wrap gap-2 border-t border-white/5 pt-3">
        <Button size="sm" variant="ghost" onClick={() => openOrder(s.orderId)}>
          <Database size={14} /> Order in ERP
        </Button>
        {SITE_BY_ID[s.origin] && (
          <Button size="sm" variant="ghost" onClick={() => openSite(s.origin, 'outbound')}>
            <WarehouseIcon size={14} /> Origin in WMS
          </Button>
        )}
        {SITE_BY_ID[s.dest] && (
          <Button size="sm" variant="ghost" onClick={() => openSite(s.dest, 'inbound')}>
            <WarehouseIcon size={14} /> Receiving in WMS
          </Button>
        )}
        {s.declarationId && (
          <Button size="sm" variant="ghost" onClick={() => openDeclaration(s.declarationId)}>
            <Stamp size={14} /> Customs in ALCES
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => openTrace(s.id)}>
          <TreeStructure size={14} /> Trace
        </Button>
        <Button size="sm" variant="ghost" onClick={() => openBi('transport')}>
          <ChartBar size={14} /> Transport report
        </Button>
        <Button size="sm" variant="ghost" onClick={() => flyNode(s.dest)}>
          <MapPin size={14} /> Destination
        </Button>
      </div>
      <SimNotice />
    </div>
  )
}

function TruckDetail({ t }: { t: TruckT }) {
  const m = useModel()
  const setCtx = useApp((st) => st.setCtx)
  const history = m.shipments.filter((s) => s.truckId === t.id).slice(0, 8)
  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs text-faint">{VEHICLE_TYPES[t.type].label} · base {SITE_BY_ID[t.home].name}</div>
          <h2 className="font-mono text-xl text-fg">{t.id}</h2>
          <div className="mt-1"><Pill {...TRUCK_STATUS[t.status]} /></div>
        </div>
        <IconButton label="Close" onClick={() => setCtx({ truckId: undefined })}>
          <X size={16} />
        </IconButton>
      </header>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <D label="Operator"><OperatorBadge id={t.operator} /></D>
        <D label="Make">{t.make}</D>
        <D label="Plate (fictional)">{t.plate}</D>
        <D label="Driver (fictional)">{t.driver}</D>
        <D label="Fuel used (sim)">{t.fuelL.toLocaleString('en-US')} L</D>
        <D label="Current location">{placeName(t.location)}</D>
        <D label="Odometer">{t.km.toLocaleString('en-US')} km</D>
        <D label="Deliveries (sim)">{t.deliveries}</D>
        <D label="Shipment">{t.shipmentId ?? 'None'}</D>
      </dl>
      <div className="flex flex-wrap gap-2">
        {t.status === 'in-transit' && <Button size="sm" variant="primary" onClick={() => trackTruck(t.id)}><Crosshair size={14} /> Follow</Button>}
        {t.shipmentId && <Button size="sm" variant="secondary" onClick={() => openShipment(t.shipmentId!)}>Open shipment</Button>}
      </div>
      <div className="space-y-2">
        <div className="text-xs font-medium tracking-wide text-faint uppercase">Delivery history</div>
        <DataTable
          dense
          rows={history}
          rowKey={(s) => s.id}
          onRowClick={(s) => openShipment(s.id)}
          empty="No shipments yet."
          columns={[
            { key: 'id', header: 'Shipment', cell: (s) => <span className="font-mono text-xs">{s.id}</span> },
            { key: 'lane', header: 'To', cell: (s) => <span className="block max-w-[9rem] truncate text-xs">{shipmentDest(s)}</span> },
            { key: 's', header: 'Status', cell: (s) => <Pill {...SHIP_STATUS[s.status]} /> },
          ]}
        />
      </div>
    </div>
  )
}

function Stop({ label, name, at, done, onClick }: { label: string; name: string; at: string; done: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-start gap-3 rounded-lg p-2 text-start hover:bg-white/5">
        <span className={`mt-1 size-3 shrink-0 rounded-full border-2 ${done ? 'border-accent bg-accent' : 'border-white/40'}`} />
        <span className="min-w-0">
          <span className="block text-xs text-faint">{label}</span>
          <span className="block truncate text-sm text-fg">{name}</span>
          <span className="block font-mono text-xs text-muted">{at}</span>
        </span>
      </button>
    </li>
  )
}

function DriverSelectionCard({ sim }: { sim: DriverSelectionSim }) {
  return (
    <div className="space-y-2.5 rounded-xl border border-accent/35 bg-accent/[0.06] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
          <UserCheck size={15} weight="fill" /> Driver selection · 5 candidates
        </span>
        <span className="text-[11px] text-muted">
          {sim.evaluating ? 'Evaluating rest & availability…' : 'Well-rested driver selected'}
        </span>
      </div>
      <div className="space-y-1.5">
        {sim.candidates.map((c) => {
          const badge =
            c.status === 'unavailable'
              ? { label: 'Unavailable', cls: 'border-red-500/30 bg-red-500/10 text-red-300' }
              : c.status === 'low-rest'
                ? { label: 'Short rest', cls: 'border-amber-400/30 bg-amber-400/10 text-amber-200' }
                : { label: c.selected ? 'Selected' : 'Well-rested', cls: 'border-accent/45 bg-accent/20 text-accent' }
          return (
            <div
              key={c.id}
              className={cx(
                'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition',
                c.selected
                  ? 'border-accent bg-accent/15 shadow-sm'
                  : c.status === 'unavailable'
                    ? 'border-white/5 bg-white/[0.02] opacity-60'
                    : 'border-white/10 bg-white/[0.03]',
              )}
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-fg">
                  {c.driver} <span className="font-mono text-[11px] text-muted">· {c.truckId}</span>
                </div>
                <div className="truncate text-[11px] text-faint">
                  {c.reason} · Last trip: {c.lastTripAgo}
                </div>
              </div>
              <span className={cx('shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium', badge.cls)}>
                {badge.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function D({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="truncate text-fg">{children}</dd>
    </div>
  )
}
