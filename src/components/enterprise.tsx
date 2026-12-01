import { CaretDown, CaretUp, CheckCircle, Circle, CircleDashed } from '@phosphor-icons/react'
import { useMemo, useState, type ReactNode } from 'react'
import type { Order, Shipment } from '../ops/model'
import { OPERATORS, type OperatorId } from '../ops/catalog'
import { formatClock } from '../sim/engine'
import { cx } from './ui'

export const ORDER_STATUS: Record<Order['status'], { label: string; color: string }> = {
  new: { label: 'New', color: '#8FB3FF' },
  backorder: { label: 'Backorder', color: '#E07A5F' },
  picking: { label: 'Picking', color: '#A07CF2' },
  packing: { label: 'Packing', color: '#C59CF5' },
  ready: { label: 'Ready to ship', color: '#38C6D9' },
  assigned: { label: 'Truck assigned', color: '#D8B04A' },
  loading: { label: 'Loading', color: '#E6C060' },
  'in-transit': { label: 'In transit', color: '#46B565' },
  delivered: { label: 'Delivered', color: '#7FA88C' },
  cancelled: { label: 'Cancelled', color: '#6F747C' },
}

export const SHIP_STATUS: Record<Shipment['status'], { label: string; color: string }> = {
  planned: { label: 'Planned', color: '#38C6D9' },
  assigned: { label: 'Assigned', color: '#D8B04A' },
  loading: { label: 'Loading', color: '#E6C060' },
  'in-transit': { label: 'In transit', color: '#46B565' },
  delivered: { label: 'Delivered', color: '#7FA88C' },
}

export const TRUCK_STATUS: Record<string, { label: string; color: string }> = {
  available: { label: 'Available', color: '#7FA88C' },
  positioning: { label: 'Positioning', color: '#8FB3FF' },
  loading: { label: 'Loading', color: '#E6C060' },
  'in-transit': { label: 'In transit', color: '#46B565' },
  returning: { label: 'Returning', color: '#A3A7AE' },
}

export function Pill({ label, color, className }: { label: string; color: string; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', className)} style={{ background: `${color}1f`, color }}>
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  )
}

export function OrderPill({ status }: { status: Order['status'] }) {
  return <Pill {...ORDER_STATUS[status]} />
}

export function Kpi({ label, value, sub, tone, onClick }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'min-w-0 rounded-xl border border-white/5 bg-white/[0.03] p-3 text-start',
        onClick && 'transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/[0.06] active:scale-[0.99]',
      )}
    >
      <div className="truncate text-xs text-faint">{label}</div>
      <div className="mt-1 truncate font-mono text-xl text-fg tabular" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-xs text-muted">{sub}</div>}
    </Tag>
  )
}

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  sort?: (row: T) => number | string
  className?: string
  align?: 'right'
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  selectedKey,
  empty = 'No records match the current filters.',
  limit = 200,
  dense,
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string
  onRowClick?: (row: T) => void
  selectedKey?: string | null
  empty?: string
  limit?: number
  dense?: boolean
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find((c) => c.key === sort.key)
    if (!col?.sort) return rows
    return [...rows].sort((a, b) => {
      const x = col.sort!(a)
      const y = col.sort!(b)
      return (x > y ? 1 : x < y ? -1 : 0) * sort.dir
    })
  }, [rows, sort, columns])
  return (
    <div className="min-h-0 overflow-auto scroll-thin">
      <table className="w-full border-separate border-spacing-0 text-start text-sm">
        <thead className="sticky top-0 z-10 bg-surface-1">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx('border-b border-white/10 px-3 py-2 text-xs font-medium whitespace-nowrap text-faint', c.align === 'right' && 'text-end', c.className)}>
                {c.sort ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-fg"
                    onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))}
                  >
                    {c.header}
                    {sort?.key === c.key && (sort.dir === 1 ? <CaretUp size={10} /> : <CaretDown size={10} />)}
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((row) => {
            const key = rowKey(row)
            return (
              <tr
                key={key}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cx(onRowClick && 'cursor-pointer', selectedKey === key ? 'bg-accent/10' : onRowClick && 'hover:bg-white/[0.04]')}
                aria-selected={selectedKey === key}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cx('border-b border-white/5 px-3 whitespace-nowrap text-fg', dense ? 'py-1' : 'py-2', c.align === 'right' && 'text-end', c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      {!rows.length && <div className="p-6 text-center text-sm text-muted">{empty}</div>}
      {rows.length > limit && <div className="p-2 text-center text-xs text-faint">Showing {limit} of {rows.length}. Refine the filters to see more.</div>}
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto scroll-thin">
      {items.map((i) => (
        <button
          key={i.id}
          role="tab"
          type="button"
          aria-selected={value === i.id}
          onClick={() => onChange(i.id)}
          className={cx(
            'inline-flex items-center gap-2 rounded-lg px-3 py-1 text-sm font-medium whitespace-nowrap transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            value === i.id ? 'bg-white/10 text-fg' : 'text-muted hover:bg-white/5 hover:text-fg',
          )}
        >
          {i.label}
          {i.count !== undefined && <span className="rounded bg-white/10 px-1.5 font-mono text-xs text-muted">{i.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function FilterChips<T extends string>({ value, onChange, items }: { value: T | 'all'; onChange: (v: T | 'all') => void; items: { id: T; label: string; color?: string; count?: number }[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {[{ id: 'all' as const, label: 'All' }, ...items].map((i) => (
        <button
          key={i.id}
          type="button"
          aria-pressed={value === i.id}
          onClick={() => onChange(i.id as T | 'all')}
          className={cx(
            'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]',
            value === i.id ? 'border-white/25 bg-white/10 text-fg' : 'border-white/5 text-muted hover:text-fg',
          )}
        >
          {'color' in i && i.color && <span className="size-1.5 rounded-full" style={{ background: i.color }} />}
          {i.label}
          {'count' in i && i.count !== undefined && <span className="font-mono text-faint">{i.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="h-9 w-full min-w-0 rounded-lg border border-white/10 bg-surface-2 px-3 text-sm text-fg placeholder:text-faint hover:border-white/20 sm:w-64"
    />
  )
}

export function Progress({ value, color = '#46B565' }: { value: number; color?: string }) {
  return (
    <span className="block h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
      <span className="block h-full origin-left rtl:origin-right rounded-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: `scaleX(${Math.max(0, Math.min(1, value))})`, background: color }} />
    </span>
  )
}

const FLOW: { key: string; label: string; system: string; statuses: Order['status'][] }[] = [
  { key: 'erp', label: 'Order registered', system: 'ERP', statuses: ['new', 'backorder'] },
  { key: 'pick', label: 'Picking', system: 'WMS', statuses: ['picking'] },
  { key: 'pack', label: 'Packing', system: 'WMS', statuses: ['packing'] },
  { key: 'plan', label: 'Transport planned', system: 'TMS', statuses: ['ready'] },
  { key: 'load', label: 'Truck and loading', system: 'TMS', statuses: ['assigned', 'loading'] },
  { key: 'transit', label: 'In transit', system: 'TMS', statuses: ['in-transit'] },
  { key: 'done', label: 'Delivered', system: 'ERP', statuses: ['delivered'] },
]

export function orderProgress(o: Order) {
  if (o.status === 'cancelled') return 0
  const i = FLOW.findIndex((f) => f.statuses.includes(o.status))
  return i < 0 ? 0 : i / (FLOW.length - 1)
}

/** Document flow across ERP, WMS and TMS, in the style of an ERP document chain. */
export function DocumentFlow({ order, onStage, compact }: { order: Order; onStage?: (system: string) => void; compact?: boolean }) {
  const current = FLOW.findIndex((f) => f.statuses.includes(order.status))
  return (
    <ol className={cx('flex', compact ? 'gap-1' : 'gap-2', 'overflow-x-auto scroll-thin')} aria-label="Document flow">
      {FLOW.map((f, i) => {
        const done = order.status === 'delivered' || i < current
        const active = i === current && order.status !== 'delivered'
        return (
          <li key={f.key} className="min-w-[5.5rem] flex-1">
            <button
              type="button"
              disabled={!onStage}
              onClick={() => onStage?.(f.system)}
              className={cx('flex w-full min-w-[5.5rem] flex-col gap-1 rounded-lg border p-2 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', active ? 'border-accent/50 bg-accent/10' : 'border-white/5', onStage && 'hover:bg-white/5')}
            >
              <span className="flex items-center gap-1 text-xs text-faint">
                {done ? <CheckCircle size={12} weight="fill" className="text-accent" /> : active ? <CircleDashed size={12} className="animate-spin text-accent [animation-duration:3s]" /> : <Circle size={12} />}
                {f.system}
              </span>
              <span className={cx('truncate text-xs', done || active ? 'text-fg' : 'text-muted')}>{f.label}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

export function Timeline({ items }: { items: { at: number; title: string; body?: string; tag?: string }[] }) {
  return (
    <ol className="space-y-3">
      {items.map((i, n) => (
        <li key={n} className="grid grid-cols-[5.5rem_1fr] gap-3">
          <span className="font-mono text-xs text-faint tabular">{formatClock(i.at).replace('Day ', 'D')}</span>
          <div className="min-w-0 border-s border-white/10 ps-3">
            <div className="flex items-center gap-2 text-sm text-fg">
              {i.tag && <span className="rounded bg-white/10 px-1.5 font-mono text-xs text-muted">{i.tag}</span>}
              {i.title}
            </div>
            {i.body && <div className="text-xs text-muted">{i.body}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('flex shrink-0 flex-col gap-3 rounded-2xl border border-white/5 bg-white/[0.02] p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Horizontal bar list used by dashboards. */
export function Bars({ rows, format = (n: number) => n.toLocaleString('en-US'), max }: { rows: { label: string; value: number; color?: string; onClick?: () => void }[]; format?: (n: number) => string; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <button key={r.label} type="button" disabled={!r.onClick} onClick={r.onClick} className={cx('grid w-full grid-cols-[8rem_1fr_4.5rem] items-center gap-2 text-start', r.onClick && 'hover:opacity-80')}>
          <span className="truncate text-xs text-muted">{r.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-white/5">
            <span className="block h-full origin-left rtl:origin-right rounded-full" style={{ transform: `scaleX(${r.value / top})`, background: r.color ?? '#46B565' }} />
          </span>
          <span className="text-end font-mono text-xs text-fg tabular">{format(r.value)}</span>
        </button>
      ))}
    </div>
  )
}

export function SimNotice({ className }: { className?: string }) {
  return (
    <p className={cx('rounded-xl border border-simulation/20 bg-simulation/5 px-3 py-2 text-xs text-muted', className)}>
      Simulated operational data for an educational project. Interfaces are original designs inspired by common ERP, WMS and TMS patterns; they are not Cevital’s internal systems and do not imply that Cevital uses any particular software.
    </p>
  )
}

/** Logistics operator or carrier tag, in the operator's colour. */
export function OperatorBadge({ id, className }: { id: OperatorId | null | undefined; className?: string }) {
  if (!id) return <span className="text-xs text-faint">—</span>
  const o = OPERATORS[id]
  return (
    <span translate="no" className={cx('inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap', className)} style={{ background: id === 'NUMILOG' ? '#293D94' : `${o.color}33`, color: id === 'NUMILOG' ? '#fff' : o.color }} title={o.name}>
      {id === 'NUMILOG' ? 'NUMILOG' : id === 'PARTNER' ? 'PARTNER' : 'CEVITAL'}
    </span>
  )
}
