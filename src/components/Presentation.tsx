import { ArrowCounterClockwise, ArrowLeft, ArrowRight, ArrowsIn, ArrowsOut, CheckCircle, CircleDashed, FastForward, Pause, Play, SignOut } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { CUSTOMER_BY_ID, DZD, PRODUCT_BY_SKU, VESSEL_BY_ID, cargoName } from '../ops/catalog'
import { useModel, useOps } from '../ops/model'
import { placeName } from '../ops/places'
import { P, SCENES, goTo, next, previous, restart, setAuto, startPresentation, stopPresentation, togglePause, usePresentation } from '../ops/presentation'
import { formatClock, useSim } from '../sim/engine'
import { useApp } from '../store'
import { AlcesWorkspace } from '../modules/customs/AlcesWorkspace'
import { ErpWorkspace } from '../modules/ErpWorkspace'
import { PowerBiWorkspace } from '../modules/bi/PowerBiWorkspace'
import { TmsWorkspace } from '../modules/TmsWorkspace'
import { WmsWorkspace } from '../modules/wms/WmsWorkspace'
import { toggleFullscreen, useFullscreen } from './TopBar'
import { BrandMark, Button, LangToggle, VerificationBadge, cx } from './ui'

/** Shared so the keyboard handler in App can drive the presentation. */
export const presentationControls = { next: () => next(), previous: () => previous(), togglePause: () => togglePause() }

/**
 * Guided presentation. Runs the eleven scenes on an isolated session of the operational model:
 * the real data is parked untouched and restored on exit.
 */
export function Presentation() {
  const ready = useOps((s) => s.ready)
  const set = useApp((s) => s.set)
  const full = useFullscreen()
  const p = usePresentation()
  const clock = useSim((s) => s.clock)
  useEffect(() => {
    if (!ready) return
    set({ panelOpen: false })
    startPresentation()
    return () => stopPresentation()
  }, [ready, set])
  const scene = SCENES[p.scene]
  const running = p.status === 'running'
  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      {p.active && scene.view !== 'map' && (
        <div className={cx('absolute inset-x-3 top-20 bottom-[14.5rem] md:inset-x-4', scene.view === 'tms' ? '' : 'pointer-events-auto')}>
          {scene.view === 'customs' && <AlcesWorkspace />}
          {scene.view === 'erp' && <ErpWorkspace />}
          {scene.view === 'wms' && <WmsWorkspace />}
          {scene.view === 'tms' && <TmsWorkspace />}
          {scene.view === 'analytics' && <PowerBiWorkspace />}
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-col gap-2 md:inset-x-4 md:top-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-center gap-2.5 rounded-2xl bg-black/55 px-3 py-2 backdrop-blur-md md:gap-3 md:px-4">
          <BrandMark size={36} className="md:size-10" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold text-fg md:text-base">Cevital Distribution Simulator</div>
            <div className="truncate text-xs text-muted md:text-sm">Guided presentation · isolated session · educational simulation</div>
          </div>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 md:shrink-0 md:gap-2">
          <LangToggle className="h-9 md:h-10" />
          <Button size="sm" variant="secondary" className="md:h-10 md:px-4 md:text-sm" onClick={toggleFullscreen}>
            {full ? <ArrowsIn size={16} /> : <ArrowsOut size={16} />} {full ? 'Exit fullscreen' : 'Fullscreen'}
          </Button>
          <Button size="sm" variant="secondary" className="md:h-10 md:px-4 md:text-sm" onClick={() => set({ presentation: false })}>
            <SignOut size={16} /> Exit presentation
          </Button>
        </div>
      </div>

      {p.active && <SceneOverlay id={scene.id} />}

      <section className="glass pointer-events-auto scroll-thin absolute bottom-2 left-1/2 max-h-[48vh] w-[min(68rem,calc(100%-1rem))] -translate-x-1/2 overflow-y-auto rounded-2xl p-3 md:bottom-4 md:max-h-none md:w-[min(68rem,calc(100%-1.5rem))] md:overflow-visible md:p-4" aria-live="polite" aria-label="Presentation">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0">
            <div className="flex items-center gap-3 text-sm text-muted">
              <span>{scene.eyebrow}</span>
              <span className="font-mono text-faint tabular">{formatClock(clock)}</span>
              <VerificationBadge status="simulation" className="ms-auto" />
            </div>
            <h2 className="mt-1 text-2xl font-semibold text-fg">{scene.title}</h2>
            <p className="mt-1 text-sm text-muted">{scene.caption}</p>
            <div className="mt-3 flex items-center gap-1" role="tablist" aria-label="Scenes">
              {SCENES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={i === p.scene}
                  title={s.eyebrow}
                  disabled={i > p.scene}
                  onClick={() => goTo(i)}
                  className={cx('h-1.5 flex-1 rounded-full transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] disabled:cursor-default', i < p.scene || (i === p.scene && !running) ? 'bg-accent' : i === p.scene ? 'bg-accent/50' : 'bg-white/10')}
                />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={previous} disabled={p.scene === 0 && running}>
                <ArrowLeft size={14} className="rtl:rotate-180" /> Previous
              </Button>
              <Button size="sm" variant="secondary" onClick={togglePause}>
                {p.paused ? <Play size={14} /> : <Pause size={14} />} {p.paused ? 'Resume' : 'Pause'}
              </Button>
              <Button size="sm" variant="primary" onClick={next} disabled={!running && p.scene === SCENES.length - 1} className="min-w-[10rem]">
                {running ? <FastForward size={14} /> : <ArrowRight size={14} className="rtl:rotate-180" />} {running ? 'Fast-forward scene' : 'Next scene'}
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-2 py-1 text-sm text-muted">
                <input type="checkbox" className="accent-[#46b565]" checked={p.auto} onChange={(e) => setAuto(e.target.checked)} />
                Automatic
              </label>
              <Button size="sm" variant="ghost" onClick={restart}>
                <ArrowCounterClockwise size={14} /> Restart
              </Button>
              <span className="ms-auto hidden text-xs text-faint lg:inline">N or → next · ← previous · Space pause</span>
            </div>
          </div>
          <ol className="space-y-1 border-white/5 md:border-s md:ps-4" aria-label="Operations">
            {p.ops.map((o, i) => (
              <li key={`${i}-${o.text}`} className={cx('flex items-start gap-2 text-sm rise-in', o.done ? 'text-muted' : 'text-fg')}>
                {o.done ? <CheckCircle size={15} weight="fill" className="mt-0.5 shrink-0 text-accent" /> : <CircleDashed size={15} className="mt-0.5 shrink-0 animate-spin text-accent [animation-duration:3s]" />}
                <span className={cx(!o.done && 'font-medium')}>{o.text}</span>
              </li>
            ))}
            {!p.ops.length && <li className="text-sm text-faint">Preparing the scene…</li>}
          </ol>
        </div>
      </section>
    </div>
  )
}

function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <aside className={cx('glass pointer-events-auto absolute end-4 top-20 w-[22rem] space-y-3 rounded-2xl p-4 rise-in', className)} aria-label={title}>
      <h3 className="text-xs font-medium tracking-wide text-faint uppercase">{title}</h3>
      {children}
    </aside>
  )
}

function Row({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-sm text-muted">{k}</span>
      <span className={cx('text-end font-mono tabular', strong ? 'text-lg text-fg' : 'text-sm text-fg')}>{v}</span>
    </div>
  )
}

function SceneOverlay({ id }: { id: string }) {
  const m = useModel()
  const p = usePresentation()
  const f = p.figures
  const vessel = VESSEL_BY_ID[P.vesselId]
  const truck = id === 'inbound' ? p.refs.inboundTruckId : p.refs.salesTruckId
  const live = useSim((s) => s.opsVehicles.find((v) => v.id === truck))
  const customer = CUSTOMER_BY_ID[P.customerId]
  // The network scene is narrated by the operations list in the caption panel; no separate card.
  if (id === 'maritime') {
    const v = m.voyages.find((x) => x.vesselId === P.vesselId)
    return (
      <Card title="Vessel">
        <div className="text-lg font-semibold text-fg">{vessel.name}</div>
        <Row k="Voyage" v={v?.voyage ?? '—'} />
        <Row k="Cargo" v={cargoName(vessel)} />
        <Row k="Quantity" v="24 pallets of PET preforms" />
        <Row k="Origin" v={vessel.originPort} />
        <Row k="Destination" v={placeName(P.port)} />
        <Row k="Status" v={v?.status ?? 'not active'} strong />
        {v?.status === 'at-sea' && <Row k="Remaining" v={`${Math.round((v.distance - v.progress) / 1000)} km`} />}
      </Card>
    )
  }
  if (id === 'production') {
    const raw = f.rawBefore !== undefined && f.rawAfter !== undefined
    return (
      <Card title="Transformation">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center text-sm">
          <div className="rounded-xl border border-white/10 p-2">
            <div className="text-muted">Crude vegetable oil</div>
            <div className="font-mono text-fg">{raw ? `−${(f.rawBefore! - f.rawAfter!).toFixed(1)} t` : '…'}</div>
            <div className="mt-1 text-muted">Imported preforms</div>
            <div className="font-mono text-fg">{f.petBefore !== undefined && f.petAfter !== undefined ? `−${f.petBefore - f.petAfter} pallet` : '…'}</div>
          </div>
          <ArrowRight size={22} className="text-accent rtl:rotate-180" />
          <div className="rounded-xl border border-accent/30 bg-accent/5 p-2">
            <div className="text-muted">{PRODUCT_BY_SKU[P.sku].name}</div>
            <div className="font-mono text-2xl text-fg">+{P.pallets}</div>
            <div className="text-muted">pallets</div>
          </div>
        </div>
        <Row k="Available before" v={f.finishedBefore ?? '…'} />
        <Row k="Available after" v={f.finishedAfter ?? 'putaway in progress'} strong />
      </Card>
    )
  }
  if (id === 'wms' || id === 'tms') {
    return (
      <>
      {id === 'wms' && p.loadStep >= 0 && <DockLoading step={p.loadStep} />}
      <Card title={`Inventory, ${P.sku} at BJA`} className={id === 'tms' ? 'top-auto bottom-[15.5rem]' : ''}>
        <Row k="Before reservation" v={f.stockBefore ?? '…'} />
        <Row k="After reservation" v={f.stockReserved ?? '…'} />
        <Row k="Picked to dispatch" v={f.staged ?? '…'} />
        <Row k="Free stock after picking" v={f.stockAfterPick ?? '…'} strong />
        <p className="text-xs text-faint">Reserved pallets leave available stock once; picking moves them to the dispatch dock without a second deduction.</p>
      </Card>
      </>
    )
  }
  if (id === 'gps' || id === 'inbound') {
    if (!live) return null
    const remaining = live.totalDistance * (1 - live.progress)
    return (
      <Card title="GPS tracking (simulated)">
        <div className="text-lg font-semibold text-fg">{truck}</div>
        <Row k="Position" v={`${live.position[1].toFixed(4)}, ${live.position[0].toFixed(4)}`} />
        <Row k="Speed" v={`${live.speedKmh} km/h`} />
        <Row k="Remaining distance" v={`${Math.round(remaining / 1000)} km`} strong />
        <div className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full origin-left rtl:origin-right rounded-full bg-accent transition-transform duration-500" style={{ transform: `scaleX(${live.progress})` }} />
        </div>
        <Row k="Delivery progress" v={`${Math.round(live.progress * 100)}%`} />
        <Row k="Estimated arrival" v={formatClock(live.etaClock).replace('Day ', 'D')} />
        <Row k="Destination" v={id === 'gps' ? `${customer.name}, ${customer.city}` : 'Béjaïa complex'} />
      </Card>
    )
  }
  if (id === 'channel') {
    const steps = ['CEVITAL', 'NUMILOG', 'Distributor', 'Retailer', 'Final consumer']
    const order = m.orders.find((o) => o.id === p.refs.salesOrderId)
    const ship = m.shipments.find((s) => s.id === p.refs.salesShipmentId)
    return (
      <aside className="glass pointer-events-auto absolute inset-x-4 top-24 mx-auto max-w-4xl rounded-2xl p-5 rise-in" aria-label="Distribution channel">
        <ol className="grid grid-cols-5 gap-2">
          {steps.map((s, i) => (
            <li key={s} className={cx('relative rounded-xl border p-3 text-center transition duration-500', i <= p.channelStep ? 'border-accent/50 bg-accent/10 text-fg' : 'border-white/10 text-faint')}>
              <div className="text-sm font-semibold" translate={i < 2 ? 'no' : undefined}>{s}</div>
              <div className="mt-1 text-xs">{i === 0 ? 'Béjaïa complex' : i === 1 ? 'Storage and transport' : i === 2 ? customer.name : 'Illustrated only'}</div>
            </li>
          ))}
        </ol>
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <span className="rounded-lg border border-white/5 p-2 text-muted">ERP {order?.id}: <b className="text-fg">{order?.status}</b></span>
          <span className="rounded-lg border border-white/5 p-2 text-muted">WMS dispatch dock: <b className="text-fg">{m.staged.filter((x) => x.ref === order?.id).length ? 'staged' : 'cleared'}</b></span>
          <span className="rounded-lg border border-white/5 p-2 text-muted">TMS {ship?.id}: <b className="text-fg">{ship?.status}</b></span>
        </div>
      </aside>
    )
  }
  if (id === 'bi') return <Results />
  return null
}

const EASE = 'cubic-bezier(0.22,1,0.36,1)'

/**
 * Dispatch dock at the end of the WMS scene: a NUMILOG truck reverses onto bay 3 and the staged
 * pallets move one by one from the dock into the trailer, deepest slot first.
 */
function DockLoading({ step }: { step: number }) {
  const n = P.pallets
  const loaded = Math.min(step, n)
  const sealed = step > n
  const docked = step >= 0
  const dock = (i: number) => ({ x: 52 + (i % 4) * 38, y: 118 - 25 * (Math.floor(i / 4) + 1) })
  // Fill from the front wall of the trailer back to the doors, two pallets high.
  const slot = (i: number) => ({ x: 600 - (Math.floor(i / 2) + 1) * 38, y: 126 - 25 * ((i % 2) + 1) })
  return (
    <aside className="glass pointer-events-auto absolute inset-x-4 top-[19rem] mx-auto max-w-3xl rounded-2xl p-4 rise-in" aria-label="Dispatch dock loading">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-medium tracking-wide text-faint uppercase">Dispatch dock · bay 3 · Béjaïa complex</h3>
        <span dir="ltr" className="font-mono text-sm text-fg tabular">
          {sealed ? 'Loaded and sealed' : loaded ? `${loaded} / ${n} pallets loaded` : 'Truck docking'}
        </span>
      </div>
      <svg viewBox="0 0 720 150" className="w-full" role="img" aria-label={`${loaded} of ${n} pallets loaded into the NUMILOG truck`}>
        <line x1="0" y1="142" x2="720" y2="142" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
        {/* Warehouse wall and raised dock */}
        <rect x="0" y="20" width="26" height="122" fill="rgba(255,255,255,0.06)" />
        <rect x="26" y="118" width="300" height="24" rx="2" fill="rgba(255,255,255,0.1)" />
        <rect x="296" y="112" width="30" height="8" fill="#e3b341" opacity="0.8" />
        <text x="40" y="136" fontSize="10" fill="rgba(255,255,255,0.55)">STAGING · ORDER PALLETS</text>
        {/* Truck: drives in from the right and reverses onto the dock leveller */}
        <g style={{ transform: `translateX(${docked ? 0 : 420}px)`, transition: `transform 2s ${EASE}` }}>
          <rect x="330" y="50" width="282" height="78" rx="3" fill="rgba(41,61,148,0.18)" stroke="#293D94" strokeWidth="2.5" />
          <rect x="330" y="112" width="282" height="5" fill="#00A9D3" opacity="0.85" />
          <text x="470" y="44" textAnchor="middle" fontSize="13" fontWeight="700" fill="#00A9D3" letterSpacing="2">NUMILOG</text>
          <path d="M614 72 h40 l20 24 v32 h-60 z" fill="#293D94" />
          <path d="M622 78 h28 l14 17 h-42 z" fill="rgba(255,255,255,0.35)" />
          {[372, 404, 560, 646].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="132" r="11" fill="#111" />
              <circle cx={cx} cy="132" r="4.5" fill="#666" />
            </g>
          ))}
          {/* Rear doors close once the last pallet is in */}
          <rect x="330" y="50" width="8" height="78" fill="#293D94" style={{ opacity: sealed ? 1 : 0, transition: 'opacity 0.6s' }} />
          <rect x="330" y="50" width="282" height="78" rx="3" fill="rgba(41,61,148,0.55)" style={{ opacity: sealed ? 1 : 0, transition: 'opacity 0.8s' }} />
          {sealed && (
            <text x="470" y="96" textAnchor="middle" fontSize="12" fill="#fff" className="rise-in">
              {`${n} pallets · ${P.sku} · sealed`}
            </text>
          )}
        </g>
        {/* Pallets */}
        {Array.from({ length: n }, (_, i) => {
          const pos = i < loaded ? slot(i) : dock(i)
          return (
            <g key={i} style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, transition: `transform 0.7s ${EASE}, opacity 0.6s`, opacity: sealed ? 0 : 1 }}>
              <rect width="34" height="20" rx="2" fill="#f2f4f3" opacity="0.88" />
              <rect y="9" width="34" height="2" fill="#46b565" />
              <rect y="20" width="34" height="4" fill="#9a7444" />
            </g>
          )
        })}
      </svg>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full origin-left rounded-full bg-accent transition-transform duration-700 rtl:origin-right" style={{ transform: `scaleX(${loaded / n})` }} />
      </div>
    </aside>
  )
}

function useCount(target: number, ms = 1400) {
  const [v, setV] = useState(0)
  useEffect(() => {
    const start = performance.now()
    let raf = 0
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / ms)
      setV(target * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const done = setTimeout(() => setV(target), ms + 100)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(done)
    }
  }, [target, ms])
  return v
}

/** Final indicators, computed from the events of this session only. */
function Results() {
  const m = useModel()
  const sales = m.orders.filter((o) => o.kind === 'sales')
  const deliveredSales = sales.filter((o) => o.status === 'delivered')
  const ships = m.shipments.filter((s) => s.status === 'delivered')
  const cost = ships.reduce((a, s) => a + s.cost, 0)
  const pallets = deliveredSales.reduce((a, o) => a + o.totalPallets, 0)
  const moves = m.tasks.filter((t) => t.status === 'done').length
  const d = m.declarations.find((x) => x.releasedAt && x.lodgedAt)
  const customsH = d ? (d.releasedAt! - d.lodgedAt!) / 3600 : 0
  const sale = m.shipments.find((s) => s.status === 'delivered' && sales.some((o) => o.shipmentId === s.id))
  const deliveryH = sale?.deliveredAt && sale.departedAt ? (sale.deliveredAt - sale.departedAt) / 3600 : 0
  const numilog = ships.filter((s) => s.carrier === 'NUMILOG').length
  const items: [string, number, (n: number) => string][] = [
    ['Customer orders', sales.length, (n) => String(Math.round(n))],
    ['Customer deliveries', deliveredSales.length, (n) => String(Math.round(n))],
    ['Delivered quantity', pallets, (n) => `${Math.round(n)} pallets`],
    ['Transportation costs', cost, (n) => DZD(n)],
    ['Inventory movements', moves, (n) => String(Math.round(n))],
    ['Customs clearance', customsH, (n) => `${n.toFixed(1)} h`],
    ['Delivery duration', deliveryH, (n) => `${n.toFixed(1)} h`],
    ['NUMILOG missions on own trucks', numilog, (n) => `${Math.round(n)} of ${ships.length}`],
  ]
  return (
    <aside className="glass pointer-events-auto absolute end-6 top-24 z-10 w-[20rem] space-y-2 rounded-2xl p-4 rise-in" aria-label="Presentation results">
      <h3 className="text-xs font-medium tracking-wide text-faint uppercase">This session only</h3>
      {items.map(([k, v, f], i) => (
        <Counter key={k} label={k} value={v} format={f} delay={i * 180} />
      ))}
    </aside>
  )
}

function Counter({ label, value, format, delay }: { label: string; value: number; format: (n: number) => string; delay: number }) {
  const [go, setGo] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setGo(true), delay)
    return () => clearTimeout(t)
  }, [delay])
  const v = useCount(go ? value : 0)
  return (
    <div className={cx('flex items-baseline justify-between gap-3 transition-opacity duration-500', go ? 'opacity-100' : 'opacity-0')}>
      <span className="text-sm text-muted">{label}</span>
      <span className="font-mono text-lg text-fg tabular">{format(v)}</span>
    </div>
  )
}
