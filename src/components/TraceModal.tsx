import { CheckCircle, CircleDashed, MagnifyingGlass, TreeStructure } from '@phosphor-icons/react'
import { useState } from 'react'
import { useModel } from '../ops/model'
import { openDeclaration, openOrder, openShipment, openSite, openTruck, openVessel } from '../ops/nav'
import { buildTrace, type TraceNode } from '../ops/trace'
import { formatClock } from '../sim/engine'
import { useApp } from '../store'
import { Modal } from './Modal'
import { cx } from './ui'

const COLOR: Record<TraceNode['system'], string> = { MAR: '#4C8DFF', CUS: '#D8B04A', ERP: '#8FB3FF', WMS: '#A07CF2', TMS: '#46B565' }

function open(n: TraceNode) {
  useApp.getState().set({ trace: null })
  const o = n.open
  if (o.type === 'vessel') openVessel(o.id)
  else if (o.type === 'declaration') openDeclaration(o.id)
  else if (o.type === 'manifest') openDeclaration(undefined, o.id)
  else if (o.type === 'order') openOrder(o.id)
  else if (o.type === 'shipment') openShipment(o.id)
  else if (o.type === 'truck') openTruck(o.id)
  else openSite(o.id)
}

/** One reference followed through maritime, ALCES, ERP, WMS and TMS. */
export function TraceModal() {
  const m = useModel()
  const initial = useApp((s) => s.trace) ?? ''
  const [q, setQ] = useState(initial)
  const nodes = buildTrace(m, q)
  const examples = [m.declarations.find((d) => d.containers.length && d.orderIds.length)?.id, m.orders.find((o) => o.kind === 'sales' && o.status === 'in-transit')?.id, m.shipments[0]?.id].filter(Boolean) as string[]
  return (
    <Modal title="Shipment traceability" onClose={() => useApp.getState().set({ trace: null })}>
      <div className="space-y-3">
        <p className="text-sm text-muted">Enter any reference: order (SO, TO, IM, EX), shipment (SH), declaration (DED), manifest, bill of lading, container, truck, plate or voyage. The chain links every system that handled it.</p>
        <label className="relative block">
          <MagnifyingGlass size={16} className="absolute start-3 top-2.5 text-faint" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Reference" aria-label="Reference to trace" className="h-10 w-full rounded-lg border border-white/10 bg-surface-2 ps-9 pe-3 font-mono text-sm text-fg" />
        </label>
        {examples.length > 0 && (
          <div className="flex flex-wrap gap-1 text-xs text-faint">
            Try:
            {examples.map((e) => (
              <button key={e} type="button" onClick={() => setQ(e)} className="rounded bg-white/5 px-1.5 font-mono text-muted hover:text-fg">{e}</button>
            ))}
          </div>
        )}
        {q.trim() && !nodes.length && <p className="text-sm text-muted">No record found for this reference.</p>}
        <ol className="space-y-1.5">
          {nodes.map((n, i) => (
            <li key={`${n.kind}-${n.ref}-${i}`} className="grid grid-cols-[1.25rem_1fr] gap-2">
              <span className="flex flex-col items-center">
                {n.done ? <CheckCircle size={18} weight="fill" style={{ color: COLOR[n.system] }} /> : <CircleDashed size={18} style={{ color: COLOR[n.system] }} />}
                {i < nodes.length - 1 && <span className="mt-1 w-px flex-1 bg-white/10" />}
              </span>
              <button type="button" onClick={() => open(n)} className={cx('min-w-0 rounded-lg border border-white/5 p-2 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/5', !n.done && 'opacity-90')}>
                <span className="flex items-center gap-2 text-xs">
                  <span className="rounded px-1.5 font-mono" style={{ background: `${COLOR[n.system]}22`, color: COLOR[n.system] }}>{n.system}</span>
                  <span className="text-faint">{n.kind}</span>
                  <span className="font-mono text-muted">{n.ref}</span>
                  {n.at && <span className="ms-auto font-mono text-faint">{formatClock(n.at).replace('Day ', 'D')}</span>}
                </span>
                <span className="block truncate text-sm text-fg">{n.title}</span>
                <span className="block truncate text-xs text-muted">{n.detail}</span>
              </button>
            </li>
          ))}
        </ol>
        {nodes.length > 0 && (
          <p className="flex items-center gap-1 text-xs text-faint">
            <TreeStructure size={12} /> Select a step to open it in its system. Simulated records.
          </p>
        )}
      </div>
    </Modal>
  )
}
