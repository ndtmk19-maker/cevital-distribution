import { Anchor, Boat, Crosshair, Warehouse as WarehouseIcon, X } from '@phosphor-icons/react'
import { useEffect } from 'react'
import { DISCHARGE_TONNES_PER_HOUR, RAW_MATERIALS, SEA_LANES, VESSELS, VESSEL_BY_ID, cargoName } from '../ops/catalog'
import { DECL_STATUS } from '../ops/customs'
import { placeName } from '../ops/places'
import { scheduleNextVoyage, useModel, type Voyage } from '../ops/model'
import { openDeclaration, openSite, openVessel } from '../ops/nav'
import { formatClock, formatDuration, useSim } from '../sim/engine'
import { VEHICLE_TYPES } from '../sim/vehicles'
import { globe } from '../globe/controller'
import { useApp } from '../store'
import { Kpi, Pill, Section, SimNotice, Timeline } from '../components/enterprise'
import { Button, IconButton, SourceLink } from '../components/ui'

const STATUS: Record<Voyage['status'], { label: string; color: string }> = {
  scheduled: { label: 'Scheduled', color: '#8FB3FF' },
  'at-sea': { label: 'At sea', color: '#4C8DFF' },
  anchored: { label: 'Anchored', color: '#D8B04A' },
  discharging: { label: 'Discharging', color: '#46B565' },
  completed: { label: 'Completed', color: '#7FA88C' },
}
const time = (t: number) => formatClock(t).replace('Day ', 'D')

export function currentVoyage(voyages: Voyage[], vesselId: string) {
  return voyages.find((v) => v.vesselId === vesselId && v.status !== 'completed') ?? voyages.find((v) => v.vesselId === vesselId)
}

export function MaritimeWorkspace() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const setCtx = useApp((s) => s.setCtx)
  useEffect(() => {
    globe.flyMediterranean(2.5)
  }, [])
  const berthed = m.voyages.find((v) => v.status === 'discharging' && VESSEL_BY_ID[v.vesselId].cargo !== 'CNT')
  const boxes = m.voyages.filter((v) => VESSEL_BY_ID[v.vesselId].cargo === 'CNT' && (v.status === 'discharging' || v.status === 'anchored'))
  const selected = ctx.vesselId ? currentVoyage(m.voyages, ctx.vesselId) : undefined
  const done = m.voyages.filter((v) => v.status === 'completed')
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row lg:justify-between">
      <section className="glass pointer-events-auto scroll-thin flex max-h-full min-h-0 w-full flex-col gap-3 overflow-y-auto rounded-2xl p-3 lg:w-[30rem]" aria-label="Maritime logistics">
        <div>
          <div className="text-xs text-faint">Maritime · inbound bulk</div>
          <h1 className="text-xl font-semibold text-fg">Vessels and the Béjaïa terminal</h1>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Kpi label="At sea" value={m.voyages.filter((v) => v.status === 'at-sea').length} tone="#4C8DFF" />
          <Kpi label="Waiting or berthed" value={m.voyages.filter((v) => v.status === 'anchored' || v.status === 'discharging').length} />
          <Kpi label="Discharged" value={`${Math.round(done.reduce((s, v) => s + v.discharged, 0) / 1000)}k t`} sub={`${done.length} voyages`} />
        </div>
        <Section title="Cevital terminal, port of Béjaïa" action={<Button size="sm" variant="ghost" onClick={() => globe.flyToPoint(5.089, 36.7535, 20_000)}><Anchor size={14} /> View</Button>}>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Berth</span>
            {berthed ? <button type="button" className="text-fg hover:underline" onClick={() => openVessel(berthed.vesselId)}>{VESSEL_BY_ID[berthed.vesselId].name}</button> : <span className="text-faint">Free</span>}
          </div>
          {berthed && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted">Discharge</span>
                <span className="font-mono text-fg">{Math.round(berthed.discharged).toLocaleString('en-US')} / {VESSEL_BY_ID[berthed.vesselId].tonnes.toLocaleString('en-US')} t</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/5">
                <div className="h-full origin-left rtl:origin-right rounded-full bg-accent transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: `scaleX(${berthed.discharged / VESSEL_BY_ID[berthed.vesselId].tonnes})` }} />
              </div>
              <div className="text-xs text-faint">About {formatDuration(((VESSEL_BY_ID[berthed.vesselId].tonnes - berthed.discharged) / DISCHARGE_TONNES_PER_HOUR) * 3600)} remaining</div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>Unloading rate {DISCHARGE_TONNES_PER_HOUR.toLocaleString('en-US')} t/h (official Cevital figure)</span>
            <SourceLink id="cevital-agro" compact />
          </div>
          {(['RAW-SUG', 'RAW-OIL'] as const).map((key) => (
            <div key={key} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted">{RAW_MATERIALS[key].name}</span>
                <span className="font-mono text-fg">{Math.round(m.raw[key]).toLocaleString('en-US')} t</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                <div className="h-full origin-left rtl:origin-right rounded-full bg-[#4C8DFF]" style={{ transform: `scaleX(${m.raw[key] / RAW_MATERIALS[key].capacity})` }} />
              </div>
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => openSite('cevital-complex', 'inbound')}>
            <WarehouseIcon size={14} /> Receiving at the complex (WMS)
          </Button>
        </Section>
        <Section title="Container terminals, Algiers and Béjaïa">
          {boxes.length ? (
            boxes.map((v) => {
              const p = VESSEL_BY_ID[v.vesselId]
              const d = m.declarations.find((x) => x.vesselId === v.vesselId && x.voyage === v.voyage && x.status !== 'rejected')
              return (
                <div key={v.voyage} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <button type="button" className="truncate text-fg hover:underline" onClick={() => openVessel(v.vesselId)}>{p.name}</button>
                    <span className="text-xs text-muted">{placeName(v.port)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full origin-left rtl:origin-right rounded-full bg-accent transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: `scaleX(${v.discharged / (p.teu ?? 1)})` }} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-faint">
                    <span>{v.status === 'anchored' ? 'Anchored, waiting for a berth' : `${Math.round(v.discharged)} of ${p.teu} moves · ${v.cnDone} of ${p.consignment!.length} Cevital containers in the yard`}</span>
                    {d && <button type="button" className="shrink-0 hover:text-fg hover:underline" onClick={() => openDeclaration(d.id)}>{DECL_STATUS[d.status].label}</button>}
                  </div>
                </div>
              )
            })
          ) : (
            <p className="text-xs text-faint">No container feeder alongside. Cevital containers are cleared through ALCES, then NUMILOG trucks them to the Béjaïa complex.</p>
          )}
        </Section>
        <Section title="Chartered vessels">
          <ul className="space-y-2">
            {VESSELS.map((p) => {
              const v = currentVoyage(m.voyages, p.id)
              if (!v) return null
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => openVessel(p.id)} className={`w-full space-y-1 rounded-xl border p-3 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/5 ${ctx.vesselId === p.id ? 'border-accent/40 bg-accent/5' : 'border-white/5'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-medium text-fg"><Boat size={16} /> {p.name}</span>
                      <Pill {...STATUS[v.status]} />
                    </div>
                    <div className="text-xs text-muted">{p.kind} · {cargoName(p)} · from {p.originPort} to {placeName(v.port)}</div>
                    {v.status === 'at-sea' && (
                      <div className="h-1 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full origin-left rtl:origin-right rounded-full bg-[#4C8DFF]" style={{ transform: `scaleX(${v.progress / v.distance})` }} />
                      </div>
                    )}
                    {v.status === 'scheduled' && <div className="font-mono text-xs text-faint">Enters the Mediterranean leg {time(v.departAt)}</div>}
                  </button>
                </li>
              )
            })}
          </ul>
        </Section>
        <SimNotice />
      </section>
      {selected && <VesselDetail v={selected} onClose={() => setCtx({ vesselId: undefined })} />}
    </div>
  )
}

function VesselDetail({ v, onClose }: { v: Voyage; onClose: () => void }) {
  const p = VESSEL_BY_ID[v.vesselId]
  const lane = SEA_LANES.find((l) => l.id === p.lane)!
  const live = useSim((s) => s.opsVehicles.find((x) => x.id === v.vesselId))
  return (
    <aside className="glass pointer-events-auto scroll-thin flex max-h-full min-h-0 w-full flex-col gap-4 overflow-y-auto rounded-2xl p-4 lg:w-[25rem]" aria-label="Vessel detail">
      <header className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs text-faint">{p.kind} · voyage {v.voyage} · simulated</div>
          <h2 className="text-xl font-semibold text-fg">{p.name}</h2>
          <div className="mt-1"><Pill {...STATUS[v.status]} /></div>
        </div>
        <IconButton label="Close" onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <Field label="Cargo">{cargoName(p)}</Field>
        <Field label="Quantity">{p.cargo === 'CNT' ? `${p.teu} container moves` : `${p.tonnes.toLocaleString('en-US')} t`}</Field>
        <Field label="Port of origin">{p.originPort}</Field>
        <Field label="Destination port">{p.cargo === 'CNT' ? placeName(v.port) : 'Béjaïa, Cevital terminal'}</Field>
        {v.bonded > 0 && <Field label="Under customs control">{Math.round(v.bonded).toLocaleString('en-US')} t</Field>}
        <Field label="Route shown">{lane.origin}</Field>
        <Field label="Inbound delivery">{v.inbound}</Field>
        {v.status === 'at-sea' && <Field label="ETA Béjaïa">{live ? time(live.etaClock) : '—'}</Field>}
        {v.status === 'at-sea' && <Field label="Speed (assumed)">{VEHICLE_TYPES.vessel.speedKmh} km/h</Field>}
        {(v.status === 'discharging' || v.status === 'completed') && <Field label="Discharged">{p.cargo === 'CNT' ? `${Math.round(v.discharged)} moves` : `${Math.round(v.discharged).toLocaleString('en-US')} t`}</Field>}
      </dl>
      <div className="flex flex-wrap gap-2">
        {v.status === 'at-sea' && (
          <Button size="sm" variant="primary" onClick={() => { useApp.getState().select({ type: 'vehicle', id: v.vesselId }); useApp.getState().set({ tracking: true }) }}>
            <Crosshair size={14} /> Follow vessel
          </Button>
        )}
        {v.status === 'completed' && (
          <Button size="sm" variant="secondary" onClick={() => scheduleNextVoyage(v.vesselId)}>
            Release next voyage now
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => openSite('cevital-complex', 'inbound')}>
          <WarehouseIcon size={14} /> Silos and receiving
        </Button>
      </div>
      <CustomsBox v={v} />
      <div className="space-y-2">
        <div className="text-xs font-medium tracking-wide text-faint uppercase">Voyage events</div>
        <Timeline items={[...v.events].reverse().map((e) => ({ at: e.at, title: e.text, tag: e.code }))} />
      </div>
      <p className="text-xs text-faint">Flow: ship arrival, discharge into silos (WMS receiving), ERP raw material stock, production of finished pallets, then distribution through TMS. Tracks are illustrative, not AIS data.</p>
    </aside>
  )
}

function CustomsBox({ v }: { v: Voyage }) {
  const m = useModel()
  const man = m.manifests.find((x) => x.vesselId === v.vesselId && x.voyage === v.voyage)
  const d = man?.lines[0].declarationId ? m.declarations.find((x) => x.id === man.lines[0].declarationId) : undefined
  if (!man) return <p className="text-xs text-faint">The cargo manifest is lodged in ALCES when the vessel enters the Mediterranean leg.</p>
  return (
    <div className="space-y-2 rounded-xl border border-white/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-faint uppercase">Customs (ALCES simulation)</span>
        {d && <Pill label={DECL_STATUS[d.status].label} color={DECL_STATUS[d.status].color} />}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <Field label="Manifest">{man.id}</Field>
        <Field label="Bill of lading">{man.lines[0].bl}</Field>
        <Field label="Declaration">{d?.id ?? 'Not lodged yet'}</Field>
        <Field label="Release note">{d?.bae ?? '—'}</Field>
      </dl>
      <Button size="sm" variant="secondary" onClick={() => (d ? openDeclaration(d.id) : openDeclaration(undefined, man.id))}>
        Open in ALCES
      </Button>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="truncate text-fg">{children}</dd>
    </div>
  )
}
