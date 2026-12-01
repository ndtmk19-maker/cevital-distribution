import { ArrowRight, Crosshair, MapPin, Path, Timer, Truck, Warning, X, NavigationArrow, CheckCircle, Circle } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { CATEGORY_META, LOCATIONS, LOCATION_BY_ID } from '../data/locations'
import { SOURCE_BY_ID } from '../data/sources'
import type { LocationRecord } from '../data/types'
import { WILAYA_BY_CODE } from '../data/wilayas'
import { globe } from '../globe/controller'
import { engine, formatClock, useSim, type VehicleSnapshot } from '../sim/engine'
import { SCENARIOS } from '../sim/scenarios'
import { CUSTOMER_BY_ID, PRODUCT_BY_SKU, VESSEL_BY_ID } from '../ops/catalog'
import { useModel } from '../ops/model'
import { openCustomer, openOrder, openShipment, openVessel } from '../ops/nav'
import { destinationLabel } from '../ops/selectors'
import { OrderPill } from './enterprise'
import { useApp } from '../store'
import { CategoryGlyph } from './Sidebar'
import { Button, IconButton, SectionLabel, SourceLink, VerificationBadge, cx, km } from './ui'

export function InfoPanel() {
  const selection = useApp((s) => s.selection)
  const select = useApp((s) => s.select)
  if (!selection) return null
  return (
    <aside className="glass pointer-events-auto flex max-h-full w-full flex-col overflow-hidden rounded-2xl rise-in md:w-[24rem]" aria-label="Information panel">
      <div className="flex justify-end px-2 pt-2">
        <IconButton label="Close panel (Esc)" onClick={() => select(null)}>
          <X size={16} />
        </IconButton>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {selection.type === 'location' && <LocationDetail location={LOCATION_BY_ID[selection.id]} />}
        {selection.type === 'wilaya' && <WilayaDashboard code={selection.code} />}
        {selection.type === 'vehicle' && <VehicleDetail id={selection.id} />}
        {selection.type === 'customer' && <CustomerDetail id={selection.id} />}
      </div>
    </aside>
  )
}

function Header({ eyebrow, title, glyph, badge, sub }: { eyebrow: string; title: string; glyph?: ReactNode; badge?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="-mt-6 space-y-2 pe-8">
      <div className="flex items-center gap-2 text-xs text-muted">
        {glyph}
        {eyebrow}
      </div>
      <h2 className="text-xl font-semibold text-fg">{title}</h2>
      {sub}
      {badge}
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-1">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="min-w-0 text-sm text-fg">{children}</dd>
    </div>
  )
}

function Block({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-white/5 pt-4">
      <SectionLabel action={action}>{title}</SectionLabel>
      {children}
    </section>
  )
}

function routeFrom(id: string, direction: 'from' | 'to') {
  const app = useApp.getState()
  app.setManual(direction === 'from' ? { from: id, routeKey: null } : { to: id, routeKey: null })
  app.set({ dockTab: 'manual' })
  app.toast(direction === 'from' ? `Origin set to ${LOCATION_BY_ID[id].name}. Choose a destination in the manual tab.` : `Destination set to ${LOCATION_BY_ID[id].name}.`)
}

const OWNERSHIP: Record<LocationRecord['ownership'], string> = {
  'cevital-subsidiary': 'Cevital Group entity',
  'third-party': 'Third party, related to Cevital operations',
  'commercial-partner': 'Commercial partner',
  'independent-distributor': 'Independent distributor',
}

function LocationDetail({ location: l }: { location: LocationRecord }) {
  const w = WILAYA_BY_CODE[l.wilayaCode]
  return (
    <div className="space-y-4">
      <Header
        eyebrow={`${CATEGORY_META[l.category].label} · ${l.kind}`}
        title={l.name}
        glyph={<CategoryGlyph category={l.category} size={16} />}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <VerificationBadge status={l.verification} />
            <span className="text-xs text-faint">Checked {l.verifiedOn}</span>
          </div>
        }
      />
      <p className="text-sm text-muted">{l.description}</p>

      {l.routable && (
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" onClick={() => routeFrom(l.id, 'from')}>
            <NavigationArrow size={14} /> Route from here
          </Button>
          <Button size="sm" variant="secondary" onClick={() => routeFrom(l.id, 'to')}>
            <MapPin size={14} /> Route to here
          </Button>
        </div>
      )}

      <Block title="Location">
        <dl>
          <Row label="Wilaya">
            <button type="button" className="text-start underline decoration-white/20 underline-offset-2 hover:decoration-white/60" onClick={() => { useApp.getState().select({ type: 'wilaya', code: w.code }); globe.flyToWilaya(w.code) }}>
              {String(w.code).padStart(2, '0')} · {w.name}
            </button>
          </Row>
          <Row label="Coordinates">
            <span className="font-mono tabular" dir="ltr">
              {l.coordinates.latitude.toFixed(4)}° N, {Math.abs(l.coordinates.longitude).toFixed(4)}° {l.coordinates.longitude < 0 ? 'W' : 'E'}
            </span>
          </Row>
          <Row label="Precision">
            {l.precision === 'site' ? 'Site position mapped in OpenStreetMap' : l.precision === 'locality' ? 'Locality level; exact site not published' : 'City level; exact site not published'}
          </Row>
          <Row label="Position source">
            <SourceLink id={l.coordinateSourceId} compact />
          </Row>
        </dl>
      </Block>

      <Block title="Company relationship">
        <dl>
          <Row label="Operator">{l.operator}</Row>
          <Row label="Ownership">{OWNERSHIP[l.ownership]}</Row>
        </dl>
        <p className="text-sm text-muted">{l.relationship}</p>
      </Block>

      <Block title="Available information">
        <ul className="space-y-3">
          {l.facts.map((f) => (
            <li key={f.label} className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs text-faint">{f.label}</span>
                <VerificationBadge status={f.status} className="shrink-0" />
              </div>
              <div className={cx('text-sm', f.status === 'unavailable' ? 'text-muted' : 'text-fg')}>
                <span className={f.status === 'unavailable' ? '' : 'font-mono tabular'}>{f.value}</span>
                {f.unit && <span className="ms-1 text-xs text-muted">{f.unit}</span>}
              </div>
              {f.note && <div className="text-xs text-faint">{f.note}</div>}
              {f.status !== 'unavailable' && <SourceLink id={f.sourceId} compact />}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Sources">
        <ul className="space-y-2">
          {l.sourceIds.map((id) => (
            <li key={id} className="space-y-0.5">
              <SourceLink id={id} />
              <div className="text-xs text-faint">{SOURCE_BY_ID[id].published ? `Published ${SOURCE_BY_ID[id].published}` : 'Undated page'} · read {SOURCE_BY_ID[id].accessed}</div>
            </li>
          ))}
        </ul>
      </Block>
    </div>
  )
}

function Figure({ label, value, status, hint }: { label: string; value: string; status: 'official' | 'historical' | 'unavailable' | 'simulation'; hint?: string }) {
  return (
    <div className="space-y-1 rounded-xl border border-white/5 bg-white/[0.02] p-3">
      <div className="text-xs text-faint">{label}</div>
      <div className={cx('text-sm', status === 'unavailable' ? 'text-muted' : 'font-mono text-lg text-fg tabular')}>{value}</div>
      <VerificationBadge status={status} />
      {hint && <div className="text-xs text-faint">{hint}</div>}
    </div>
  )
}

function WilayaDashboard({ code }: { code: number }) {
  const w = WILAYA_BY_CODE[code]
  const sites = LOCATIONS.filter((l) => l.wilayaCode === code)
  const count = (fn: (l: LocationRecord) => boolean) => sites.filter(fn).length
  const platforms = count((l) => l.category === 'platform')
  const clr = count((l) => l.category === 'warehouse')
  const agencies = count((l) => l.kind === 'NUMILOG transport agency')
  const stores = count((l) => l.category === 'store')
  const routes = SCENARIOS.flatMap((s) =>
    s.vehicles.flatMap((v) => v.legs.filter((leg) => [leg.from, leg.to].some((id) => LOCATION_BY_ID[id]?.wilayaCode === code)).map((leg) => ({ scenario: s.title, leg }))),
  )
  const parent = w.parentCode ? WILAYA_BY_CODE[w.parentCode] : null
  const products =
    code === 6
      ? { value: 'Sugar, oils, margarine, water, soft drinks, canned goods, lime (produced here)', status: 'official' as const }
      : { value: 'Not publicly documented', status: 'unavailable' as const }
  return (
    <div className="space-y-4">
      <Header
        eyebrow={`Wilaya ${String(w.code).padStart(2, '0')}`}
        title={w.name}
        sub={
          <div className="text-base text-muted" dir="rtl" lang="ar">
            {w.nameAr}
          </div>
        }
        badge={<div className="text-xs text-faint">Capital: {w.capital}</div>}
      />

      <Block title="Geography">
        <dl>
          <Row label="Capital position">
            <span className="font-mono tabular" dir="ltr">
              {w.latitude.toFixed(4)}° N, {Math.abs(w.longitude).toFixed(4)}° {w.longitude < 0 ? 'W' : 'E'}
            </span>
          </Row>
          <Row label="Map area">
            {parent
              ? `Created by the 2019 territorial reform. The open dataset predates it, so the dashed outline shows the former wilaya of ${parent.name}.`
              : 'Boundary from geoBoundaries ADM1 (2017). Areas later split off in 2019 may be included.'}
          </Row>
          <Row label="Sources">
            <div className="flex flex-col gap-1">
              <SourceLink id="osm" compact />
              <SourceLink id="geoboundaries" compact />
              {parent && <SourceLink id="joradp-19-12" compact />}
            </div>
          </Row>
        </dl>
      </Block>

      <Block title="Logistics information">
        <div className="grid grid-cols-2 gap-2">
          <Figure label="NUMILOG trucks based here" value="Not publicly documented" status="unavailable" hint="Only a national fleet total is published." />
          <Figure label="Logistics platforms" value={platforms ? String(platforms) : 'None listed'} status={platforms ? 'official' : 'unavailable'} hint="From NUMILOG’s platform list" />
          <Figure label="Regional centres (CLR)" value={clr ? String(clr) : 'None listed'} status={clr ? 'official' : 'unavailable'} hint="From NUMILOG’s CLR list" />
          <Figure label="Transport agencies" value={agencies ? String(agencies) : 'None listed'} status={agencies ? 'official' : 'unavailable'} />
          <Figure label="Documented stores" value={stores ? String(stores) : 'Not publicly documented'} status={stores ? 'historical' : 'unavailable'} hint="UNO store addresses are not published." />
          <Figure label="Distribution partners" value="Not publicly documented" status="unavailable" />
        </div>
      </Block>

      <Block title="Distribution information">
        <dl>
          <Row label="Products">
            <span className={products.status === 'unavailable' ? 'text-muted' : ''}>{products.value}</span>
          </Row>
        </dl>
        {sites.length ? (
          <ul className="space-y-1">
            {sites.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => { useApp.getState().select({ type: 'location', id: l.id }); globe.flyToLocation(l.id) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start hover:bg-white/5">
                  <CategoryGlyph category={l.category} size={18} />
                  <span className="min-w-0 flex-1 truncate text-sm text-fg">{l.name}</span>
                  <VerificationBadge status={l.verification} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-white/10 p-3 text-sm text-muted">
            No Cevital, NUMILOG or Numidis site is publicly documented in this wilaya. Products may still reach it through channels that are not published; none are invented here.
          </p>
        )}
      </Block>

      <Block title="Simulated routes touching this wilaya">
        {routes.length ? (
          <ul className="space-y-1">
            {routes.map(({ scenario, leg }, i) => (
              <li key={i} className="flex items-center gap-2 text-sm text-fg">
                <Path size={14} className="shrink-0 text-simulation" />
                <span className="min-w-0 flex-1 truncate">
                  {LOCATION_BY_ID[leg.from]?.name ?? 'Sea approach'} <ArrowRight size={12} className="inline text-faint" /> {LOCATION_BY_ID[leg.to]?.name}
                </span>
                <span className="shrink-0 text-xs text-faint">{scenario}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No scenario passes through here. Use the manual tab to create one.</p>
        )}
        <VerificationBadge status="simulation" />
      </Block>
    </div>
  )
}

const STATUS_TEXT: Record<VehicleSnapshot['status'], string> = {
  queued: 'Waiting to depart',
  'en-route': 'En route',
  arrived: 'At stop, waiting for presenter',
  unloading: 'Unloading (simulated 45 min)',
  delayed: 'Delayed (simulated disruption)',
  completed: 'Journey complete',
}

function CustomerDetail({ id }: { id: string }) {
  const c = CUSTOMER_BY_ID[id]
  const m = useModel()
  if (!c || !m) return null
  const orders = m.orders.filter((o) => o.customerId === id)
  const open = orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
  return (
    <div className="space-y-4">
      <Header eyebrow={`${c.channel} · ${c.city}`} title={c.name} badge={<VerificationBadge status={c.channel === 'Company retail (UNO)' ? 'historical' : 'simulation'} />} />
      <p className="text-sm text-muted">
        {c.channel === 'Company retail (UNO)' ? 'The UNO Sétif hypermarket is documented by Cevital (2016). Orders shown here are simulated.' : 'Fictional distributor created for the simulated ERP. Placed on the wilaya capital.'}
      </p>
      <Block title={`Orders (${orders.length}, ${open.length} open)`}>
        <ul className="space-y-1">
          {orders.slice(0, 8).map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => openOrder(o.id)} className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-start hover:bg-white/5">
                <span className="font-mono text-sm text-fg">{o.id}</span>
                <OrderPill status={o.status} />
              </button>
            </li>
          ))}
          {!orders.length && <li className="text-sm text-muted">No orders yet.</li>}
        </ul>
      </Block>
      <Button size="sm" variant="secondary" onClick={() => openCustomer(c.id)}>Open customer in ERP</Button>
    </div>
  )
}

function OpsContext({ id }: { id: string }) {
  const m = useModel()
  if (!m) return null
  const truck = m.trucks.find((t) => t.id === id)
  const shipment = truck?.shipmentId ? m.shipments.find((s) => s.id === truck.shipmentId) : m.shipments.find((s) => s.truckId === id && s.status === 'in-transit')
  const voyage = m.voyages.find((v) => v.vesselId === id && v.status !== 'completed')
  if (shipment) {
    const order = m.orders.find((o) => o.id === shipment.orderId)
    return (
      <Block title="Assigned shipment (TMS)">
        <dl>
          <Row label="Shipment">{shipment.id}</Row>
          <Row label="Order">{order?.id}</Row>
          <Row label="Destination">{order ? destinationLabel(order) : shipment.dest}</Row>
          <Row label="Load">{order?.lines.map((l) => `${l.pallets}× ${PRODUCT_BY_SKU[l.sku].name}`).join(', ')}</Row>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => openShipment(shipment.id)}>Open in TMS</Button>
          {order && <Button size="sm" variant="ghost" onClick={() => openOrder(order.id)}>Order in ERP</Button>}
        </div>
      </Block>
    )
  }
  if (voyage) {
    const p = VESSEL_BY_ID[voyage.vesselId]
    return (
      <Block title="Voyage (maritime)">
        <dl>
          <Row label="Vessel">{p.name}</Row>
          <Row label="Cargo">{p.tonnes.toLocaleString('en-US')} t, {p.cargo === 'RAW-SUG' ? 'raw sugar' : 'crude vegetable oil'}</Row>
          <Row label="From">{p.originPort}</Row>
        </dl>
        <Button size="sm" variant="secondary" onClick={() => openVessel(p.id)}>Open in maritime</Button>
      </Block>
    )
  }
  return null
}

function VehicleDetail({ id }: { id: string }) {
  const v = useSim((s) => s.vehicles.find((x) => x.id === id) ?? s.opsVehicles.find((x) => x.id === id))
  const clock = useSim((s) => s.clock)
  const tracking = useApp((s) => s.tracking)
  const set = useApp((s) => s.set)
  if (!v) return <p className="text-sm text-muted">This simulated vehicle was removed when the scenario was reset.</p>
  return (
    <div className="space-y-4">
      <Header
        eyebrow={v.typeLabel}
        title={v.id}
        glyph={<Truck size={16} />}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <VerificationBadge status="simulation" />
            <span className="text-xs text-faint">isRealFleetTracking: false</span>
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant={tracking ? 'primary' : 'secondary'} onClick={() => set({ tracking: !tracking })}>
          <Crosshair size={14} /> {tracking ? 'Tracking on' : 'Track camera'}
        </Button>
        <Button size="sm" variant="danger" disabled={v.status !== 'en-route'} onClick={() => engine.injectDelay(v.id)} title="Simulation only: hold this truck for two simulated hours">
          <Warning size={14} /> Inject 2 h delay
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted">{STATUS_TEXT[v.status]}</span>
          <span className="font-mono text-fg tabular">{Math.round(v.progress * 100)}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full origin-left rtl:origin-right rounded-full bg-accent transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: `scaleX(${v.progress})` }} />
        </div>
      </div>

      <Block title="Journey">
        <dl>
          <Row label="Origin">{v.originName}</Row>
          <Row label="Destination">{v.destinationName}</Row>
          <Row label="Current leg">{v.currentLeg ? `${v.currentLeg.fromName} to ${v.currentLeg.toName}` : 'None'}</Row>
          <Row label="Position">
            <span className="font-mono tabular" dir="ltr">
              {v.position[1].toFixed(3)}°, {v.position[0].toFixed(3)}°
            </span>
          </Row>
          <Row label="Speed (assumed)">
            <span className="font-mono tabular">{v.speedKmh} km/h</span>
          </Row>
          <Row label="Driven">
            <span className="font-mono tabular">
              {km(v.odometer)} of {km(v.totalDistance)}
            </span>
          </Row>
          <Row label="Simulated ETA">
            <span className="inline-flex items-center gap-1 font-mono tabular">
              <Timer size={14} className="text-faint" /> {v.status === 'completed' ? 'Arrived' : formatClock(v.etaClock)}
            </span>
          </Row>
          <Row label="Sim clock">
            <span className="font-mono tabular">{formatClock(clock)}</span>
          </Row>
          <Row label="Cargo">{v.cargo}</Row>
          <Row label="Route geometry">
            {v.currentLeg?.source === 'osrm-precomputed' && 'OSRM on OpenStreetMap roads (precomputed)'}
            {v.currentLeg?.source === 'osrm-live' && 'OSRM on OpenStreetMap roads (live)'}
            {v.currentLeg?.source === 'straight-line' && 'Straight line approximation'}
            {v.currentLeg?.source === 'sea-illustrative' && 'Illustrative sea approach'}
          </Row>
        </dl>
      </Block>

      <Block title="Stops">
        <ol className="space-y-2">
          {v.legs.map((l, i) => (
            <li key={i} className="flex items-start gap-2">
              {l.status === 'completed' ? <CheckCircle size={16} weight="fill" className="mt-0.5 text-accent" /> : l.status === 'active' ? <Circle size={16} weight="duotone" className="mt-0.5 text-accent" /> : <Circle size={16} className="mt-0.5 text-faint" />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-fg">{l.toName}</div>
                <div className="text-xs text-faint">
                  {l.mode === 'sea' ? 'Sea' : 'Road'} · {Math.round(l.distance / 1000)} km
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Block>

      {v.kind === 'ops' && <OpsContext id={v.id} />}

      <p className="rounded-xl border border-simulation/20 bg-simulation/5 p-3 text-xs text-muted">
        Educational simulation. This truck, its cargo, speed and timing are not NUMILOG data and are not connected to any real GPS or fleet management system.
      </p>
    </div>
  )
}
