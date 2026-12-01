import { Crosshair, Factory, Package, Plus } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { CUSTOMERS, OPERATORS, PRODUCTS, PRODUCT_BY_SKU, RAW_MATERIALS, SALES_PRODUCTS, SITES, SITE_BY_ID } from '../../ops/catalog'
import { placeCode } from '../../ops/places'
import { OperatorBadge } from '../../components/enterprise'
import { allocate, availableAt, createOrder, runProductionNow, useModel, useOps, type Bin, type Task } from '../../ops/model'
import { openOrder, openShipment, openVessel } from '../../ops/nav'
import { destinationLabel, siteKpis } from '../../ops/selectors'
import { formatClock } from '../../sim/engine'
import { haversine } from '../../sim/geo'
import { nodePoint } from '../../data/nodes'
import { useApp } from '../../store'
import { DataTable, FilterChips, Kpi, OrderPill, Pill, Progress, Section, SimNotice } from '../../components/enterprise'
import { Button, SourceLink, cx } from '../../components/ui'
import { TwinScene, type ColorMode } from './twinScene'

type WmsView = ReturnType<typeof useApp.getState>['wmsView']
const VIEWS: { id: WmsView; label: string }[] = [
  { id: 'overview', label: 'Warehouse overview' },
  { id: 'inbound', label: 'Inbound and putaway' },
  { id: 'outbound', label: 'Outbound and picking' },
  { id: 'tasks', label: 'Warehouse tasks' },
  { id: 'bins', label: 'Storage bins' },
  { id: 'stock', label: 'Stock' },
  { id: 'resources', label: 'Resources and docks' },
]
const time = (t: number) => formatClock(t).replace('Day ', 'D')

export function WmsWorkspace() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const setCtx = useApp((s) => s.setCtx)
  const view = useApp((s) => s.wmsView)
  const set = useApp((s) => s.set)
  const site = SITE_BY_ID[ctx.site ?? ''] ?? SITES[1]
  const k = siteKpis(m, site.id)
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<TwinScene | null>(null)
  const [mode, setMode] = useState<ColorMode>('product')
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null)
  const [webgl, setWebgl] = useState(true)

  useEffect(() => {
    if (!host.current) return
    let s: TwinScene
    try {
      s = new TwinScene(host.current)
    } catch {
      setWebgl(false)
      return
    }
    s.versionSource = () => useOps.getState().version
    s.onSelect = (id) => useApp.getState().setCtx({ binId: id ?? undefined })
    s.onHover = (id, x, y) => setTip(id ? { id, x, y } : null)
    scene.current = s
    return () => {
      s.dispose()
      scene.current = null
    }
  }, [])
  useEffect(() => {
    scene.current?.setSite(site.id)
  }, [site.id])
  useEffect(() => {
    if (scene.current) {
      scene.current.colorMode = mode
      scene.current.selectedBin = ctx.binId ?? null
      scene.current.refresh()
    }
  }, [mode, ctx.binId])

  const selectBin = (id: string) => {
    setCtx({ binId: id })
    scene.current?.focusBin(id)
  }
  const bin = m.bins.find((b) => b.id === ctx.binId && b.site === site.id)
  const tipBin = tip ? m.bins.find((b) => b.id === tip.id) : null

  return (
    <div className="pointer-events-auto scroll-thin flex h-full min-h-0 flex-col gap-3 max-lg:overflow-y-auto rounded-2xl border border-white/5 bg-surface-1 p-3 lg:overflow-hidden">
      <div className="flex flex-wrap items-center gap-2">
        <div className="me-2">
          <div className="text-xs text-faint">WMS · Warehouse monitor</div>
          <h1 className="text-xl font-semibold text-fg">{site.name}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-faint">
            <span>Owner: <span className="text-muted">{site.owner}</span></span>
            <span>· Operated by</span>
            <OperatorBadge id={site.operator} />
            <span className={site.operatorBasis === 'official' ? 'text-official' : 'text-simulation'}>{site.operatorBasis === 'official' ? 'documented' : 'assumption'}</span>
          </div>
        </div>
        <div role="tablist" aria-label="Warehouse" className="scroll-thin flex gap-1 overflow-x-auto">
          {SITES.map((s) => (
            <button
              key={s.id}
              role="tab"
              type="button"
              aria-selected={s.id === site.id}
              title={s.name}
              onClick={() => setCtx({ site: s.id, binId: undefined })}
              className={cx('rounded-lg px-2 py-1 font-mono text-sm transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', s.id === site.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5 hover:text-fg')}
            >
              {s.code}
            </button>
          ))}
        </div>
        {site.officialRef && (
          <div className="ms-auto flex items-center gap-2 rounded-lg border border-white/5 px-3 py-1 text-xs text-muted">
            <span className="text-faint">Real site:</span> {site.officialRef.text} <SourceLink id={site.officialRef.sourceId} compact />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-9">
        <Kpi label="Modelled capacity" value={k.capacity} sub="pallet positions" />
        <Kpi label="Occupied" value={k.occupied} sub={`${k.reserved} reserved for picks`} />
        <Kpi label="Available" value={k.free} sub={`${k.incoming} awaiting putaway`} />
        <Kpi label="Utilisation" value={`${Math.round(k.utilization * 100)}%`} tone={k.utilization > 0.9 ? '#E07A5F' : undefined} />
        <Kpi label="Stored products" value={k.cases.toLocaleString('en-US')} sub="cases" />
        <Kpi label="Incoming goods" value={k.receiving + k.openPutaway - Math.min(k.receiving, k.openPutaway)} sub={`${k.openPutaway} putaway tasks`} onClick={() => set({ wmsView: 'inbound' })} />
        <Kpi label="Outgoing goods" value={k.openPicks + k.dispatch} sub={`${k.dispatch} staged at dispatch`} onClick={() => set({ wmsView: 'outbound' })} />
        <Kpi label="Pending orders" value={k.pendingOrders} onClick={() => set({ wmsView: 'outbound' })} />
        <Kpi label="Tasks, last 24 h" value={k.doneTasks} sub={`${k.activeTasks} in progress`} onClick={() => set({ wmsView: 'tasks' })} />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[12rem_minmax(0,1fr)_26rem]">
        <nav aria-label="Warehouse monitor" className="scroll-thin flex gap-1 overflow-x-auto lg:flex-col lg:overflow-y-auto">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => set({ wmsView: v.id })}
              aria-current={view === v.id ? 'page' : undefined}
              className={cx('shrink-0 rounded-lg px-3 py-2 text-start text-sm transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', view === v.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5 hover:text-fg')}
            >
              {v.label}
            </button>
          ))}
        </nav>

        <div className="flex flex-col gap-2 lg:min-h-0">
          <div className="relative h-[22rem] min-h-[22rem] shrink-0 overflow-hidden rounded-xl border border-white/5 bg-black md:h-auto md:flex-1 md:shrink">
            <div ref={host} className="absolute inset-0" aria-label={`3D digital twin of ${site.name}`} role="img" />
            {!webgl && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted">WebGL is unavailable, so the 3D warehouse cannot be shown. All WMS lists keep working.</div>}
            <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
              <div className="glass pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl p-1">
                {(['product', 'status', 'age'] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={mode === c} onClick={() => setMode(c)} className={cx('rounded-lg px-2 py-1 text-xs capitalize', mode === c ? 'bg-white/15 text-fg' : 'text-muted hover:text-fg')}>
                    {c === 'age' ? 'Stock age' : c}
                  </button>
                ))}
                <span className="mx-1 h-4 w-px bg-white/10" />
                {(['overview', 'docks', 'aisle', ...(site.coldRacks ? ['cold'] : [])] as const).map((p) => (
                  <button key={p} type="button" onClick={() => scene.current?.preset(p as 'overview')} className="rounded-lg px-2 py-1 text-xs text-muted capitalize hover:text-fg">
                    {p === 'cold' ? 'Cold room' : p}
                  </button>
                ))}
              </div>
              <div className="glass pointer-events-auto flex gap-1 rounded-xl p-1">
                {site.kind === 'production' && (
                  <Button size="sm" variant="secondary" onClick={() => { runProductionNow(); useApp.getState().toast('Production batch staged at receiving; forklifts will put it away.') }}>
                    <Factory size={14} /> Production batch
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => simulateOrder(site.id)}>
                  <Plus size={14} /> Simulate order
                </Button>
              </div>
            </div>
            <Legend mode={mode} className="hidden md:flex md:absolute md:bottom-2 md:start-2 md:max-w-[calc(100%-1rem)]" />
            {tip && tipBin && (
              <div className="pointer-events-none absolute z-10 rounded-lg border border-white/10 bg-surface-1/95 px-3 py-2 text-xs shadow-xl" style={{ left: tip.x + 14, top: tip.y + 14 }}>
                <div className="font-mono text-sm text-fg">{tipBin.id}</div>
                <div className="text-muted">{tipBin.sku ? `${PRODUCT_BY_SKU[tipBin.sku].name} · ${tipBin.cases} cases` : 'Empty bin'}</div>
                <div className="text-faint">{binStateLabel(tipBin)}</div>
              </div>
            )}
          </div>
          <Legend mode={mode} className="md:hidden" />
        </div>

        <aside className="scroll-thin flex min-h-0 flex-col gap-3 overflow-y-auto">
          {bin && <BinCard bin={bin} onFocus={() => scene.current?.focusBin(bin.id)} />}
          {view === 'overview' && <OverviewPanel site={site.id} />}
          {view === 'inbound' && <InboundPanel site={site.id} />}
          {view === 'outbound' && <OutboundPanel site={site.id} />}
          {view === 'tasks' && <TasksPanel site={site.id} onBin={selectBin} />}
          {view === 'bins' && <BinsPanel site={site.id} onBin={selectBin} />}
          {view === 'stock' && <StockPanel site={site.id} />}
          {view === 'resources' && <ResourcesPanel site={site.id} />}
        </aside>
      </div>
    </div>
  )
}

function simulateOrder(site: string) {
  const here = nodePoint(site)
  const customer = [...CUSTOMERS].sort((a, b) => haversine(nodePoint(a.node), here) - haversine(nodePoint(b.node), here))[0]
  const lines = SALES_PRODUCTS.filter((p) => p.temp === 'ambient' && availableAt(site, p.sku) >= 3)
    .slice(0, 2)
    .map((p) => ({ sku: p.sku, pallets: 2 + Math.floor(Math.random() * 2) }))
  if (!lines.length) return useApp.getState().toast('Not enough ambient stock at this site to simulate an order.', 'warning')
  const o = createOrder({ customerId: customer.id, lines, priority: 'urgent' })
  allocate(o)
  useApp.getState().toast(`${o.id} created for ${customer.name} and released to ${o.siteId ? SITE_BY_ID[o.siteId].code : 'backorder'}. Watch the forklifts pick it.`)
  useApp.getState().set({ wmsView: 'outbound' })
}

function binStateLabel(b: Bin) {
  return { free: 'Free', stored: 'Stored, available', reserved: `Reserved for ${b.ref}`, incoming: `Awaiting putaway (${b.ref})` }[b.state]
}

function Legend({ mode, className }: { mode: ColorMode; className?: string }) {
  const items =
    mode === 'status'
      ? [['#46B565', 'Available'], ['#E6B33C', 'Reserved for picking'], ['#4C8DFF', 'Awaiting putaway']]
      : mode === 'age'
        ? [['#5FD47A', 'Received today'], ['#D9D45F', '1 day'], ['#D96A5F', '2 days or more']]
        : PRODUCTS.map((p) => [p.color, p.name])
  return (
    <div className={cx('glass flex flex-wrap gap-x-3 gap-y-1 rounded-xl px-3 py-2', className)}>
      {items.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-1 text-xs text-muted">
          <span className="size-2.5 rounded-sm" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  )
}

function BinCard({ bin, onFocus }: { bin: Bin; onFocus: () => void }) {
  const m = useModel()
  const [, zr, bay, level] = bin.id.split('-')
  const order = bin.ref ? m.orders.find((o) => o.id === bin.ref) : undefined
  return (
    <Section title={`Bin ${bin.id}`} action={<Button size="sm" variant="ghost" onClick={onFocus}><Crosshair size={14} /> Focus</Button>}>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <Item label="Zone">{zr.startsWith('C') ? 'Cold room' : 'Ambient'}</Item>
        <Item label="Rack · bay · level">{`${zr} · ${bay} · ${level}`}</Item>
        <Item label="Status">{binStateLabel(bin)}</Item>
        <Item label="Product">{bin.sku ? PRODUCT_BY_SKU[bin.sku].name : 'Empty'}</Item>
        <Item label="Quantity">{bin.sku ? `1 pallet · ${bin.cases} cases` : '0'}</Item>
        <Item label="Received">{bin.receivedAt && bin.sku ? time(bin.receivedAt) : '—'}</Item>
      </dl>
      {order && (
        <Button size="sm" variant="secondary" onClick={() => openOrder(order.id)}>
          Open {order.id} in ERP
        </Button>
      )}
    </Section>
  )
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="truncate text-fg">{children}</dd>
    </div>
  )
}

function OverviewPanel({ site }: { site: string }) {
  const m = useModel()
  const s = SITE_BY_ID[site]
  const bins = m.bins.filter((b) => b.site === site)
  const zones = (['A', 'C'] as const).filter((z) => bins.some((b) => b.zone === z))
  const recent = m.events.filter((e) => e.ref.site === site || (e.ref.orderId && m.orders.find((o) => o.id === e.ref.orderId)?.siteId === site)).slice(0, 8)
  return (
    <>
      <Section title="Zones">
        {zones.map((z) => {
          const zb = bins.filter((b) => b.zone === z)
          const used = zb.filter((b) => b.state !== 'free').length
          return (
            <div key={z} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-muted">{z === 'A' ? 'Ambient racking' : 'Cold room'}</span>
                <span className="font-mono text-fg">{used} / {zb.length}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/5">
                <div className="h-full origin-left rtl:origin-right rounded-full" style={{ transform: `scaleX(${used / zb.length})`, background: z === 'A' ? '#46B565' : '#7FB8E6' }} />
              </div>
            </div>
          )
        })}
        <p className="text-xs text-faint">The 3D model is a scaled section with {bins.length} positions, {s.forklifts} forklifts and {s.docks} dispatch doors. It is not the real layout.</p>
      </Section>
      {s.kind === 'production' && (
        <Section title="Silos fed by vessel discharge">
          {(['RAW-SUG', 'RAW-OIL'] as const).map((key) => (
            <div key={key} className="flex justify-between text-sm">
              <span className="text-muted">{RAW_MATERIALS[key].name}</span>
              <span className="font-mono text-fg">{Math.round(m.raw[key]).toLocaleString('en-US')} t</span>
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => useApp.getState().set({ workspace: 'maritime' })}>
            Open maritime inbound
          </Button>
        </Section>
      )}
      <Section title="Recent activity">
        <ul className="space-y-2">
          {recent.map((e) => (
            <li key={e.id} className="flex gap-2 text-xs">
              <span className="shrink-0 font-mono text-faint">{time(e.at)}</span>
              <span className="rounded bg-white/10 px-1 font-mono text-muted">{e.system}</span>
              <span className="text-fg">{e.text}</span>
            </li>
          ))}
          {!recent.length && <li className="text-xs text-muted">No activity yet. Start the clock to see tasks.</li>}
        </ul>
      </Section>
      <SimNotice />
    </>
  )
}

function InboundPanel({ site }: { site: string }) {
  const m = useModel()
  const tasks = m.tasks.filter((t) => t.site === site && t.kind === 'putaway' && t.status !== 'done')
  const inbound = m.shipments.filter((s) => s.dest === site && s.status !== 'delivered')
  const voyages = site === 'cevital-complex' ? m.voyages.filter((v) => v.status !== 'completed') : []
  return (
    <>
      <Section title={`Expected inbound deliveries (${inbound.length})`}>
        <DataTable
          dense
          rows={inbound}
          rowKey={(s) => s.id}
          onRowClick={(s) => openShipment(s.id)}
          empty="No transfers on their way to this site."
          columns={[
            { key: 'id', header: 'Shipment', cell: (s) => <span className="font-mono">{s.id}</span> },
            { key: 'from', header: 'From', cell: (s) => placeCode(s.origin) },
            { key: 'ref', header: 'Customs', cell: (s) => <span className="font-mono text-xs text-muted">{s.declarationId ?? '—'}</span> },
            { key: 'p', header: 'Pallets', align: 'right', cell: (s) => <span className="font-mono">{s.pallets}</span> },
            { key: 'st', header: 'Status', cell: (s) => <span className="text-xs text-muted">{s.status}</span> },
          ]}
        />
      </Section>
      {site === 'cevital-complex' && (
        <Section title="Bulk inbound by sea">
          {voyages.map((v) => (
            <button key={v.voyage} type="button" onClick={() => openVessel(v.vesselId)} className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-start text-sm hover:bg-white/5">
              <span className="font-mono">{v.inbound}</span>
              <span className="text-xs text-muted">{v.status}</span>
            </button>
          ))}
        </Section>
      )}
      <Section title={`Open putaway tasks (${tasks.length})`}>
        <TaskTable tasks={tasks} />
      </Section>
    </>
  )
}

function OutboundPanel({ site }: { site: string }) {
  const m = useModel()
  const orders = m.orders.filter((o) => o.siteId === site && ['picking', 'packing', 'ready', 'assigned', 'loading'].includes(o.status))
  const waiting = m.orders.filter((o) => (o.status === 'new' || o.status === 'backorder') && o.kind === 'sales').slice(0, 6)
  return (
    <>
      <Section title={`Outbound deliveries in process (${orders.length})`}>
        <DataTable
          dense
          rows={orders}
          rowKey={(o) => o.id}
          onRowClick={(o) => openOrder(o.id)}
          empty="Nothing is being picked here right now."
          columns={[
            { key: 'id', header: 'Order', cell: (o) => <span className="font-mono">{o.id}</span> },
            { key: 'pick', header: 'Picked', cell: (o) => <span className="inline-flex items-center gap-2"><Progress value={o.picked / o.totalPallets} color="#A07CF2" /><span className="font-mono text-xs">{o.picked}/{o.totalPallets}</span></span> },
            { key: 's', header: 'Status', cell: (o) => <OrderPill status={o.status} /> },
          ]}
        />
      </Section>
      <Section title="Orders waiting for release">
        <DataTable
          dense
          rows={waiting}
          rowKey={(o) => o.id}
          empty="No unreleased orders."
          columns={[
            { key: 'id', header: 'Order', cell: (o) => <button type="button" className="font-mono underline decoration-white/20" onClick={() => openOrder(o.id)}>{o.id}</button> },
            { key: 'd', header: 'Destination', cell: (o) => <span className="block max-w-[8rem] truncate">{destinationLabel(o)}</span> },
            {
              key: 'a',
              header: '',
              cell: (o) => (
                <Button size="sm" variant="secondary" onClick={() => { const ok = allocate(o); useApp.getState().toast(ok ? `${o.id} released to ${SITE_BY_ID[o.siteId!].code}.` : `${o.id}: stock not available.`, ok ? 'info' : 'warning') }}>
                  Release
                </Button>
              ),
            },
          ]}
        />
      </Section>
    </>
  )
}

function TaskTable({ tasks, onBin }: { tasks: Task[]; onBin?: (id: string) => void }) {
  return (
    <DataTable
      dense
      rows={tasks}
      rowKey={(t) => t.id}
      onRowClick={onBin ? (t) => onBin(t.binId) : undefined}
      empty="No tasks."
      columns={[
        { key: 'id', header: 'Task', cell: (t) => <span className="font-mono text-xs">{t.id}</span> },
        { key: 'k', header: 'Type', cell: (t) => <span className="text-xs">{t.kind === 'pick' ? 'Pick' : 'Putaway'}</span> },
        { key: 'bin', header: 'Bin', cell: (t) => <span className="font-mono text-xs">{t.binId.split('-').slice(1).join('-')}</span> },
        { key: 'sku', header: 'SKU', cell: (t) => <span className="font-mono text-xs">{t.sku}</span> },
        { key: 'st', header: 'Status', cell: (t) => (t.status === 'active' ? <span className="inline-flex items-center gap-1"><Progress value={t.progress} /><span className="text-xs text-muted">FL-{t.resource + 1}</span></span> : <span className="text-xs text-muted">{t.status === 'open' ? 'Open' : 'Confirmed'}</span>) },
      ]}
    />
  )
}

function TasksPanel({ site, onBin }: { site: string; onBin: (id: string) => void }) {
  const m = useModel()
  const [status, setStatus] = useState<'open' | 'active' | 'done' | 'all'>('active')
  const tasks = m.tasks.filter((t) => t.site === site && (status === 'all' || t.status === status)).sort((a, b) => b.createdAt - a.createdAt)
  return (
    <Section title="Warehouse tasks">
      <FilterChips value={status} onChange={(v) => setStatus(v as typeof status)} items={[{ id: 'active', label: 'In progress' }, { id: 'open', label: 'Open' }, { id: 'done', label: 'Confirmed' }]} />
      <TaskTable tasks={tasks} onBin={onBin} />
      <p className="text-xs text-faint">Select a task to locate its bin in 3D.</p>
    </Section>
  )
}

function BinsPanel({ site, onBin }: { site: string; onBin: (id: string) => void }) {
  const m = useModel()
  const [state, setState] = useState<Bin['state'] | 'all'>('all')
  const [sku, setSku] = useState('all')
  const bins = m.bins.filter((b) => b.site === site && (state === 'all' || b.state === state) && (sku === 'all' || b.sku === sku))
  return (
    <Section title={`Storage bins (${bins.length})`}>
      <FilterChips value={state} onChange={setState} items={[{ id: 'stored', label: 'Stored' }, { id: 'reserved', label: 'Reserved' }, { id: 'incoming', label: 'Incoming' }, { id: 'free', label: 'Free' }]} />
      <select aria-label="Product" value={sku} onChange={(e) => setSku(e.target.value)} className="h-8 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg">
        <option value="all">All products</option>
        {PRODUCTS.map((p) => (
          <option key={p.sku} value={p.sku}>
            {p.name}
          </option>
        ))}
      </select>
      <DataTable
        dense
        limit={120}
        rows={bins}
        rowKey={(b) => b.id}
        onRowClick={(b) => onBin(b.id)}
        columns={[
          { key: 'id', header: 'Bin', cell: (b) => <span className="font-mono text-xs">{b.id}</span> },
          { key: 'sku', header: 'Product', cell: (b) => <span className="block max-w-[9rem] truncate text-xs">{b.sku ? PRODUCT_BY_SKU[b.sku].name : '—'}</span> },
          { key: 'st', header: 'Status', cell: (b) => <span className="text-xs text-muted">{b.state}</span> },
        ]}
      />
    </Section>
  )
}

function StockPanel({ site }: { site: string }) {
  const m = useModel()
  const rows = PRODUCTS.map((p) => ({
    p,
    stored: m.bins.filter((b) => b.site === site && b.sku === p.sku && b.state === 'stored').length,
    reserved: m.bins.filter((b) => b.site === site && b.sku === p.sku && b.state === 'reserved').length,
    incoming: m.tasks.filter((t) => t.site === site && t.sku === p.sku && t.kind === 'putaway' && t.status !== 'done').length,
  }))
  return (
    <Section title="Stock at this site">
      <DataTable
        dense
        rows={rows}
        rowKey={(r) => r.p.sku}
        onRowClick={(r) => { useApp.getState().set({ workspace: 'erp', erpView: 'products' }); useApp.getState().setCtx({ sku: r.p.sku }) }}
        columns={[
          { key: 'p', header: 'Product', cell: (r) => <span className="inline-flex items-center gap-2 text-xs"><span className="size-2.5 rounded-sm" style={{ background: r.p.color }} />{r.p.name}</span> },
          { key: 's', header: 'Avail.', align: 'right', cell: (r) => <span className="font-mono">{r.stored}</span> },
          { key: 'r', header: 'Res.', align: 'right', cell: (r) => <span className="font-mono text-muted">{r.reserved}</span> },
          { key: 'i', header: 'In', align: 'right', cell: (r) => <span className="font-mono text-muted">{r.incoming}</span> },
        ]}
      />
      <p className="text-xs text-faint">Pallets. Select a product to open it in ERP with its network wide stock.</p>
    </Section>
  )
}

function ResourcesPanel({ site }: { site: string }) {
  const m = useModel()
  const s = SITE_BY_ID[site]
  const active = m.tasks.filter((t) => t.site === site && t.status === 'active')
  const loading = m.shipments.filter((x) => x.origin === site && x.status === 'loading')
  return (
    <>
      <Section title="Forklifts">
        {Array.from({ length: s.forklifts }).map((_, i) => {
          const t = active.find((x) => x.resource === i)
          return (
            <div key={i} className="flex items-center justify-between gap-2 text-sm">
              <span className="font-mono">FL-{i + 1}</span>
              {t ? <span className="text-xs text-muted">{t.kind === 'pick' ? 'Picking' : 'Putaway'} {t.sku} · {Math.round(t.progress * 100)}%</span> : <span className="text-xs text-faint">Idle</span>}
            </div>
          )
        })}
      </Section>
      <Section title={`Dispatch doors (${loading.length} of ${s.docks} in use)`}>
        {loading.map((x) => (
          <button key={x.id} type="button" onClick={() => openShipment(x.id)} className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-start text-sm hover:bg-white/5">
            <span className="inline-flex items-center gap-2"><Package size={14} /> {x.truckId}</span>
            <Pill label={`Loading ${x.id}`} color="#E6C060" />
          </button>
        ))}
        {!loading.length && <p className="text-xs text-muted">No truck at the doors.</p>}
      </Section>
    </>
  )
}
