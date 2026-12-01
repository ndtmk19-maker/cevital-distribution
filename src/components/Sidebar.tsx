import {
  Anchor,
  ArrowRight,
  Buildings,
  ClockCounterClockwise,
  Factory,
  FunnelSimple,
  MagnifyingGlass,
  MapTrifold,
  Path,
  Storefront,
  SquaresFour,
  Warehouse,
  Cube,
  BookOpenText,
  Trash,
  X,
  Play,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CATEGORY_META, LOCATIONS } from '../data/locations'
import { SOURCES } from '../data/sources'
import { STATISTICS } from '../data/stats'
import type { Category, LocationRecord } from '../data/types'
import { WILAYAS, WILAYA_BY_CODE } from '../data/wilayas'
import { globe } from '../globe/controller'
import { markerIcon } from '../globe/icons'
import { engine, useSim } from '../sim/engine'
import { scenarioMetrics, type ScenarioMetrics } from '../sim/metrics'
import { SCENARIOS } from '../sim/scenarios'
import { useApp, type SidebarSection } from '../store'
import { Button, IconButton, SectionLabel, SourceLink, VerificationBadge, VERIFICATION_META, cx } from './ui'

const NAV: { id: SidebarSection; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <SquaresFour size={18} /> },
  { id: 'port', label: 'Ports', icon: <Anchor size={18} /> },
  { id: 'factory', label: 'Factories', icon: <Factory size={18} /> },
  { id: 'platform', label: 'Logistics platforms', icon: <Cube size={18} /> },
  { id: 'warehouse', label: 'Warehouses', icon: <Warehouse size={18} /> },
  { id: 'store', label: 'Stores and retail', icon: <Storefront size={18} /> },
  { id: 'office', label: 'Offices and agencies', icon: <Buildings size={18} /> },
  { id: 'wilayas', label: 'Algerian wilayas', icon: <MapTrifold size={18} /> },
  { id: 'routes', label: 'Distribution routes', icon: <Path size={18} /> },
  { id: 'history', label: 'Simulation history', icon: <ClockCounterClockwise size={18} /> },
  { id: 'sources', label: 'Sources', icon: <BookOpenText size={18} /> },
]

const CATEGORIES: Category[] = ['port', 'factory', 'platform', 'warehouse', 'store', 'office']

export function Sidebar() {
  const section = useApp((s) => s.section)
  const set = useApp((s) => s.set)
  const current = NAV.find((n) => n.id === section)!

  return (
    <aside className="glass pointer-events-auto flex min-h-0 w-full flex-1 overflow-hidden rounded-2xl md:h-full md:w-[22rem] md:flex-none" aria-label="Geographical navigation">
      <nav className="flex w-12 shrink-0 flex-col items-center gap-1 border-e border-white/5 py-2" aria-label="Sections">
        {NAV.map((n) => (
          <IconButton key={n.id} label={n.label} active={section === n.id} onClick={() => set({ section: n.id })} aria-current={section === n.id ? 'page' : undefined}>
            {n.icon}
          </IconButton>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between px-4">
          <h2 className="text-sm font-semibold text-fg">{current.label}</h2>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {section === 'overview' && <Overview />}
          {CATEGORIES.includes(section as Category) && <CategoryList category={section as Category} />}
          {section === 'wilayas' && <WilayaList />}
          {section === 'routes' && <RoutesSection />}
          {section === 'history' && <HistorySection />}
          {section === 'sources' && <SourcesSection />}
        </div>
      </div>
    </aside>
  )
}

function Filters({ showCategories = false }: { showCategories?: boolean }) {
  const search = useApp((s) => s.search)
  const wilayaFilter = useApp((s) => s.wilayaFilter)
  const hidden = useApp((s) => s.hiddenCategories)
  const set = useApp((s) => s.set)
  const toggle = useApp((s) => s.toggleCategory)
  return (
    <div className="space-y-2">
      <div className="relative">
        <MagnifyingGlass size={16} className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-faint" />
        <input
          id="global-search"
          value={search}
          onChange={(e) => set({ search: e.target.value })}
          placeholder="Search sites, operators   /"
          aria-label="Search locations"
          className="h-9 w-full rounded-lg border border-white/10 bg-surface-2 pe-8 ps-9 text-sm text-fg placeholder:text-faint hover:border-white/20"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => set({ search: '' })} className="absolute top-1/2 end-2 -translate-y-1/2 rounded p-1 text-faint hover:text-fg">
            <X size={14} />
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <FunnelSimple size={16} className="shrink-0 text-faint" />
        <select
          aria-label="Filter by wilaya"
          value={wilayaFilter ?? ''}
          onChange={(e) => set({ wilayaFilter: e.target.value ? Number(e.target.value) : null })}
          className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg"
        >
          <option value="">All wilayas</option>
          {WILAYAS.map((w) => (
            <option key={w.code} value={w.code}>
              {String(w.code).padStart(2, '0')} · {w.name}
            </option>
          ))}
        </select>
      </div>
      {showCategories && (
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => {
            const on = !hidden.includes(c)
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(c)}
                className={cx(
                  'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]',
                  on ? 'border-white/15 bg-white/5 text-fg' : 'border-white/5 text-faint line-through',
                )}
              >
                <CategoryGlyph category={c} size={14} />
                {CATEGORY_META[c].label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function CategoryGlyph({ category, size = 18 }: { category: Category; size?: number }) {
  const src = useMemo(() => markerIcon(category, CATEGORY_META[category].color).toDataURL(), [category])
  return <img src={src} width={size} height={size} alt="" className="shrink-0" />
}

function useFilteredLocations(category?: Category) {
  const search = useApp((s) => s.search).trim().toLowerCase()
  const wilaya = useApp((s) => s.wilayaFilter)
  return LOCATIONS.filter(
    (l) =>
      (!category || l.category === category) &&
      (wilaya === null || l.wilayaCode === wilaya) &&
      (!search || `${l.name} ${l.kind} ${l.operator} ${WILAYA_BY_CODE[l.wilayaCode].name}`.toLowerCase().includes(search)),
  )
}

function openLocation(id: string) {
  useApp.getState().select({ type: 'location', id })
  globe.flyToLocation(id)
}

function LocationRow({ l }: { l: LocationRecord }) {
  const selected = useApp((s) => s.selection?.type === 'location' && s.selection.id === l.id)
  return (
    <button
      type="button"
      onClick={() => openLocation(l.id)}
      className={cx(
        'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99]',
        selected ? 'bg-accent/10' : 'hover:bg-white/5',
      )}
    >
      <CategoryGlyph category={l.category} size={22} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-fg">{l.name}</span>
        <span className="block truncate text-xs text-faint">
          {WILAYA_BY_CODE[l.wilayaCode].name} · {l.precision === 'site' ? 'site position' : l.precision === 'locality' ? 'locality level' : 'city level'}
        </span>
      </span>
      <span className={cx('size-2 shrink-0 rounded-full', VERIFICATION_META[l.verification].dot)} title={VERIFICATION_META[l.verification].label} />
    </button>
  )
}

function CategoryList({ category }: { category: Category }) {
  const items = useFilteredLocations(category)
  return (
    <div className="space-y-3">
      <Filters />
      {category === 'store' && <RetailChannels />}
      {category === 'warehouse' && (
        <p className="px-1 text-xs text-muted">
          NUMILOG publishes 17 regional logistics centres (CLR) with storage capacity. Cevital publishes no other warehouse addresses, so none are invented here.
        </p>
      )}
      <SectionLabel>{items.length} documented</SectionLabel>
      <div className="space-y-0.5">
        {items.map((l) => (
          <LocationRow key={l.id} l={l} />
        ))}
        {!items.length && <EmptyState title="No sites match" body="Clear the search or wilaya filter to see every documented site." />}
      </div>
    </div>
  )
}

function RetailChannels() {
  const rows: { label: string; value: string; status: 'official' | 'historical' | 'unavailable'; source?: string }[] = [
    { label: 'Company owned: UNO stores (Numidis)', value: '23 stores, 1 with a published city', status: 'historical', source: 'cevital-numidis' },
    { label: 'Commercial partner: EMS Champion home delivery for UNO, Algiers', value: 'April 2020', status: 'historical', source: 'cevital-uno-delivery' },
    { label: 'Independent distributors and wholesalers', value: 'Not publicly documented', status: 'unavailable' },
    { label: 'Other retail outlets selling Cevital brands', value: 'Not publicly documented', status: 'unavailable' },
  ]
  return (
    <div className="space-y-2 rounded-xl border border-white/5 bg-white/[0.02] p-3">
      <SectionLabel>Retail channels</SectionLabel>
      {rows.map((r) => (
        <div key={r.label} className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm text-fg">{r.label}</span>
            <VerificationBadge status={r.status} className="shrink-0" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">{r.value}</span>
            {r.source && <SourceLink id={r.source} compact />}
          </div>
        </div>
      ))}
    </div>
  )
}

function Overview() {
  const set = useApp((s) => s.set)
  const vehicles = useSim((s) => s.vehicles)
  const activeCategory = useMemo(() => {
    const leg = vehicles[0]?.currentLeg
    if (!leg || vehicles[0].status === 'completed') return null
    if (leg.mode === 'sea') return 'sea'
    return LOCATIONS.find((l) => l.id === leg.to)?.category ?? null
  }, [vehicles])
  const count = (c: Category) => LOCATIONS.filter((l) => l.category === c).length
  const tiers: { id: string; section: SidebarSection; title: string; detail: string; meta: string; color: string }[] = [
    { id: 'sea', section: 'port', title: 'Sea import', detail: 'Nolis charters more than 100 vessels a year', meta: `${count('port')} ports`, color: CATEGORY_META.port.color },
    { id: 'factory', section: 'factory', title: 'Production', detail: 'Béjaïa agro-industrial complex', meta: `${count('factory')} sites`, color: CATEGORY_META.factory.color },
    { id: 'platform', section: 'platform', title: 'National platforms', detail: 'NUMILOG storage and cross dock', meta: `${count('platform')} platforms`, color: CATEGORY_META.platform.color },
    { id: 'warehouse', section: 'warehouse', title: 'Regional centres', detail: 'NUMILOG CLR network', meta: `${count('warehouse')} centres`, color: CATEGORY_META.warehouse.color },
    { id: 'store', section: 'store', title: 'Retail', detail: 'UNO chain and other channels', meta: '23 stores', color: CATEGORY_META.store.color },
  ]
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <SectionLabel>Supply chain flow</SectionLabel>
        <ol className="relative space-y-1">
          {tiers.map((t, i) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => set({ section: t.section })}
                className={cx(
                  'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/5 active:scale-[0.99]',
                  activeCategory === t.id ? 'border-accent/50 bg-accent/10' : 'border-white/5',
                )}
              >
                <span className="font-mono text-xs text-faint">{String(i + 1).padStart(2, '0')}</span>
                <span className="h-8 w-1 rounded-full" style={{ background: t.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg">{t.title}</span>
                  <span className="block truncate text-xs text-muted">{t.detail}</span>
                </span>
                <span className="shrink-0 text-xs text-faint">{t.meta}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="px-1 text-xs text-faint">The highlighted tier follows the lead simulated truck.</p>
      </div>

      <div className="space-y-2">
        <SectionLabel>Layers and filters</SectionLabel>
        <Filters showCategories />
      </div>

      <div className="space-y-2">
        <SectionLabel>Key official figures</SectionLabel>
        <div className="grid grid-cols-2 gap-2">
          {['fleet-total', 'fleet-reefer', 'pallets', 'clr'].map((id) => {
            const s = STATISTICS.find((x) => x.id === id)!
            return (
              <button
                key={id}
                type="button"
                onClick={() => set({ modal: 'stats' })}
                className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/5"
              >
                <div className="font-mono text-xl text-fg tabular">{s.display}</div>
                <div className="text-xs text-muted">{s.label}</div>
                <VerificationBadge status={s.status} className="mt-2" />
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-simulation/20 bg-simulation/5 p-3">
        <div className="text-sm font-medium text-fg">About this simulator</div>
        <p className="text-xs text-muted">
          Sites and figures come from Cevital, NUMILOG and Numidis pages, each linked to its source. Trucks, cargo, speeds and routes are educational simulations. Nothing here is connected to NUMILOG’s GPS or fleet systems.
        </p>
      </div>
    </div>
  )
}

function WilayaList() {
  const [query, setQuery] = useState('')
  const selected = useApp((s) => (s.selection?.type === 'wilaya' ? s.selection.code : null))
  const q = query.trim().toLowerCase()
  const list = WILAYAS.filter((w) => !q || `${w.code} ${w.name} ${w.nameAr}`.toLowerCase().includes(q))
  const counts = useMemo(() => {
    const map = new Map<number, number>()
    for (const l of LOCATIONS) map.set(l.wilayaCode, (map.get(l.wilayaCode) ?? 0) + 1)
    return map
  }, [])
  return (
    <div className="space-y-3">
      <div className="relative">
        <MagnifyingGlass size={16} className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Code or name, e.g. 19 or Sétif"
          aria-label="Search wilayas"
          className="h-9 w-full rounded-lg border border-white/10 bg-surface-2 pe-3 ps-9 text-sm text-fg placeholder:text-faint"
        />
      </div>
      <SectionLabel>{list.length} of 58 wilayas</SectionLabel>
      <div className="space-y-0.5">
        {list.map((w) => {
          const n = counts.get(w.code) ?? 0
          return (
            <button
              key={w.code}
              type="button"
              onClick={() => {
                useApp.getState().select({ type: 'wilaya', code: w.code })
                globe.flyToWilaya(w.code)
              }}
              className={cx(
                'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99]',
                selected === w.code ? 'bg-accent/10' : 'hover:bg-white/5',
              )}
            >
              <span className="w-6 font-mono text-xs text-faint">{String(w.code).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg">{w.name}</span>
                <span className="block truncate text-xs text-faint" dir="rtl" lang="ar">
                  {w.nameAr}
                </span>
              </span>
              {n > 0 ? <span className="rounded-md bg-accent/10 px-2 py-0.5 text-xs text-accent">{n} sites</span> : <span className="text-xs text-faint">No sites</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function RoutesSection() {
  const vehicles = useSim((s) => s.vehicles)
  const scenarioId = useSim((s) => s.scenarioId)
  const [metrics, setMetrics] = useState<Record<string, ScenarioMetrics>>({})
  useEffect(() => {
    let alive = true
    Promise.all(SCENARIOS.map(async (s) => [s.id, await scenarioMetrics(s.id)] as const)).then((rows) => alive && setMetrics(Object.fromEntries(rows)))
    return () => {
      alive = false
    }
  }, [])
  const load = (id: string) => {
    useApp.getState().set({ dockTab: 'automatic', selectedScenario: id })
    engine.loadScenario(id).then(() => globe.flyNorth())
  }
  return (
    <div className="space-y-4">
      <p className="px-1 text-xs text-muted">
        Every route here is an educational simulation drawn on real roads (OSRM, OpenStreetMap). None is presented as an official Cevital delivery route.
      </p>
      <div className="space-y-2">
        <SectionLabel>Scenario comparison</SectionLabel>
        {SCENARIOS.map((s) => {
          const m = metrics[s.id]
          return (
            <div key={s.id} className={cx('space-y-2 rounded-xl border p-3', scenarioId === s.id ? 'border-accent/40 bg-accent/5' : 'border-white/5 bg-white/[0.02]')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-fg">{s.title}</div>
                  <div className="text-xs text-muted">{s.summary}</div>
                </div>
                <VerificationBadge status="simulation" className="shrink-0" />
              </div>
              {m ? (
                <div className="grid grid-cols-3 gap-2">
                  <MiniStat label="Distance" value={`${m.distanceKm.toLocaleString('en-US')} km`} />
                  <MiniStat label="Sim hours" value={`${m.driveHours} h`} />
                  <MiniStat label={m.vehicles > 1 ? 'Trucks' : 'Legs'} value={String(m.vehicles > 1 ? m.vehicles : m.legs)} />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="skeleton h-9 rounded-lg" />
                  ))}
                </div>
              )}
              <Button size="sm" variant="secondary" onClick={() => load(s.id)} className="w-full">
                <Play size={14} /> {scenarioId === s.id ? 'Reload scenario' : 'Load scenario'}
              </Button>
            </div>
          )
        })}
      </div>
      <div className="space-y-2">
        <SectionLabel>Routes on the map</SectionLabel>
        {!vehicles.length && <EmptyState title="No routes drawn yet" body="Load a scenario above or dispatch a truck from the manual tab of the simulation dock." />}
        {vehicles.map((v) =>
          v.legs.map((l, i) => (
            <button
              key={`${v.id}-${i}`}
              type="button"
              onClick={() => useApp.getState().select({ type: 'vehicle', id: v.id })}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start hover:bg-white/5"
            >
              <span className={cx('size-2 shrink-0 rounded-full', l.status === 'active' ? 'bg-accent' : l.status === 'completed' ? 'bg-accent-soft' : 'bg-white/40')} />
              <span className="min-w-0 flex-1 truncate text-sm text-fg">
                {l.fromName} <ArrowRight size={12} className="inline text-faint" /> {l.toName}
              </span>
              <span className="shrink-0 font-mono text-xs text-faint">{Math.round(l.distance / 1000)} km</span>
            </button>
          )),
        )}
        {vehicles.length > 0 && (
          <div className="flex flex-wrap gap-3 px-1 text-xs text-faint">
            <span className="inline-flex items-center gap-1"><span className="h-1 w-4 rounded bg-accent" /> Active</span>
            <span className="inline-flex items-center gap-1"><span className="h-1 w-4 rounded bg-accent-soft" /> Completed</span>
            <span className="inline-flex items-center gap-1"><span className="h-1 w-4 rounded border-t border-dashed border-white/60" /> Pending</span>
          </div>
        )}
      </div>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/[0.03] px-2 py-1">
      <div className="text-xs text-faint">{label}</div>
      <div className="font-mono text-sm text-fg tabular">{value}</div>
    </div>
  )
}

function HistorySection() {
  const history = useSim((s) => s.history)
  if (!history.length)
    return <EmptyState title="No runs recorded yet" body="Completed or reset simulations appear here with distance, simulated time and deliveries. History stays in this browser." />
  return (
    <div className="space-y-2">
      <SectionLabel
        action={
          <Button size="sm" variant="ghost" onClick={() => engine.clearHistory()}>
            <Trash size={14} /> Clear
          </Button>
        }
      >
        {history.length} runs
      </SectionLabel>
      {history.map((h) => (
        <div key={h.id} className="space-y-2 rounded-xl border border-white/5 bg-white/[0.02] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium text-fg">{h.title}</span>
            <span className="shrink-0 text-xs text-faint capitalize">{h.mode}</span>
          </div>
          <div className="text-xs text-faint">{new Date(h.startedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
          <div className="grid grid-cols-3 gap-2">
            <MiniStat label="Distance" value={`${h.distanceKm} km`} />
            <MiniStat label="Sim time" value={`${h.simulatedHours} h`} />
            <MiniStat label="Arrivals" value={String(h.deliveries)} />
          </div>
        </div>
      ))}
    </div>
  )
}

function SourcesSection() {
  const set = useApp((s) => s.set)
  return (
    <div className="space-y-3">
      <Button variant="secondary" size="sm" className="w-full" onClick={() => set({ modal: 'sources' })}>
        Open data health and conflicts
      </Button>
      {SOURCES.map((s) => (
        <div key={s.id} className="space-y-1 rounded-lg px-2 py-2 hover:bg-white/5">
          <SourceLink id={s.id} />
          <div className="text-xs text-faint">
            {s.published ? `Published ${s.published}` : 'Undated'} · read {s.accessed}
          </div>
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 p-4 text-center">
      <div className="text-sm font-medium text-fg">{title}</div>
      <p className="mt-1 text-xs text-muted">{body}</p>
    </div>
  )
}
