import { CheckCircle, Circle, CircleDashed, Play, TreeStructure } from '@phosphor-icons/react'
import { CUSTOMER_BY_ID, VESSEL_BY_ID } from '../ops/catalog'
import { scenarioRecords, startEndToEnd } from '../ops/customs'
import { useModel } from '../ops/model'
import { openBi, openDeclaration, openOrder, openShipment, openSite, openTrace, openVessel, trackTruck } from '../ops/nav'
import { engine, formatClock } from '../sim/engine'
import { useApp } from '../store'
import { cx } from './ui'

interface Stage {
  system: string
  label: string
  done: boolean
  at?: number
  open?: () => void
}

/**
 * Guided end-to-end scenario: vessel arrival, ALCES clearance, NUMILOG transport, WMS receipt,
 * then a customer order distributed by NUMILOG. Every stage is read from the linked records.
 */
export function ScenarioPanel({ light }: { light?: boolean }) {
  const m = useModel()
  const r = m.scenario ? scenarioRecords() : null
  const start = () => {
    const sc = startEndToEnd()
    if (!sc) {
      useApp.getState().toast('MV Tafna Express is alongside at the moment. Start the scenario once it has sailed.', 'warning')
      return
    }
    if (!m.settings.autopilot) useApp.getState().toast('Autopilot is off: advance each step from ALCES and the TMS, or turn autopilot on.', 'warning')
    engine.setKeepAlive(true)
    useApp.getState().toast(`Scenario ${sc.id} started. Speed up the clock to follow it end to end.`)
  }
  const stages: Stage[] = []
  if (r) {
    const { voyage, manifest, declaration: d, imports, shipments, sales, salesShipment } = r
    const putaway = imports.length > 0 && d?.status === 'closed'
    const salesTruck = salesShipment?.truckId
    stages.push(
      { system: 'MAR', label: 'Vessel arrives at an Algerian port', done: Boolean(voyage?.arrivedAt), at: voyage?.arrivedAt, open: () => openVessel(r.sc.vesselId) },
      { system: 'MAR', label: 'Maritime simulation registers the arrival', done: Boolean(manifest?.arrivedAt), at: manifest?.arrivedAt, open: () => openDeclaration(undefined, manifest?.id) },
      { system: 'CUS', label: 'ALCES registers cargo and declaration', done: Boolean(d?.lodgedAt), at: d?.lodgedAt, open: d ? () => openDeclaration(d.id) : undefined },
      { system: 'CUS', label: 'Customs clearance in progress', done: Boolean(d && !['lodged', 'draft'].includes(d.status)), open: d ? () => openDeclaration(d.id) : undefined },
      { system: 'CUS', label: 'Release authorisation (bon à enlever)', done: Boolean(d?.bae), at: d?.releasedAt, open: d ? () => openDeclaration(d.id) : undefined },
      { system: 'TMS', label: 'TMS creates the transport mission', done: shipments.length > 0, at: shipments[0]?.createdAt, open: shipments[0] ? () => openShipment(shipments[0].id) : undefined },
      { system: 'TMS', label: 'NUMILOG assigned as logistics operator', done: shipments.some((s) => s.operator === 'NUMILOG'), open: shipments[0] ? () => openShipment(shipments[0].id) : undefined },
      { system: 'TMS', label: 'An available truck is assigned', done: shipments.some((s) => s.truckId), open: shipments[0] ? () => openShipment(shipments[0].id) : undefined },
      { system: 'TMS', label: '3D truck carries the cargo', done: shipments.some((s) => s.status === 'in-transit' || s.status === 'delivered'), at: shipments[0]?.departedAt, open: shipments.find((s) => s.status === 'in-transit')?.truckId ? () => trackTruck(shipments.find((s) => s.status === 'in-transit')!.truckId!) : undefined },
      { system: 'WMS', label: 'WMS registers warehouse reception', done: imports.length > 0 && imports.every((o) => o.status === 'delivered'), at: imports[0]?.deliveredAt, open: () => openSite(d?.destSite ?? 'cevital-complex', 'inbound') },
      { system: 'WMS', label: 'Inventory updated (putaway, manifest cleared)', done: putaway, at: d?.closedAt, open: () => openSite(d?.destSite ?? 'cevital-complex', 'stock') },
      { system: 'ERP', label: 'ERP registers a customer order', done: Boolean(sales), at: sales?.createdAt, open: sales ? () => openOrder(sales.id) : undefined },
      { system: 'WMS', label: 'WMS prepares the goods', done: Boolean(sales && ['ready', 'assigned', 'loading', 'in-transit', 'delivered'].includes(sales.status)), at: sales?.readyAt, open: sales?.siteId ? () => openSite(sales.siteId!, 'outbound') : undefined },
      { system: 'TMS', label: 'NUMILOG executes the distribution mission', done: Boolean(salesShipment && ['in-transit', 'delivered'].includes(salesShipment.status)), at: salesShipment?.departedAt, open: salesShipment ? () => (salesTruck && salesShipment.status === 'in-transit' ? trackTruck(salesTruck) : openShipment(salesShipment.id)) : undefined },
      { system: 'ERP', label: 'Delivery confirmed', done: sales?.status === 'delivered', at: sales?.deliveredAt, open: sales ? () => openOrder(sales.id) : undefined },
      { system: 'BI', label: 'Analytics updated', done: Boolean(r.sc.finishedAt), open: () => openBi('executive') },
    )
  }
  const current = stages.findIndex((s) => !s.done)
  const box = light ? 'rounded-lg bg-white p-4 text-[#2B2B2B] shadow-[0_1px_3px_rgba(0,0,0,0.08)]' : 'rounded-2xl border border-white/5 bg-white/[0.02] p-3 text-fg'
  const muted = light ? 'text-[#6B7785]' : 'text-muted'
  return (
    <section className={box} aria-label="End-to-end scenario">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={cx('text-xs', muted)}>End-to-end scenario · import to customer delivery</div>
          <div className="text-sm font-semibold">{r ? `${r.sc.id} · ${VESSEL_BY_ID[r.sc.vesselId].name} ${r.sc.voyage}` : 'Vessel, customs, NUMILOG, warehouse, customer'}</div>
          {r && <div className={cx('text-xs', muted)}>Customer {CUSTOMER_BY_ID[r.sc.customerId].name} · started {formatClock(r.sc.startedAt).replace('Day ', 'D')}{r.sc.finishedAt ? ` · completed ${formatClock(r.sc.finishedAt).replace('Day ', 'D')}` : ''}</div>}
        </div>
        <div className="flex shrink-0 gap-1">
          {r?.declaration && (
            <button type="button" onClick={() => openTrace(r.declaration!.id)} className={cx('inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold', light ? 'border border-[#B9C4D0] text-[#224870] hover:bg-[#EEF3F8]' : 'border border-white/10 hover:bg-white/10')}>
              <TreeStructure size={14} /> Trace
            </button>
          )}
          {(!r || r.sc.finishedAt) && (
            <button type="button" onClick={start} className={cx('inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold', light ? 'bg-[#224870] text-white hover:bg-[#1A3A5C]' : 'bg-accent text-black hover:bg-[#5BC77A]')}>
              <Play size={12} weight="fill" /> {r ? 'Run again' : 'Start scenario'}
            </button>
          )}
        </div>
      </div>
      {!r && <p className={cx('text-xs', muted)}>Brings MV Tafna Express close to Algiers with two containers of imported packaging. ALCES clears them, NUMILOG trucks them to the Béjaïa complex, the WMS receives them, then a customer order is prepared and delivered by NUMILOG. Each stage opens the system that handles it.</p>}
      {r && (
        <ol className={cx('grid gap-1', light && 'md:grid-cols-2')}>
          {stages.map((s, i) => (
            <li key={s.label}>
              <button type="button" disabled={!s.open} onClick={s.open} className={cx('flex w-full items-start gap-2 rounded-md px-2 py-1 text-start text-xs', s.open && (light ? 'hover:bg-[#EEF3F8]' : 'hover:bg-white/5'), i === current && (light ? 'bg-[#EEF3F8]' : 'bg-accent/10'))}>
                {s.done ? <CheckCircle size={14} weight="fill" className="mt-0.5 shrink-0 text-[#2EA043]" /> : i === current ? <CircleDashed size={14} className="mt-0.5 shrink-0 animate-spin [animation-duration:3s]" /> : <Circle size={14} className={cx('mt-0.5 shrink-0', muted)} />}
                <span className="min-w-0">
                  <span className={cx('me-1 font-mono text-[10px]', muted)}>{i + 1} · {s.system}</span>
                  <span className={s.done || i === current ? '' : muted}>{s.label}</span>
                  {s.at && <span className={cx('ms-1 font-mono text-[10px]', muted)}>{formatClock(s.at).replace('Day ', 'D')}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
