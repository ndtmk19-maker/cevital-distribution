import { ArrowClockwise, BookmarkSimple, CaretDown, CaretDoubleLeft, CaretDoubleRight, ChartBar, DownloadSimple, Eraser, Export, Eye, Funnel as FunnelIcon, Printer, Trash } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { OPERATORS, SITES } from '../../ops/catalog'
import { getModel, useOps } from '../../ops/model'
import { downloadCsv } from '../../ops/selectors'
import { formatClock } from '../../sim/engine'
import { useApp, type BiPage } from '../../store'
import { cx } from '../../components/ui'
import { Customs, Distribution, Executive, Maritime, Numilog, Transport, Warehouse, WilayaDetail, type PageProps } from './pages'
import { NO_FILTERS, REGIONS, buildDataset, wilayaName, type Dataset, type Field, type Filters, type Selection } from './semantic'
import { ReportProvider, THEMES, type ThemeName } from './visuals'

const PAGES: { id: BiPage; label: string; hidden?: boolean; render: (p: PageProps) => ReactNode }[] = [
  { id: 'executive', label: 'Executive summary', render: (p) => <Executive {...p} /> },
  { id: 'transport', label: 'Transport (TMS)', render: (p) => <Transport {...p} /> },
  { id: 'warehouse', label: 'Warehouse (WMS)', render: (p) => <Warehouse {...p} /> },
  { id: 'distribution', label: 'Distribution', render: (p) => <Distribution {...p} /> },
  { id: 'maritime', label: 'Maritime logistics', render: (p) => <Maritime {...p} /> },
  { id: 'customs', label: 'Customs (ALCES)', render: (p) => <Customs {...p} /> },
  { id: 'numilog', label: 'NUMILOG operations', render: (p) => <Numilog {...p} /> },
  { id: 'wilaya', label: 'Wilaya details', hidden: true, render: (p) => <WilayaDetail {...p} /> },
]

const BOOKMARKS_KEY = 'cevital-bi-bookmarks-v1'
interface Bookmark {
  name: string
  page: BiPage
  filters: Filters
}
function readBookmarks(): Bookmark[] {
  try {
    return JSON.parse(localStorage.getItem(BOOKMARKS_KEY) || '[]') as Bookmark[]
  } catch {
    return []
  }
}

/** Open the current report page alone in a print window (Print, or save as PDF). */
function printPage(el: HTMLElement | null, title: string) {
  if (!el) return
  const w = window.open('', '_blank')
  if (!w) {
    useApp.getState().toast('The print window was blocked by the browser.', 'warning')
    return
  }
  const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('')
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${styles}<style>html,body,#root{height:auto!important;overflow:visible!important;background:#fff!important}.pbi-print{padding:16px}</style></head><body><div class="pbi-print"><h1 style="font:600 18px Segoe UI,sans-serif;color:#252423;margin:0 0 4px">${title}</h1><p style="font:12px Segoe UI,sans-serif;color:#605E5C;margin:0 0 12px">Simulated data · Cevital Distribution Simulator (educational) · ${formatClock(getModel().clock)}</p>${el.outerHTML}</div></body></html>`)
  w.document.close()
  setTimeout(() => w.print(), 500)
}

export function PowerBiWorkspace() {
  const page = useApp((s) => s.biPage)
  const focus = useApp((s) => s.biFocus)
  const set = useApp((s) => s.set)
  const [ds, setDs] = useState<Dataset>(() => buildDataset(getModel()))
  const [live, setLive] = useState(true)
  const [filters, setFiltersState] = useState<Filters>(NO_FILTERS)
  const [sel, setSel] = useState<Selection | null>(null)
  const [theme, setTheme] = useState<ThemeName>('Default')
  const [pagesPane, setPagesPane] = useState(true)
  const [filtersPane, setFiltersPane] = useState(true)
  const [menu, setMenu] = useState<'file' | 'export' | 'bookmarks' | 'view' | null>(null)
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(readBookmarks)
  const canvas = useRef<HTMLDivElement>(null)
  const lastVersion = useRef(-1)

  // Live connection to the operational model: rebuild the dataset at most once a second.
  const refresh = () => {
    lastVersion.current = useOps.getState().version
    setDs(buildDataset(getModel()))
  }
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => {
      if (useOps.getState().version !== lastVersion.current) refresh()
    }, 1000)
    return () => clearInterval(id)
  }, [live])

  // Another module opened the report with a focus (for example a wilaya drill-through).
  useEffect(() => {
    if (!focus) return
    setFiltersState({ ...NO_FILTERS, wilaya: focus.wilaya ? [focus.wilaya] : [], site: focus.site ? [focus.site] : [], carrier: focus.carrier ? [focus.carrier] : [] })
    setSel(null)
    set({ biFocus: null })
  }, [focus, set])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])

  const setFilters = (patch: Partial<Filters>) => {
    setFiltersState((f) => ({ ...f, ...patch }))
    setSel(null)
  }
  const go = (p: BiPage) => {
    set({ biPage: p })
    setSel(null)
  }
  const props: PageProps = {
    ds,
    f: filters,
    sel,
    pick: (field: Field, value: string, visual: string) => setSel((s) => (s && s.field === field && s.value === value && s.visual === visual ? null : { field, value, visual })),
    setFilters,
    drillThrough: (wilaya: number) => {
      setFiltersState((f) => ({ ...f, wilaya: [wilaya] }))
      setSel(null)
      set({ biPage: 'wilaya' })
    },
    go,
  }
  const current = PAGES.find((p) => p.id === page) ?? PAGES[0]
  const active = activeFilters(filters)
  const saveBookmarks = (list: Bookmark[]) => {
    setBookmarks(list)
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(list))
    } catch {
      // storage unavailable
    }
  }
  const exportAll = () =>
    downloadCsv('report-data.csv', [
      ...ds.lines.map((l) => ({ table: 'order_lines', id: l.orderId, date: formatClock(l.date), region: l.region, wilaya: wilayaName(l.wilaya), site: l.site, carrier: l.carrier, category: l.category, value: Math.round(l.value), qty: l.pallets, status: l.status })),
      ...ds.ships.map((s) => ({ table: 'shipments', id: s.id, date: formatClock(s.date), region: s.region, wilaya: wilayaName(s.wilaya), site: s.site, carrier: s.carrier, category: s.kind, value: s.cost, qty: s.pallets, status: s.status })),
      ...ds.decls.map((d) => ({ table: 'declarations', id: d.id, date: formatClock(d.date), region: '', wilaya: '', site: d.port, carrier: 'NUMILOG', category: d.circuit, value: d.value, qty: d.qty, status: d.status })),
    ])

  return (
    <ReportProvider palette={THEMES[theme]}>
      <div className="pbi pointer-events-auto flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-[#F3F2F1] text-[#252423]" style={{ fontFamily: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', 'IBM Plex Sans Arabic', sans-serif" }}>
        {/* App bar */}
        <div className="flex h-11 shrink-0 items-center gap-3 bg-[#252423] px-3 text-white">
          <span className="inline-flex size-7 items-center justify-center rounded bg-[#F2C811] text-[#252423]" aria-hidden>
            <ChartBar size={18} weight="fill" />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13px] font-semibold">Cevital Logistics workspace › Supply chain performance</div>
            <div className="truncate text-[11px] text-white/60">Analytics inspired by public Power BI documentation · not a Microsoft product · simulated data</div>
          </div>
          <div className="ms-auto hidden items-center gap-2 text-[11px] text-white/70 md:flex">
            <span className={cx('size-2 rounded-full', live ? 'bg-[#1AAB40]' : 'bg-[#A19F9D]')} />
            {live ? 'Live connection to ERP, WMS, TMS, maritime and ALCES' : 'Snapshot, refresh to update'} · data as of {formatClock(ds.at).replace('Day ', 'D')}
          </div>
        </div>
        {/* Action bar */}
        <div className="scroll-thin flex min-h-10 shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-b border-[#E1DFDD] bg-white px-2 text-[13px] [&_button]:shrink-0 [&_button]:whitespace-nowrap [&_label]:shrink-0 [&_label]:whitespace-nowrap" onPointerDown={(e) => e.stopPropagation()}>
          <Menu label="File" open={menu === 'file'} onToggle={() => setMenu(menu === 'file' ? null : 'file')}>
            <MenuItem icon={<Printer size={14} />} onClick={() => printPage(canvas.current, current.label)}>Print or save page as PDF</MenuItem>
            <MenuItem icon={<DownloadSimple size={14} />} onClick={exportAll}>Download report data (CSV)</MenuItem>
          </Menu>
          <Menu label="Export" icon={<Export size={14} />} open={menu === 'export'} onToggle={() => setMenu(menu === 'export' ? null : 'export')}>
            <MenuItem icon={<Printer size={14} />} onClick={() => printPage(canvas.current, current.label)}>PDF (print current page)</MenuItem>
            <MenuItem icon={<DownloadSimple size={14} />} onClick={exportAll}>Data with current layout (CSV)</MenuItem>
          </Menu>
          <span className="mx-1 h-5 w-px bg-[#E1DFDD]" />
          <button type="button" className="rounded px-2 py-1 hover:bg-[#F3F2F1]" onClick={() => { setFiltersState(NO_FILTERS); setSel(null); setTheme('Default') }}>
            Reset to default
          </button>
          <Menu label="Bookmarks" icon={<BookmarkSimple size={14} />} open={menu === 'bookmarks'} onToggle={() => setMenu(menu === 'bookmarks' ? null : 'bookmarks')}>
            <MenuItem icon={<BookmarkSimple size={14} />} onClick={() => saveBookmarks([...bookmarks, { name: `${current.label} · ${formatClock(getModel().clock).replace('Day ', 'D')}`, page: current.id, filters }])}>Add a personal bookmark</MenuItem>
            {bookmarks.length > 0 && <div className="my-1 border-t border-[#EDEBE9]" />}
            {bookmarks.map((b, i) => (
              <div key={i} className="flex items-center">
                <MenuItem onClick={() => { setFiltersState(b.filters); setSel(null); set({ biPage: b.page }) }}>{b.name}</MenuItem>
                <button type="button" aria-label="Delete bookmark" className="me-1 rounded p-1 text-[#605E5C] hover:bg-[#F3F2F1]" onClick={() => saveBookmarks(bookmarks.filter((_, j) => j !== i))}>
                  <Trash size={12} />
                </button>
              </div>
            ))}
          </Menu>
          <Menu label="View" icon={<Eye size={14} />} open={menu === 'view'} onToggle={() => setMenu(menu === 'view' ? null : 'view')}>
            {(Object.keys(THEMES) as ThemeName[]).map((t) => (
              <MenuItem key={t} onClick={() => setTheme(t)}>
                <span className="flex items-center gap-2">
                  <span className="flex">{THEMES[t].slice(0, 4).map((c) => <span key={c} className="size-3" style={{ background: c }} />)}</span>
                  Theme: {t}
                  {theme === t ? ' ✓' : ''}
                </span>
              </MenuItem>
            ))}
            <div className="my-1 border-t border-[#EDEBE9]" />
            <MenuItem onClick={() => setPagesPane(!pagesPane)}>{pagesPane ? 'Hide' : 'Show'} the pages pane</MenuItem>
            <MenuItem onClick={() => setFiltersPane(!filtersPane)}>{filtersPane ? 'Hide' : 'Show'} the filters pane</MenuItem>
          </Menu>
          <button type="button" className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[#F3F2F1]" onClick={refresh}>
            <ArrowClockwise size={14} /> Refresh
          </button>
          <label className="ms-1 inline-flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 hover:bg-[#F3F2F1]">
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} className="accent-[#118DFF]" />
            Automatic page refresh
          </label>
          <button type="button" className="ms-auto inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[#F3F2F1]" onClick={() => setFiltersPane(!filtersPane)} aria-pressed={filtersPane}>
            <FunnelIcon size={14} /> Filters{active ? ` (${active})` : ''}
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Pages pane */}
          {pagesPane ? (
            <nav aria-label="Report pages" className="hidden w-48 shrink-0 flex-col border-e border-[#E1DFDD] bg-white md:flex">
              <div className="flex items-center justify-between px-3 py-2 text-[12px] font-semibold">
                Pages
                <button type="button" aria-label="Collapse pages pane" className="rounded p-0.5 hover:bg-[#F3F2F1]" onClick={() => setPagesPane(false)}>
                  <CaretDoubleLeft size={12} className="rtl:rotate-180" />
                </button>
              </div>
              {PAGES.filter((p) => !p.hidden || p.id === page).map((p) => (
                <button key={p.id} type="button" aria-current={p.id === page ? 'page' : undefined} onClick={() => go(p.id)} className={cx('border-s-[3px] px-3 py-2 text-start text-[13px]', p.id === page ? 'border-[#118DFF] bg-[#F3F2F1] font-semibold' : 'border-transparent hover:bg-[#FAF9F8]')}>
                  {p.label}
                </button>
              ))}
            </nav>
          ) : (
            <button type="button" aria-label="Expand pages pane" className="hidden w-6 shrink-0 items-start justify-center border-e border-[#E1DFDD] bg-white pt-2 md:flex" onClick={() => setPagesPane(true)}>
              <CaretDoubleRight size={12} className="rtl:rotate-180" />
            </button>
          )}

          {/* Report canvas */}
          <div className="scroll-thin min-h-0 min-w-0 flex-1 overflow-y-auto p-3" onClick={(e) => e.target === e.currentTarget && setSel(null)}>
            {sel && (
              <div className="mb-2 flex items-center gap-2 text-[12px] text-[#605E5C]">
                Cross-filtered by <span className="rounded bg-[#DEECF9] px-1.5 py-0.5 font-semibold text-[#252423]">{fieldLabel(sel.field)}: {sel.field === 'wilaya' ? wilayaName(Number(sel.value)) : sel.value}</span>
                <button type="button" className="underline hover:text-[#252423]" onClick={() => setSel(null)}>Clear selection</button>
              </div>
            )}
            <div ref={canvas} className="grid grid-cols-12 gap-3">
              {current.render(props)}
            </div>
          </div>

          {/* Filters pane */}
          {filtersPane && <FiltersPane filters={filters} setFilters={setFilters} page={current.label} ds={ds} onClose={() => setFiltersPane(false)} />}
        </div>

        {/* Page tabs */}
        <div className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-t border-[#E1DFDD] bg-white px-2 text-[12px] scroll-thin" role="tablist" aria-label="Report pages">
          {PAGES.filter((p) => !p.hidden || p.id === page).map((p) => (
            <button key={p.id} role="tab" type="button" aria-selected={p.id === page} onClick={() => go(p.id)} className={cx('h-full shrink-0 border-t-[3px] px-3', p.id === page ? 'border-[#118DFF] font-semibold' : 'border-transparent text-[#605E5C] hover:bg-[#F3F2F1]')}>
              {p.label}
            </button>
          ))}
          <span className="ms-auto shrink-0 ps-4 text-[#605E5C]">
            {`Page ${PAGES.findIndex((p) => p.id === current.id) + 1} of ${PAGES.filter((p) => !p.hidden).length}`}
          </span>
        </div>
      </div>
    </ReportProvider>
  )
}

function activeFilters(f: Filters) {
  return (f.from !== null || f.to !== null ? 1 : 0) + [f.region, f.category, f.site, f.carrier, f.channel, f.wilaya].filter((x) => x.length).length
}

function fieldLabel(f: Field) {
  return ({ region: 'Region', wilaya: 'Wilaya', category: 'Category', site: 'Site', carrier: 'Carrier', channel: 'Channel', customer: 'Customer', circuit: 'Circuit', vessel: 'Vessel', kind: 'Type', status: 'Status', lane: 'Lane', sku: 'Product' } as Record<Field, string>)[f]
}

function Menu({ label, icon, open, onToggle, children }: { label: string; icon?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} onClick={onToggle} className={cx('inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[#F3F2F1]', open && 'bg-[#F3F2F1]')}>
        {icon}
        {label}
        <CaretDown size={10} />
      </button>
      {open && (
        <div role="menu" className="absolute start-0 top-8 z-40 min-w-60 rounded border border-[#E1DFDD] bg-white py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          {children}
        </div>
      )}
    </div>
  )
}

function MenuItem({ icon, onClick, children }: { icon?: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button role="menuitem" type="button" onClick={onClick} className="flex w-full items-center gap-2 px-3 py-1.5 text-start text-[13px] hover:bg-[#F3F2F1]">
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  )
}

function FiltersPane({ filters, setFilters, page, ds, onClose }: { filters: Filters; setFilters: (p: Partial<Filters>) => void; page: string; ds: Dataset; onClose: () => void }) {
  const [q, setQ] = useState('')
  const wilayas = useMemo(() => [...new Set(ds.lines.map((l) => l.wilaya))].sort((a, b) => a - b), [ds])
  const cards: { key: keyof Filters; title: string; options: { key: string; label: string }[] }[] = [
    { key: 'region', title: 'Region', options: REGIONS.map((r) => ({ key: r, label: r })) },
    { key: 'carrier', title: 'Carrier', options: (['NUMILOG', 'PARTNER'] as const).map((o) => ({ key: o, label: OPERATORS[o].name })) },
    { key: 'site', title: 'Site', options: SITES.map((s) => ({ key: s.code, label: `${s.code} · ${s.name.replace('NUMILOG ', '')}` })) },
    { key: 'category', title: 'Product category', options: ['Sugar', 'Oils', 'Margarine', 'Beverages', 'Packaging'].map((c) => ({ key: c, label: c })) },
    { key: 'channel', title: 'Distribution channel', options: ['Wholesaler', 'Retail chain', 'Company retail (UNO)', 'Replenishment', 'Import', 'Export'].map((c) => ({ key: c, label: c })) },
    { key: 'wilaya', title: 'Wilaya', options: wilayas.map((w) => ({ key: String(w), label: `${w} · ${wilayaName(w)}` })) },
  ]
  const shown = cards.filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <aside aria-label="Filters" className="scroll-thin hidden w-64 shrink-0 flex-col overflow-y-auto border-s border-[#E1DFDD] bg-[#FAF9F8] lg:flex" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-3 pt-3 pb-1">
        <span className="text-[14px] font-semibold">Filters</span>
        <button type="button" aria-label="Collapse filters pane" className="rounded p-0.5 hover:bg-[#EDEBE9]" onClick={onClose}>
          <CaretDoubleRight size={12} className="rtl:rotate-180" />
        </button>
      </div>
      <div className="px-3 pb-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search filters" className="h-7 w-full rounded-[2px] border border-[#8A8886] bg-white px-2 text-[12px]" />
      </div>
      <div className="px-3 text-[11px] font-semibold text-[#605E5C]">Filters on this page · {page}</div>
      <FilterCard title="Date" summary={filters.from !== null || filters.to !== null ? `is between ${formatClock(filters.from ?? ds.minDate).replace('Day ', 'D')} and ${formatClock(filters.to ?? ds.at).replace('Day ', 'D')}` : 'is (All)'} onClear={() => setFilters({ from: null, to: null })}>
        <div className="flex flex-wrap gap-1">
          {[6, 12, 24].map((h) => (
            <button key={h} type="button" className="rounded-[2px] border border-[#C8C6C4] bg-white px-2 py-0.5 text-[11px] hover:bg-[#F3F2F1]" onClick={() => setFilters({ from: ds.at - h * 3600, to: null })}>
              Last {h} h
            </button>
          ))}
        </div>
      </FilterCard>
      <div className="mt-2 px-3 text-[11px] font-semibold text-[#605E5C]">Filters on all pages</div>
      {shown.map((c) => {
        const value = (filters[c.key] as (string | number)[]).map(String)
        return (
          <FilterCard key={c.key} title={c.title} summary={value.length ? `is ${value.length === 1 ? (c.options.find((o) => o.key === value[0])?.label ?? value[0]) : `${value.length} values`}` : 'is (All)'} onClear={() => setFilters({ [c.key]: [] } as Partial<Filters>)}>
            <div className="scroll-thin max-h-40 space-y-0.5 overflow-y-auto">
              {c.options.map((o) => {
                const on = value.includes(o.key)
                return (
                  <label key={o.key} className="flex cursor-pointer items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={on}
                      className="accent-[#118DFF]"
                      onChange={() => {
                        const next = on ? value.filter((v) => v !== o.key) : [...value, o.key]
                        setFilters({ [c.key]: c.key === 'wilaya' ? next.map(Number) : next } as Partial<Filters>)
                      }}
                    />
                    <span className="truncate">{o.label}</span>
                  </label>
                )
              })}
            </div>
          </FilterCard>
        )
      })}
    </aside>
  )
}

function FilterCard({ title, summary, onClear, children }: { title: string; summary: string; onClear: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mx-3 mt-2 rounded-[2px] border border-[#E1DFDD] bg-white">
      <div className="flex items-start gap-1 px-2 py-1.5">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-start">
          <div className="flex items-center gap-1 text-[12px] font-semibold">
            <CaretDown size={10} className={cx('transition-transform', !open && '-rotate-90 rtl:rotate-90')} />
            {title}
          </div>
          <div className="truncate text-[11px] text-[#605E5C]">{summary}</div>
        </button>
        <button type="button" aria-label={`Clear filter ${title}`} title="Clear filter" className="rounded p-0.5 text-[#605E5C] hover:bg-[#F3F2F1]" onClick={onClear}>
          <Eraser size={13} />
        </button>
      </div>
      {open && <div className="border-t border-[#EDEBE9] px-2 py-2">{children}</div>}
    </div>
  )
}
