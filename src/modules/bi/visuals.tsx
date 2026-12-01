import { ArrowDown, ArrowLineDown, ArrowUp, ArrowsOutSimple, DotsThree, Minus, Plus, X } from '@phosphor-icons/react'
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ALGERIA_PATH, MAP_VIEW, WILAYA_PATHS, project } from '../../data/mapPaths'
import { WILAYAS } from '../../data/wilayas'
import { formatClock } from '../../sim/engine'
import { downloadCsv } from '../../ops/selectors'
import { cx } from '../../components/ui'

// ---------------------------------------------------------------- theme and formatting

export const THEMES = {
  Default: ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550', '#197278', '#1AAB40'],
  Executive: ['#3257A8', '#37A794', '#8B3D88', '#DD6B7F', '#6B91C9', '#F5C869', '#77C4A8', '#DEA6CF', '#9B9B9B', '#5B6B8C'],
  Classic: ['#01B8AA', '#374649', '#FD625E', '#F2C80F', '#5F6B6D', '#8AD4EB', '#FE9666', '#A66999', '#3599B8', '#DFBFBF'],
} as const
export type ThemeName = keyof typeof THEMES

export type Fmt = 'num' | 'dzd' | 'pct' | 'h' | 'km' | 'L' | 't' | 'int'
export function fmt(n: number | null | undefined, kind: Fmt = 'num'): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '(Blank)'
  const short = (v: number) => {
    const a = Math.abs(v)
    if (a >= 1e9) return `${(v / 1e9).toFixed(2)}bn`
    if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`
    if (a >= 1e4) return `${(v / 1e3).toFixed(1)}K`
    return Math.round(v).toLocaleString('en-US')
  }
  switch (kind) {
    case 'dzd':
      return `${short(n)} DA`
    case 'pct':
      return `${(n * 100).toFixed(1)}%`
    case 'h':
      return `${n.toFixed(1)} h`
    case 'km':
      return `${short(n)} km`
    case 'L':
      return `${short(n)} L`
    case 't':
      return `${short(n)} t`
    case 'int':
      return Math.round(n).toLocaleString('en-US')
    default:
      return short(n)
  }
}

// ---------------------------------------------------------------- report context (tooltip, focus)

interface Tip {
  x: number
  y: number
  title: string
  rows: [string, string][]
  hint?: string
}

interface Ctx {
  palette: readonly string[]
  showTip: (e: { clientX: number; clientY: number }, title: string, rows: [string, string][], hint?: string) => void
  hideTip: () => void
  focus: string | null
  setFocus: (id: string | null) => void
  menu: (e: React.MouseEvent, items: { label: string; onClick: () => void }[]) => void
}
const ReportCtx = createContext<Ctx | null>(null)
export const useReport = () => useContext(ReportCtx)!

export function ReportProvider({ palette, children }: { palette: readonly string[]; children: ReactNode }) {
  const [tip, setTip] = useState<Tip | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: { label: string; onClick: () => void }[] } | null>(null)
  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [ctxMenu])
  const value = useMemo<Ctx>(
    () => ({
      palette,
      showTip: (e, title, rows, hint) => setTip({ x: e.clientX, y: e.clientY, title, rows, hint }),
      hideTip: () => setTip(null),
      focus,
      setFocus,
      menu: (e, items) => {
        e.preventDefault()
        setTip(null)
        setCtxMenu({ x: e.clientX, y: e.clientY, items })
      },
    }),
    [palette, focus],
  )
  return (
    <ReportCtx.Provider value={value}>
      {children}
      {tip && (
        <div className="pointer-events-none fixed z-[90] min-w-36 rounded border border-[#E1DFDD] bg-white px-3 py-2 text-xs text-[#252423] shadow-[0_6px_16px_rgba(0,0,0,0.18)]" style={{ left: Math.min(tip.x + 14, window.innerWidth - 240), top: Math.min(tip.y + 14, window.innerHeight - 140) }}>
          <div className="mb-1 font-semibold">{tip.title}</div>
          {tip.rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-6">
              <span className="text-[#605E5C]">{k}</span>
              <span className="font-semibold tabular">{v}</span>
            </div>
          ))}
          {tip.hint && <div className="mt-1 border-t border-[#EDEBE9] pt-1 text-[11px] text-[#605E5C]">{tip.hint}</div>}
        </div>
      )}
      {ctxMenu && (
        <div role="menu" className="fixed z-[95] min-w-48 rounded border border-[#E1DFDD] bg-white py-1 text-sm text-[#252423] shadow-[0_8px_24px_rgba(0,0,0,0.2)]" style={{ left: ctxMenu.x, top: ctxMenu.y }} onPointerDown={(e) => e.stopPropagation()}>
          {ctxMenu.items.map((i) => (
            <button key={i.label} role="menuitem" type="button" className="block w-full px-3 py-1.5 text-start hover:bg-[#F3F2F1]" onClick={() => { setCtxMenu(null); i.onClick() }}>
              {i.label}
            </button>
          ))}
        </div>
      )}
    </ReportCtx.Provider>
  )
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 300, h: 200 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Measure now, then follow size changes. The window listener covers contexts where observers are throttled.
    const measure = () => {
      const r = el.getBoundingClientRect()
      setSize((s) => (Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: Math.max(80, r.width), h: Math.max(60, r.height) }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  return [ref, size] as const
}

// ---------------------------------------------------------------- visual container

export interface TableData {
  columns: string[]
  rows: (string | number)[][]
}

export interface DrillProps {
  levels: string[]
  level: number
  mode: boolean
  path: string[]
  setMode: (v: boolean) => void
  up: () => void
  next: () => void
}

/** Drill state for a hierarchy such as Region > Wilaya or Day > Hour. */
export function useDrill(levels: string[]) {
  const [level, setLevel] = useState(0)
  const [mode, setMode] = useState(false)
  const [path, setPath] = useState<string[]>([])
  const props: DrillProps = {
    levels,
    level,
    mode,
    path,
    setMode,
    up: () => {
      setLevel((l) => Math.max(0, l - 1))
      setPath((p) => p.slice(0, -1))
    },
    next: () => {
      setLevel((l) => Math.min(levels.length - 1, l + 1))
      setPath([])
    },
  }
  const into = (value: string) => {
    if (level >= levels.length - 1) return false
    setLevel(level + 1)
    setPath([...path, value])
    return true
  }
  return { ...props, into, drill: props }
}

export function Visual({
  id,
  title,
  subtitle,
  className,
  height = 260,
  data,
  drill,
  children,
}: {
  id: string
  title: string
  subtitle?: string
  className?: string
  height?: number
  data?: TableData
  drill?: DrillProps
  children: ReactNode
}) {
  const r = useReport()
  const [menu, setMenu] = useState(false)
  const [asTable, setAsTable] = useState(false)
  const focused = r.focus === id
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])
  const body = (
    <section
      aria-label={title}
      className={cx('group/visual relative flex min-w-0 flex-col rounded-[4px] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.08)]', focused ? 'fixed inset-4 z-[70] shadow-[0_12px_40px_rgba(0,0,0,0.3)] md:inset-10' : className)}
      style={focused ? undefined : { minHeight: height }}
    >
      <header className="mb-1 flex min-h-6 items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-[13px] leading-snug font-semibold text-[#252423]">
            {title}
            {drill && drill.path.length > 0 && <span className="font-normal text-[#605E5C]"> · {drill.path.join(' › ')}</span>}
          </h3>
          {subtitle && <p className="truncate text-[11px] text-[#605E5C]">{subtitle}</p>}
        </div>
        <div className={cx('flex shrink-0 items-center gap-0.5 rounded bg-white transition-opacity duration-200', focused || menu ? 'opacity-100' : 'opacity-0 group-hover/visual:opacity-100 group-focus-within/visual:opacity-100')}>
          {drill && (
            <>
              <HeadBtn label="Drill up" disabled={drill.level === 0} onClick={drill.up}>
                <ArrowUp size={14} />
              </HeadBtn>
              <HeadBtn label={drill.mode ? 'Turn off drill down' : 'Click to turn on drill down'} active={drill.mode} disabled={drill.level >= drill.levels.length - 1} onClick={() => drill.setMode(!drill.mode)}>
                <ArrowDown size={14} />
              </HeadBtn>
              <HeadBtn label="Go to the next level in the hierarchy" disabled={drill.level >= drill.levels.length - 1} onClick={drill.next}>
                <ArrowLineDown size={14} />
              </HeadBtn>
            </>
          )}
          <HeadBtn label={focused ? 'Back to report' : 'Focus mode'} onClick={() => r.setFocus(focused ? null : id)}>
            {focused ? <X size={14} /> : <ArrowsOutSimple size={14} />}
          </HeadBtn>
          <div className="relative">
            <HeadBtn label="More options" onClick={() => setMenu((v) => !v)}>
              <DotsThree size={16} weight="bold" />
            </HeadBtn>
            {menu && (
              <div role="menu" className="absolute end-0 top-7 z-20 w-48 rounded border border-[#E1DFDD] bg-white py-1 text-sm text-[#252423] shadow-[0_8px_24px_rgba(0,0,0,0.18)]" onPointerDown={(e) => e.stopPropagation()}>
                {data && (
                  <button role="menuitem" type="button" className="block w-full px-3 py-1.5 text-start hover:bg-[#F3F2F1]" onClick={() => { setMenu(false); downloadCsv(`${id}.csv`, data.rows.map((row) => Object.fromEntries(data.columns.map((c, i) => [c, row[i]])))) }}>
                    Export data
                  </button>
                )}
                {data && (
                  <button role="menuitem" type="button" className="block w-full px-3 py-1.5 text-start hover:bg-[#F3F2F1]" onClick={() => { setMenu(false); setAsTable((v) => !v) }}>
                    {asTable ? 'Show as visual' : 'Show as a table'}
                  </button>
                )}
                <button role="menuitem" type="button" className="block w-full px-3 py-1.5 text-start hover:bg-[#F3F2F1]" onClick={() => { setMenu(false); r.setFocus(focused ? null : id) }}>
                  {focused ? 'Back to report' : 'Focus mode'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className={cx('relative min-h-0 flex-1', asTable && 'grid grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-2')}>
        <div className="relative h-full min-h-0">{children}</div>
        {asTable && data && <DataGrid data={data} />}
      </div>
    </section>
  )
  return (
    <>
      {focused && <div className="fixed inset-0 z-[69] bg-[#252423]/40" onClick={() => r.setFocus(null)} />}
      {focused && <div className={className} style={{ minHeight: height }} />}
      {body}
    </>
  )
}

function HeadBtn({ label, onClick, children, disabled, active }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} aria-pressed={active} onClick={onClick} className={cx('inline-flex size-6 items-center justify-center rounded text-[#252423] hover:bg-[#F3F2F1] disabled:opacity-30', active && 'bg-[#E1DFDD]')}>
      {children}
    </button>
  )
}

function DataGrid({ data }: { data: TableData }) {
  return (
    <div className="scroll-thin min-h-0 overflow-auto border-t border-[#EDEBE9] pt-1">
      <table className="w-full text-[11px] text-[#252423]">
        <thead className="sticky top-0 bg-white">
          <tr>
            {data.columns.map((c) => (
              <th key={c} className="border-b border-[#C8C6C4] px-2 py-1 text-start font-semibold">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i} className="odd:bg-[#FAF9F8]">
              {r.map((v, j) => (
                <td key={j} className="px-2 py-0.5 tabular">{typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- cards and KPI

export function Card({ value, label, sub, tone }: { value: string; label: string; sub?: string; tone?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <div className="text-[28px] leading-tight font-semibold text-[#252423] tabular" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
      <div className="text-[12px] text-[#605E5C]">{label}</div>
      {sub && <div className="mt-0.5 text-[11px] text-[#A19F9D]">{sub}</div>}
    </div>
  )
}

/** KPI visual: value, goal and distance to goal, with a trend axis. */
export function Kpi({ value, goal, trend, format, higherIsBetter = true }: { value: number | null; goal: number; trend: number[]; format: Fmt; higherIsBetter?: boolean }) {
  const good = value === null ? null : higherIsBetter ? value >= goal : value <= goal
  const color = good === null ? '#605E5C' : good ? '#1AAB40' : '#D64550'
  const [ref, size] = useSize<HTMLDivElement>()
  const max = Math.max(...trend, goal, 0.0001)
  const min = Math.min(...trend, goal, 0)
  const pts = trend.map((v, i) => [(i / Math.max(1, trend.length - 1)) * size.w, size.h - ((v - min) / (max - min || 1)) * size.h] as const)
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-center gap-2">
        <span className="text-[28px] font-semibold tabular" style={{ color }}>{fmt(value, format)}</span>
        {good !== null && <span style={{ color }} aria-hidden>{good ? '✔' : '!'}</span>}
      </div>
      <div className="text-center text-[11px] text-[#605E5C]">
        Goal: {fmt(goal, format)}
        {value !== null && goal ? ` (${value >= goal ? '+' : ''}${(((value - goal) / Math.abs(goal)) * 100).toFixed(1)}%)` : ''}
      </div>
      <div ref={ref} className="mt-1 min-h-8 flex-1" dir="ltr">
        {pts.length > 1 && (
          <svg width={size.w} height={size.h} role="img" aria-label="Trend">
            <path d={`M${pts.map((p) => p.join(' ')).join('L')}L${size.w} ${size.h}L0 ${size.h}Z`} fill={color} opacity={0.14} />
            <path d={`M${pts.map((p) => p.join(' ')).join('L')}`} fill="none" stroke={color} strokeWidth={1.5} />
          </svg>
        )}
      </div>
    </div>
  )
}

export function Gauge({ value, max, target, format, label }: { value: number | null; max: number; target?: number; format: Fmt; label?: string }) {
  const r = useReport()
  const v = Math.max(0, Math.min(max, value ?? 0))
  const a = (x: number) => Math.PI * (1 - x / max)
  const arc = (from: number, to: number, rad: number) => {
    const [x0, y0] = [100 + rad * Math.cos(a(from)), 100 - rad * Math.sin(a(from))]
    const [x1, y1] = [100 + rad * Math.cos(a(to)), 100 - rad * Math.sin(a(to))]
    return `M${x0} ${y0}A${rad} ${rad} 0 0 1 ${x1} ${y1}`
  }
  return (
    <div className="flex h-full flex-col items-center justify-center" dir="ltr">
      <svg viewBox="0 0 200 118" className="h-full max-h-40 w-full" role="img" aria-label={`${label ?? 'Gauge'} ${fmt(value, format)}`}>
        <path d={arc(0, max, 76)} fill="none" stroke="#E1DFDD" strokeWidth={24} />
        {v > 0 && <path d={arc(0, v, 76)} fill="none" stroke={r.palette[0]} strokeWidth={24} />}
        {target !== undefined && <line x1={100 + 62 * Math.cos(a(target))} y1={100 - 62 * Math.sin(a(target))} x2={100 + 90 * Math.cos(a(target))} y2={100 - 90 * Math.sin(a(target))} stroke="#252423" strokeWidth={2} />}
        <text x={100} y={96} textAnchor="middle" fontSize={22} fontWeight={600} fill="#252423">{fmt(value, format)}</text>
        <text x={24} y={114} textAnchor="middle" fontSize={10} fill="#605E5C">0</text>
        <text x={176} y={114} textAnchor="middle" fontSize={10} fill="#605E5C">{fmt(max, format)}</text>
      </svg>
    </div>
  )
}

// ---------------------------------------------------------------- column and bar charts

export interface Item {
  key: string
  label: string
  values: number[]
}

interface ChartProps {
  items: Item[]
  series: string[]
  format?: Fmt
  selected?: string | null
  stacked?: boolean
  colors?: string[]
  onPoint?: (key: string) => void
  onContext?: (key: string, e: React.MouseEvent) => void
  hint?: string
}

function niceMax(v: number) {
  if (v <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

function Legend({ series, colors }: { series: string[]; colors: readonly string[] }) {
  if (series.length < 2) return null
  return (
    <div className="mb-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#605E5C]">
      {series.map((s, i) => (
        <span key={s} className="inline-flex items-center gap-1">
          <span className="size-2 rounded-full" style={{ background: colors[i % colors.length] }} />
          {s}
        </span>
      ))}
    </div>
  )
}

export function ColumnChart({ items, series, format = 'num', selected, stacked, colors, onPoint, onContext, hint }: ChartProps) {
  const r = useReport()
  const pal = colors ?? r.palette
  const [ref, size] = useSize<HTMLDivElement>()
  const padL = 44
  const padB = 34
  const w = size.w - padL - 4
  const h = size.h - padB - 8
  const totals = items.map((i) => (stacked ? i.values.reduce((a, b) => a + b, 0) : Math.max(...i.values)))
  const max = niceMax(Math.max(0, ...totals))
  const band = items.length ? w / items.length : w
  const inner = Math.min(56, band * 0.72)
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  const every = Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(w / 46))))
  return (
    <div className="flex h-full flex-col">
      <Legend series={series} colors={pal} />
      <div ref={ref} className="min-h-0 flex-1" dir="ltr">
        <svg width={size.w} height={size.h} role="img" aria-label={`Column chart with ${items.length} categories`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={size.w} y1={8 + h - t * h} y2={8 + h - t * h} stroke="#EDEBE9" />
              <text x={padL - 6} y={12 + h - t * h} textAnchor="end" fontSize={10} fill="#605E5C">{fmt(max * t, format === 'pct' ? 'pct' : format === 'dzd' ? 'num' : format)}</text>
            </g>
          ))}
          {items.map((it, i) => {
            const x0 = padL + i * band + (band - inner) / 2
            const dim = selected && selected !== it.key
            let acc = 0
            return (
              <g
                key={it.key}
                className={onPoint ? 'cursor-pointer' : undefined}
                opacity={dim ? 0.35 : 1}
                onClick={() => onPoint?.(it.key)}
                onContextMenu={onContext ? (e) => onContext(it.key, e) : undefined}
                onMouseMove={(e) => r.showTip(e, it.label, series.map((s, k) => [s, fmt(it.values[k], format)]), hint)}
                onMouseLeave={r.hideTip}
              >
                <rect x={padL + i * band} y={8} width={band} height={h} fill="transparent" />
                {it.values.map((v, k) => {
                  const bh = (v / max) * h
                  if (stacked) {
                    acc += bh
                    return <rect key={k} x={x0} y={8 + h - acc} width={inner} height={Math.max(0, bh)} fill={pal[k % pal.length]} />
                  }
                  const bw = inner / it.values.length
                  return <rect key={k} x={x0 + k * bw} y={8 + h - bh} width={Math.max(1, bw - 1)} height={Math.max(0, bh)} fill={pal[k % pal.length]} />
                })}
                {i % every === 0 && (
                  <text x={padL + i * band + band / 2} y={size.h - padB + 16} textAnchor="middle" fontSize={10} fill="#605E5C">
                    {it.label.length > 12 ? `${it.label.slice(0, 11)}…` : it.label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

export function BarChart({ items, series, format = 'num', selected, stacked, colors, onPoint, onContext, hint, max: fixedMax }: ChartProps & { max?: number }) {
  const r = useReport()
  const pal = colors ?? r.palette
  const [ref, size] = useSize<HTMLDivElement>()
  const labelW = Math.min(130, size.w * 0.34)
  const valueW = 64
  const w = size.w - labelW - valueW
  const rowH = Math.max(16, Math.min(28, size.h / Math.max(1, items.length)))
  const totals = items.map((i) => (stacked ? i.values.reduce((a, b) => a + b, 0) : Math.max(...i.values)))
  const max = fixedMax ?? Math.max(1e-9, ...totals)
  return (
    <div className="flex h-full flex-col">
      <Legend series={series} colors={pal} />
      <div ref={ref} className="scroll-thin min-h-0 flex-1 overflow-y-auto" dir="ltr">
        <svg width={size.w} height={Math.max(size.h - 2, items.length * rowH)} role="img" aria-label={`Bar chart with ${items.length} rows`}>
          {items.map((it, i) => {
            const y = i * rowH
            const dim = selected && selected !== it.key
            let acc = 0
            const total = totals[i]
            return (
              <g
                key={it.key}
                className={onPoint ? 'cursor-pointer' : undefined}
                opacity={dim ? 0.35 : 1}
                onClick={() => onPoint?.(it.key)}
                onContextMenu={onContext ? (e) => onContext(it.key, e) : undefined}
                onMouseMove={(e) => r.showTip(e, it.label, series.map((s, k) => [s, fmt(it.values[k], format)]), hint)}
                onMouseLeave={r.hideTip}
              >
                <rect x={0} y={y} width={size.w} height={rowH} fill="transparent" />
                <text x={labelW - 6} y={y + rowH / 2 + 4} textAnchor="end" fontSize={11} fill="#252423">{it.label.length > 20 ? `${it.label.slice(0, 19)}…` : it.label}</text>
                {it.values.map((v, k) => {
                  const bw = (v / max) * w
                  if (stacked || it.values.length === 1) {
                    const x = labelW + acc
                    acc += bw
                    return <rect key={k} x={x} y={y + rowH * 0.18} width={Math.max(0, bw)} height={rowH * 0.64} fill={pal[k % pal.length]} />
                  }
                  const bh = (rowH * 0.7) / it.values.length
                  return <rect key={k} x={labelW} y={y + rowH * 0.15 + k * bh} width={Math.max(0, bw)} height={bh - 1} fill={pal[k % pal.length]} />
                })}
                <text x={labelW + (stacked || it.values.length === 1 ? (total / max) * w : w * 0) + 4} y={y + rowH / 2 + 4} fontSize={10} fill="#605E5C">
                  {stacked || it.values.length === 1 ? fmt(total, format) : ''}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- line and area

export function LineChart({ x, series, format = 'num', area, colors, xLabel = (t: number) => formatClock(t).split('· ')[1] ?? '' }: { x: number[]; series: { name: string; values: (number | null)[] }[]; format?: Fmt; area?: boolean; colors?: string[]; xLabel?: (t: number) => string }) {
  const r = useReport()
  const pal = colors ?? r.palette
  const [ref, size] = useSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const padL = 44
  const padB = 22
  const w = size.w - padL - 6
  const h = size.h - padB - 8
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null))
  const max = niceMax(Math.max(0, ...all))
  const px = (i: number) => padL + (x.length > 1 ? (i / (x.length - 1)) * w : w / 2)
  const py = (v: number) => 8 + h - (v / max) * h
  const every = Math.max(1, Math.ceil(x.length / Math.max(1, Math.floor(w / 60))))
  return (
    <div className="flex h-full flex-col">
      <Legend series={series.map((s) => s.name)} colors={pal} />
      <div ref={ref} className="min-h-0 flex-1" dir="ltr">
        <svg
          width={size.w}
          height={size.h}
          role="img"
          aria-label={`Line chart, ${series.map((s) => s.name).join(', ')}`}
          onMouseMove={(e) => {
            const rect = (e.currentTarget as SVGElement).getBoundingClientRect()
            const i = Math.round(((e.clientX - rect.left - padL) / Math.max(1, w)) * (x.length - 1))
            if (i < 0 || i >= x.length) return
            setHover(i)
            r.showTip(e, xLabel(x[i]), series.map((s) => [s.name, fmt(s.values[i], format)]))
          }}
          onMouseLeave={() => {
            setHover(null)
            r.hideTip()
          }}
        >
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={padL} x2={size.w} y1={8 + h - t * h} y2={8 + h - t * h} stroke="#EDEBE9" />
              <text x={padL - 6} y={12 + h - t * h} textAnchor="end" fontSize={10} fill="#605E5C">{fmt(max * t, format === 'dzd' ? 'num' : format)}</text>
            </g>
          ))}
          {series.map((s, k) => {
            const pts = s.values.map((v, i) => (v === null ? null : ([px(i), py(v)] as const))).filter(Boolean) as (readonly [number, number])[]
            if (!pts.length) return null
            const d = `M${pts.map((p) => p.join(' ')).join('L')}`
            return (
              <g key={s.name}>
                {area && <path d={`${d}L${pts[pts.length - 1][0]} ${8 + h}L${pts[0][0]} ${8 + h}Z`} fill={pal[k % pal.length]} opacity={0.16} />}
                <path d={d} fill="none" stroke={pal[k % pal.length]} strokeWidth={2} />
              </g>
            )
          })}
          {hover !== null && <line x1={px(hover)} x2={px(hover)} y1={8} y2={8 + h} stroke="#605E5C" strokeDasharray="3 3" />}
          {hover !== null && series.map((s, k) => (s.values[hover] === null ? null : <circle key={k} cx={px(hover)} cy={py(s.values[hover]!)} r={3.5} fill="#fff" stroke={pal[k % pal.length]} strokeWidth={2} />))}
          {x.map((t, i) =>
            i % every === 0 ? (
              <text key={i} x={px(i)} y={size.h - 6} textAnchor="middle" fontSize={10} fill="#605E5C">
                {xLabel(t)}
              </text>
            ) : null,
          )}
        </svg>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- donut

export function Donut({ items, format = 'num', selected, onPoint, colors }: { items: { key: string; label: string; value: number; color?: string }[]; format?: Fmt; selected?: string | null; onPoint?: (key: string) => void; colors?: string[] }) {
  const r = useReport()
  const pal = colors ?? r.palette
  const total = items.reduce((a, i) => a + i.value, 0)
  let a0 = -Math.PI / 2
  return (
    <div className="flex h-full items-center gap-3" dir="ltr">
      <svg viewBox="0 0 120 120" className="h-full max-h-48 min-w-0 flex-1" role="img" aria-label={`Donut chart, total ${fmt(total, format)}`}>
        {total === 0 && <circle cx={60} cy={60} r={42} fill="none" stroke="#EDEBE9" strokeWidth={22} />}
        {items.map((it, i) => {
          if (!it.value) return null
          const a1 = a0 + (it.value / total) * Math.PI * 2
          const large = a1 - a0 > Math.PI ? 1 : 0
          const p = (a: number, rad: number) => `${60 + rad * Math.cos(a)} ${60 + rad * Math.sin(a)}`
          const d = `M${p(a0, 53)}A53 53 0 ${large} 1 ${p(a1, 53)}L${p(a1, 31)}A31 31 0 ${large} 0 ${p(a0, 31)}Z`
          a0 = a1
          return (
            <path
              key={it.key}
              d={items.filter((x) => x.value).length === 1 ? 'M60 7A53 53 0 1 1 59.99 7L59.99 29A31 31 0 1 0 60 29Z' : d}
              fill={it.color ?? pal[i % pal.length]}
              opacity={selected && selected !== it.key ? 0.35 : 1}
              className={onPoint ? 'cursor-pointer' : undefined}
              onClick={() => onPoint?.(it.key)}
              onMouseMove={(e) => r.showTip(e, it.label, [['Value', fmt(it.value, format)], ['Share', fmt(it.value / total, 'pct')]])}
              onMouseLeave={r.hideTip}
            />
          )
        })}
        <text x={60} y={64} textAnchor="middle" fontSize={13} fontWeight={600} fill="#252423">{fmt(total, format)}</text>
      </svg>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {items.map((it, i) => (
          <li key={it.key}>
            <button type="button" onClick={() => onPoint?.(it.key)} className={cx('flex items-center gap-1.5 text-start text-[#252423]', selected && selected !== it.key && 'opacity-40')}>
              <span className="size-2 shrink-0 rounded-full" style={{ background: it.color ?? pal[i % pal.length] }} />
              <span className="truncate">{it.label}</span>
              <span className="text-[#605E5C] tabular">{total ? `${Math.round((it.value / total) * 100)}%` : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- table and matrix

export interface Col<T> {
  key: string
  header: string
  value: (r: T) => number | string | null | undefined
  format?: Fmt
  bar?: boolean
  heat?: boolean
  color?: (r: T) => string | undefined
}

export function Table<T>({ rows, columns, rowKey, selected, onRow, total }: { rows: T[]; columns: Col<T>[]; rowKey: (r: T) => string; selected?: string | null; onRow?: (r: T) => void; total?: (string | number | null)[] }) {
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 } | null>(null)
  const r = useReport()
  const sorted = useMemo(() => {
    if (!sort) return rows
    const c = columns.find((x) => x.key === sort.k)!
    return [...rows].sort((a, b) => {
      const x = c.value(a) ?? -Infinity
      const y = c.value(b) ?? -Infinity
      return (x > y ? 1 : x < y ? -1 : 0) * sort.d
    })
  }, [rows, sort, columns])
  const maxes = columns.map((c) => (c.bar || c.heat ? Math.max(1e-9, ...rows.map((x) => Number(c.value(x)) || 0)) : 1))
  return (
    <div className="scroll-thin h-full overflow-auto">
      <table className="w-full border-collapse text-[11px] text-[#252423]">
        <thead className="sticky top-0 z-[1] bg-white">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cx('border-b border-[#C8C6C4] px-2 py-1.5 font-semibold whitespace-nowrap', c.format ? 'text-end' : 'text-start')}>
                <button type="button" className="hover:underline" onClick={() => setSort((s) => (s?.k === c.key ? { k: c.key, d: s.d === 1 ? -1 : 1 } : { k: c.key, d: -1 }))}>
                  {c.header}
                  {sort?.k === c.key ? (sort.d === 1 ? ' ▲' : ' ▼') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const k = rowKey(row)
            return (
              <tr key={k} onClick={onRow ? () => onRow(row) : undefined} className={cx('odd:bg-[#FAF9F8]', onRow && 'cursor-pointer hover:bg-[#EDEBE9]', selected && selected !== k && 'opacity-45', selected === k && 'bg-[#DEECF9]')}>
                {columns.map((c, i) => {
                  const v = c.value(row)
                  const n = Number(v) || 0
                  return (
                    <td key={c.key} className={cx('relative px-2 py-1 whitespace-nowrap', c.format && 'text-end tabular')} style={c.heat ? { background: `rgba(17,141,255,${0.08 + (n / maxes[i]) * 0.5})` } : c.color?.(row) ? { color: c.color(row) } : undefined}>
                      {c.bar && <span className="absolute inset-y-1 start-0 rounded-e-sm" style={{ width: `${(n / maxes[i]) * 100}%`, background: `${r.palette[0]}33` }} />}
                      <span className="relative">{c.format ? fmt(typeof v === 'number' ? v : null, c.format) : (v ?? '')}</span>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
        {total && (
          <tfoot className="sticky bottom-0 bg-white">
            <tr className="font-semibold">
              {total.map((v, i) => (
                <td key={i} className={cx('border-t border-[#C8C6C4] px-2 py-1', columns[i]?.format && 'text-end tabular')}>
                  {typeof v === 'number' ? fmt(v, columns[i]?.format) : v}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {!rows.length && <div className="p-4 text-center text-[12px] text-[#605E5C]">No data for the current filters.</div>}
    </div>
  )
}

export interface MatrixNode {
  key: string
  label: string
  values: (number | null)[]
  children?: MatrixNode[]
}

/** Matrix visual with expandable row hierarchy (+ and − like Power BI) and a background colour scale. */
export function Matrix({ nodes, headers, formats, total, onRow }: { nodes: MatrixNode[]; headers: string[]; formats: Fmt[]; total?: (number | null)[]; onRow?: (key: string, depth: number) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const max = headers.map((_, i) => Math.max(1e-9, ...nodes.flatMap((n) => [n.values[i] ?? 0, ...(n.children ?? []).map((c) => c.values[i] ?? 0)])))
  const rows: { n: MatrixNode; depth: number }[] = []
  for (const n of nodes) {
    rows.push({ n, depth: 0 })
    if (open.has(n.key)) for (const c of n.children ?? []) rows.push({ n: c, depth: 1 })
  }
  return (
    <div className="scroll-thin h-full overflow-auto">
      <table className="w-full border-collapse text-[11px] text-[#252423]">
        <thead className="sticky top-0 z-[1] bg-white">
          <tr>
            <th className="border-b border-[#C8C6C4] px-2 py-1.5 text-start font-semibold">
              <button type="button" className="me-1 text-[#605E5C] hover:text-[#252423]" title="Expand all down one level in the hierarchy" onClick={() => setOpen(open.size ? new Set() : new Set(nodes.map((n) => n.key)))}>
                {open.size ? <Minus size={10} /> : <Plus size={10} />}
              </button>
              Region / Wilaya
            </th>
            {headers.map((h) => (
              <th key={h} className="border-b border-[#C8C6C4] px-2 py-1.5 text-end font-semibold whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ n, depth }) => (
            <tr key={`${depth}-${n.key}`} className={cx(depth === 0 ? 'font-semibold' : 'text-[#323130]', onRow && 'cursor-pointer hover:bg-[#F3F2F1]')} onClick={() => onRow?.(n.key, depth)}>
              <td className="px-2 py-1 whitespace-nowrap" style={{ paddingInlineStart: 8 + depth * 18 }}>
                {depth === 0 && n.children?.length ? (
                  <button
                    type="button"
                    aria-label={open.has(n.key) ? 'Collapse' : 'Expand'}
                    className="me-1 inline-flex size-3.5 items-center justify-center border border-[#8A8886] text-[#605E5C]"
                    onClick={(e) => {
                      e.stopPropagation()
                      const next = new Set(open)
                      if (next.has(n.key)) next.delete(n.key)
                      else next.add(n.key)
                      setOpen(next)
                    }}
                  >
                    {open.has(n.key) ? <Minus size={8} /> : <Plus size={8} />}
                  </button>
                ) : null}
                {n.label}
              </td>
              {n.values.map((v, i) => (
                <td key={i} className="px-2 py-1 text-end tabular" style={{ background: v !== null && depth === 1 ? `rgba(17,141,255,${0.06 + ((v ?? 0) / max[i]) * 0.4})` : undefined }}>
                  {fmt(v, formats[i])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot className="sticky bottom-0 bg-white">
            <tr className="font-semibold">
              <td className="border-t border-[#C8C6C4] px-2 py-1">Total</td>
              {total.map((v, i) => (
                <td key={i} className="border-t border-[#C8C6C4] px-2 py-1 text-end tabular">{fmt(v, formats[i])}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- map

/** Filled map plus bubbles on wilaya capitals. Clicking cross-filters; the context menu drills through. */
export function MapVisual({ values, format = 'num', selected, onPoint, onContext, north = true }: { values: Map<number, number>; format?: Fmt; selected?: number | null; onPoint?: (code: number) => void; onContext?: (code: number, e: React.MouseEvent) => void; north?: boolean }) {
  const r = useReport()
  const [nv, setNv] = useState(north)
  const max = Math.max(1, ...values.values())
  const parentOf = (code: number) => WILAYAS.find((w) => w.code === code)?.parentCode ?? code
  const fill = new Map<number, number>()
  for (const [code, v] of values) fill.set(parentOf(code), (fill.get(parentOf(code)) ?? 0) + v)
  const fmax = Math.max(1, ...fill.values())
  const vb = nv ? '0 0 1000 230' : `0 0 1000 ${MAP_VIEW.height}`
  return (
    <div className="relative h-full" dir="ltr">
      <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" className="h-full w-full" role="img" aria-label="Map of Algeria by wilaya">
        <path d={ALGERIA_PATH} fill="#F3F2F1" stroke="#C8C6C4" strokeWidth={nv ? 1 : 1.5} />
        {Object.entries(WILAYA_PATHS).map(([code, d]) => {
          const v = fill.get(Number(code)) ?? 0
          return <path key={code} d={d} fill={v ? r.palette[0] : '#FAF9F8'} fillOpacity={v ? 0.12 + (v / fmax) * 0.5 : 1} stroke="#FFFFFF" strokeWidth={nv ? 1 : 1.5} />
        })}
        {WILAYAS.map((w) => {
          const v = values.get(w.code)
          if (!v) return null
          const [x, y] = project(w.longitude, w.latitude)
          const rad = (nv ? 5 : 8) + Math.sqrt(v / max) * (nv ? 16 : 30)
          return (
            <circle
              key={w.code}
              cx={x}
              cy={y}
              r={rad}
              fill={r.palette[1]}
              fillOpacity={selected && selected !== w.code ? 0.18 : 0.62}
              stroke="#fff"
              strokeWidth={1}
              className="cursor-pointer"
              onClick={() => onPoint?.(w.code)}
              onContextMenu={onContext ? (e) => onContext(w.code, e) : undefined}
              onMouseMove={(e) => r.showTip(e, `${w.name} (${w.code})`, [['Value', fmt(v, format)]], 'Right-click to drill through or open the 3D map')}
              onMouseLeave={r.hideTip}
            />
          )
        })}
      </svg>
      <button type="button" onClick={() => setNv(!nv)} className="absolute end-1 bottom-1 rounded border border-[#C8C6C4] bg-white px-2 py-0.5 text-[11px] text-[#252423] hover:bg-[#F3F2F1]">
        {nv ? 'Show all of Algeria' : 'Zoom to the north'}
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- funnel, scatter, timeline

export function Funnel({ stages, format = 'int', onPoint, selected }: { stages: { key: string; label: string; value: number }[]; format?: Fmt; onPoint?: (key: string) => void; selected?: string | null }) {
  const r = useReport()
  const max = Math.max(1, ...stages.map((s) => s.value))
  return (
    <div className="flex h-full flex-col justify-center gap-1">
      {stages.map((s) => (
        <button key={s.key} type="button" onClick={() => onPoint?.(s.key)} className={cx('grid grid-cols-[7.5rem_1fr] items-center gap-2 text-start', selected && selected !== s.key && 'opacity-40')} onMouseMove={(e) => r.showTip(e, s.label, [['Declarations', fmt(s.value, format)]])} onMouseLeave={r.hideTip}>
          <span className="truncate text-[11px] text-[#252423]">{s.label}</span>
          <span className="flex justify-center">
            <span className="flex h-5 items-center justify-center text-[11px] font-semibold text-white" style={{ width: `${Math.max(6, (s.value / max) * 100)}%`, background: r.palette[0] }}>
              {fmt(s.value, format)}
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}

export function Scatter({ points, xFmt, yFmt, xLabel, yLabel }: { points: { key: string; x: number; y: number; label: string; group: number }[]; xFmt: Fmt; yFmt: Fmt; xLabel: string; yLabel: string }) {
  const r = useReport()
  const [ref, size] = useSize<HTMLDivElement>()
  const padL = 46
  const padB = 26
  const xm = niceMax(Math.max(1, ...points.map((p) => p.x)))
  const ym = niceMax(Math.max(1, ...points.map((p) => p.y)))
  const w = size.w - padL - 8
  const h = size.h - padB - 8
  return (
    <div ref={ref} className="h-full" dir="ltr">
      <svg width={size.w} height={size.h} role="img" aria-label={`Scatter chart of ${yLabel} against ${xLabel}`}>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={size.w} y1={8 + h - t * h} y2={8 + h - t * h} stroke="#EDEBE9" />
            <text x={padL - 6} y={12 + h - t * h} textAnchor="end" fontSize={10} fill="#605E5C">{fmt(ym * t, yFmt)}</text>
            <text x={padL + t * w} y={size.h - 6} textAnchor="middle" fontSize={10} fill="#605E5C">{fmt(xm * t, xFmt)}</text>
          </g>
        ))}
        {points.map((p) => (
          <circle key={p.key} cx={padL + (p.x / xm) * w} cy={8 + h - (p.y / ym) * h} r={4.5} fill={r.palette[p.group % r.palette.length]} fillOpacity={0.75} onMouseMove={(e) => r.showTip(e, p.label, [[xLabel, fmt(p.x, xFmt)], [yLabel, fmt(p.y, yFmt)]])} onMouseLeave={r.hideTip} />
        ))}
      </svg>
    </div>
  )
}

/** Gantt style timeline for vessel calls: at sea, waiting, alongside. */
export function TimelineChart({ rows, from, to }: { rows: { key: string; label: string; segments: { from: number; to: number; kind: number; label: string }[] }[]; from: number; to: number }) {
  const r = useReport()
  const [ref, size] = useSize<HTMLDivElement>()
  const labelW = 130
  const w = size.w - labelW - 6
  const rowH = 24
  const x = (t: number) => labelW + ((Math.max(from, Math.min(to, t)) - from) / Math.max(1, to - from)) * w
  return (
    <div ref={ref} className="scroll-thin h-full overflow-y-auto" dir="ltr">
      <svg width={size.w} height={Math.max(size.h - 2, rows.length * rowH + 18)} role="img" aria-label="Vessel call timeline">
        {rows.map((row, i) => (
          <g key={row.key}>
            <text x={labelW - 6} y={i * rowH + 16} textAnchor="end" fontSize={11} fill="#252423">{row.label}</text>
            {row.segments.map((s, k) => (
              <rect key={k} x={x(s.from)} y={i * rowH + 5} width={Math.max(2, x(s.to) - x(s.from))} height={14} rx={2} fill={r.palette[s.kind % r.palette.length]} onMouseMove={(e) => r.showTip(e, row.label, [[s.label, `${formatClock(s.from).replace('Day ', 'D')} → ${formatClock(s.to).replace('Day ', 'D')}`]])} onMouseLeave={r.hideTip} />
            ))}
          </g>
        ))}
        <text x={labelW} y={rows.length * rowH + 14} fontSize={10} fill="#605E5C">{formatClock(from).replace('Day ', 'D')}</text>
        <text x={size.w - 6} y={rows.length * rowH + 14} textAnchor="end" fontSize={10} fill="#605E5C">{formatClock(to).replace('Day ', 'D')}</text>
      </svg>
    </div>
  )
}

// ---------------------------------------------------------------- slicers

export function TileSlicer({ options, value, onChange }: { options: { key: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex h-full flex-wrap content-start gap-1">
      {options.map((o) => {
        const on = value.includes(o.key)
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={(e) => onChange(e.ctrlKey || e.metaKey ? (on ? value.filter((v) => v !== o.key) : [...value, o.key]) : on && value.length === 1 ? [] : [o.key])} className={cx('rounded-[2px] border px-2.5 py-1 text-[12px] transition-colors', on ? 'border-[#118DFF] bg-[#118DFF] text-white' : 'border-[#C8C6C4] bg-white text-[#252423] hover:bg-[#F3F2F1]')}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** "Between" date slicer with two handles on the simulation clock. */
export function DateSlicer({ min, max, from, to, onChange }: { min: number; max: number; from: number | null; to: number | null; onChange: (from: number | null, to: number | null) => void }) {
  const f = from ?? min
  const t = to ?? max
  const step = 3600
  return (
    <div className="flex h-full flex-col justify-center gap-2 text-[11px] text-[#252423]" dir="ltr">
      <div className="flex justify-between gap-2">
        <span className="rounded-[2px] border border-[#C8C6C4] px-2 py-0.5 tabular">{formatClock(f).replace('Day ', 'D')}</span>
        <span className="rounded-[2px] border border-[#C8C6C4] px-2 py-0.5 tabular">{formatClock(t).replace('Day ', 'D')}</span>
      </div>
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-2 h-1 rounded bg-[#E1DFDD]" />
        <div className="absolute top-2 h-1 rounded bg-[#118DFF]" style={{ left: `${((f - min) / Math.max(1, max - min)) * 100}%`, right: `${100 - ((t - min) / Math.max(1, max - min)) * 100}%` }} />
        <input aria-label="Start of period" type="range" min={min} max={max} step={step} value={f} onChange={(e) => onChange(Math.min(Number(e.target.value), t - step), to)} className="pbi-range absolute inset-0 w-full" />
        <input aria-label="End of period" type="range" min={min} max={max} step={step} value={t} onChange={(e) => { const v = Math.max(Number(e.target.value), f + step); onChange(from, v >= max - step ? null : v) }} className="pbi-range absolute inset-0 w-full" />
      </div>
    </div>
  )
}
