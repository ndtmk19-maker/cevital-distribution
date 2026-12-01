import { ArrowSquareOut, DownloadSimple, House, ListChecks, Package, Stack, ArrowsLeftRight, UsersThree, FileText, Plus, MapPin, TreeStructure, Truck as TruckIcon, Warehouse as WarehouseIcon, X } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { CUSTOMERS, CUSTOMER_BY_ID, DZD, OPERATORS, PRODUCTS, PRODUCT_BY_SKU, RAW_MATERIALS, SITES, SITE_BY_ID } from '../ops/catalog'
import { placeCode, placeName } from '../ops/places'
import { allocate, assignTruck, cancelOrder, isPresentation, useModel, type Order } from '../ops/model'
import { openCustomer, openDeclaration, openOrder, openShipment, openSite, openSku, openTrace, showOnMap } from '../ops/nav'
import { ACTIVE_STATUSES, destinationLabel, downloadCsv, erpKpis, inTransitPallets, movements, stockBySku } from '../ops/selectors'
import { formatClock } from '../sim/engine'
import { useApp } from '../store'
import { Bars, DataTable, DocumentFlow, FilterChips, Kpi, ORDER_STATUS, OperatorBadge, OrderPill, Progress, SearchBox, Section, SimNotice, Tabs, Timeline, orderProgress } from '../components/enterprise'
import { Button, IconButton, cx } from '../components/ui'

type View = ReturnType<typeof useApp.getState>['erpView']

const MENU: { id: View; label: string; icon: ReactNode; group: string }[] = [
  { id: 'home', label: 'Home', icon: <House size={16} />, group: 'Workspace' },
  { id: 'orders', label: 'Orders', icon: <ListChecks size={16} />, group: 'Sales and distribution' },
  { id: 'customers', label: 'Customers', icon: <UsersThree size={16} />, group: 'Sales and distribution' },
  { id: 'products', label: 'Products', icon: <Package size={16} />, group: 'Inventory' },
  { id: 'stock', label: 'Stock by site', icon: <Stack size={16} />, group: 'Inventory' },
  { id: 'movements', label: 'Stock movements', icon: <ArrowsLeftRight size={16} />, group: 'Inventory' },
  { id: 'reports', label: 'Reports', icon: <FileText size={16} />, group: 'Analysis' },
]

const fmt = (n: number) => n.toLocaleString('en-US')
const time = (t: number) => formatClock(t).replace('Day ', 'D')

export function ErpWorkspace() {
  const view = useApp((s) => s.erpView)
  const set = useApp((s) => s.set)
  const groups = [...new Set(MENU.map((m) => m.group))]
  const current = MENU.find((m) => m.id === view)!
  return (
    <div className="pointer-events-auto flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-white/5 bg-surface-1 md:flex-row">
      <nav aria-label="ERP functions" className="scroll-thin flex shrink-0 gap-1 overflow-x-auto border-b border-white/5 p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-e md:border-b-0 md:p-3">
        {groups.map((g) => (
          <div key={g} className="flex gap-1 md:flex-col">
            <div className="hidden px-2 pt-3 pb-1 text-xs font-medium tracking-wide text-faint uppercase md:block">{g}</div>
            {MENU.filter((m) => m.group === g).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => set({ erpView: m.id })}
                aria-current={view === m.id ? 'page' : undefined}
                className={cx('flex shrink-0 items-center gap-2 rounded-lg px-2 py-2 text-start text-sm transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', view === m.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5 hover:text-fg')}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 px-3 py-2.5 md:px-5 md:py-3">
          <div>
            <div className="text-xs text-faint">ERP · {current.group} · {current.label}</div>
            <h1 className="text-xl font-semibold text-fg">{current.label}</h1>
          </div>
          <Button size="sm" variant="secondary" onClick={() => set({ orderModal: true })}>
            <Plus size={14} /> New sales order
          </Button>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-auto p-3 md:p-5">
          {view === 'home' && <Home />}
          {view === 'orders' && <Orders />}
          {view === 'products' && <Products />}
          {view === 'stock' && <StockBySite />}
          {view === 'movements' && <Movements />}
          {view === 'customers' && <Customers />}
          {view === 'reports' && <Reports />}
        </div>
      </div>
    </div>
  )
}

function Home() {
  const m = useModel()
  const k = erpKpis(m)
  const set = useApp((s) => s.set)
  const byStatus = (Object.keys(ORDER_STATUS) as Order['status'][]).map((s) => ({ label: ORDER_STATUS[s].label, value: m.orders.filter((o) => o.status === s).length, color: ORDER_STATUS[s].color, onClick: () => set({ erpView: 'orders' }) }))
  const byCategory = ['Sugar', 'Oils', 'Margarine', 'Beverages'].map((c) => ({
    label: c,
    value: m.orders.filter((o) => o.kind === 'sales' && o.status === 'delivered').reduce((s, o) => s + o.lines.filter((l) => PRODUCT_BY_SKU[l.sku].category === c).reduce((a, l) => a + l.pallets * PRODUCT_BY_SKU[l.sku].casesPerPallet * PRODUCT_BY_SKU[l.sku].pricePerCase, 0), 0),
  }))
  const bySite = SITES.map((s) => ({ label: s.code + ' ' + s.name.replace('NUMILOG ', ''), value: m.orders.filter((o) => o.siteId === s.id && o.status === 'delivered').length, onClick: () => openSite(s.id) }))
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi label="Total orders" value={fmt(k.total)} sub={`${k.sales} sales · ${k.transfers} transfers`} onClick={() => set({ erpView: 'orders' })} />
        <Kpi label="Active orders" value={fmt(k.active)} sub={`${k.backorder} on backorder`} tone="#46B565" onClick={() => set({ erpView: 'orders' })} />
        <Kpi label="Completed" value={fmt(k.completed)} sub="delivered" />
        <Kpi label="Products" value={k.products} sub="finished goods SKUs" onClick={() => set({ erpView: 'products' })} />
        <Kpi label="Inventory" value={fmt(k.inventoryPallets)} sub={`pallets · ${fmt(k.inventoryCases)} cases`} onClick={() => set({ erpView: 'stock' })} />
        <Kpi label="Sales delivered" value={DZD(k.salesValue / 1e6) .replace(' DA', ' M DA')} sub="simulated prices" />
        <Kpi label="Open order value" value={DZD(k.openValue / 1e6).replace(' DA', ' M DA')} />
        <Kpi label="On time delivery" value={k.otif === null ? 'n/a' : `${Math.round(k.otif * 100)}%`} sub={k.avgLead ? `avg lead ${k.avgLead.toFixed(1)} h` : undefined} tone={k.otif !== null && k.otif < 0.85 ? '#D8B04A' : undefined} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Section title="Orders by status">
          <Bars rows={byStatus} />
        </Section>
        <Section title="Delivered sales by category">
          <Bars rows={byCategory} format={(n) => `${(n / 1e6).toFixed(1)} M DA`} />
        </Section>
        <Section title="Distribution performance, deliveries by site">
          <Bars rows={bySite} />
        </Section>
      </div>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Section title="Recent transactions" action={<Button size="sm" variant="ghost" onClick={() => set({ erpView: 'movements' })}>All movements</Button>}>
          <DataTable
            dense
            rows={m.events.slice(0, 14)}
            rowKey={(e) => String(e.id)}
            onRowClick={(e) => (e.ref.orderId ? openOrder(e.ref.orderId) : e.ref.shipmentId ? openShipment(e.ref.shipmentId) : e.ref.site ? openSite(e.ref.site) : undefined)}
            columns={[
              { key: 'at', header: 'Time', cell: (e) => <span className="font-mono text-xs text-muted">{time(e.at)}</span> },
              { key: 'sys', header: 'System', cell: (e) => <span className="rounded bg-white/10 px-1.5 font-mono text-xs">{e.system}</span> },
              { key: 'text', header: 'Transaction', cell: (e) => <span className="block max-w-[38rem] truncate">{e.text}</span> },
            ]}
          />
        </Section>
        <Section title="Raw materials, Béjaïa silos">
          {(Object.keys(RAW_MATERIALS) as (keyof typeof RAW_MATERIALS)[]).map((key) => (
            <div key={key} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-muted">{RAW_MATERIALS[key].name}</span>
                <span className="font-mono text-fg tabular">{fmt(Math.round(m.raw[key]))} t</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/5">
                <div className="h-full origin-left rtl:origin-right rounded-full bg-[#4C8DFF]" style={{ transform: `scaleX(${m.raw[key] / RAW_MATERIALS[key].capacity})` }} />
              </div>
              <div className="text-xs text-faint">of {fmt(RAW_MATERIALS[key].capacity)} t modelled capacity · fed by vessel discharges</div>
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => useApp.getState().set({ workspace: 'maritime' })}>
            Open maritime inbound
          </Button>
        </Section>
      </div>
      <SimNotice />
    </div>
  )
}

function Orders() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const setCtx = useApp((s) => s.setCtx)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<Order['status'] | 'all'>('all')
  // In the presentation the order book shows customer orders only, starting empty.
  const [kind, setKind] = useState<'all' | Order['kind']>(isPresentation() ? 'sales' : 'all')
  const [site, setSite] = useState('all')
  const query = q.trim().toLowerCase()
  const rows = m.orders.filter(
      (o) =>
        (status === 'all' || o.status === status) &&
        (kind === 'all' || o.kind === kind) &&
        (site === 'all' || o.siteId === site) &&
        (!query || `${o.id} ${destinationLabel(o)} ${o.lines.map((l) => PRODUCT_BY_SKU[l.sku].name).join(' ')} ${o.shipmentId ?? ''}`.toLowerCase().includes(query)),
  )
  const selected = m.orders.find((o) => o.id === ctx.orderId)
  return (
    <div className="grid h-full min-h-[32rem] gap-4 xl:grid-cols-[minmax(0,1fr)_28rem]">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={q} onChange={setQ} placeholder="Search order, customer, product" />
          <select aria-label="Order type" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-9 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg">
            <option value="all">All types</option>
            <option value="sales">Sales orders</option>
            <option value="transfer">Transfer orders</option>
            <option value="import">Import receipts (customs)</option>
            <option value="export">Export orders (customs)</option>
          </select>
          <select aria-label="Shipping site" value={site} onChange={(e) => setSite(e.target.value)} className="h-9 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg">
            <option value="all">All sites</option>
            {SITES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </div>
        <FilterChips value={status} onChange={setStatus} items={(Object.keys(ORDER_STATUS) as Order['status'][]).map((s) => ({ id: s, label: ORDER_STATUS[s].label, color: ORDER_STATUS[s].color, count: m.orders.filter((o) => o.status === s).length }))} />
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-white/5">
          <DataTable
            rows={rows}
            rowKey={(o) => o.id}
            selectedKey={ctx.orderId}
            onRowClick={(o) => setCtx({ orderId: o.id, shipmentId: o.shipmentId ?? undefined, site: o.siteId ?? undefined, customerId: o.customerId ?? undefined })}
            columns={[
              { key: 'id', header: 'Order', cell: (o) => <span className="font-mono">{o.id}</span>, sort: (o) => o.id },
              { key: 'dest', header: 'Customer or destination', cell: (o) => <span className="block max-w-[16rem] truncate">{destinationLabel(o)}</span>, sort: (o) => destinationLabel(o) },
              { key: 'lines', header: 'Products', cell: (o) => <span className="block max-w-[14rem] truncate text-muted">{o.lines.map((l) => `${l.pallets}× ${l.sku}`).join(', ')}</span> },
              { key: 'qty', header: 'Pallets', align: 'right', cell: (o) => <span className="font-mono">{o.totalPallets}</span>, sort: (o) => o.totalPallets },
              { key: 'date', header: 'Ordered', cell: (o) => <span className="font-mono text-xs text-muted">{time(o.createdAt)}</span>, sort: (o) => o.createdAt },
              { key: 'site', header: 'Site', cell: (o) => <span className="font-mono text-xs">{o.siteId ? SITE_BY_ID[o.siteId].code : o.originNode ? placeCode(o.originNode) : '—'}</span> },
              { key: 'op', header: 'Operator', cell: (o) => <OperatorBadge id={o.operator} /> },
              { key: 'status', header: 'Status', cell: (o) => <OrderPill status={o.status} />, sort: (o) => o.status },
              { key: 'prog', header: 'Progress', cell: (o) => <Progress value={orderProgress(o)} color={ORDER_STATUS[o.status].color} /> },
            ]}
          />
        </div>
      </div>
      {selected ? <OrderRecord order={selected} /> : <EmptyRecord text="Select an order to see its lines, document flow across ERP, WMS and TMS, and history." />}
    </div>
  )
}

function EmptyRecord({ text }: { text: string }) {
  return <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-muted">{text}</div>
}

export function OrderRecord({ order: o, onClose }: { order: Order; onClose?: () => void }) {
  const m = useModel()
  const [tab, setTab] = useState<'lines' | 'flow' | 'history'>('lines')
  const ship = o.shipmentId ? m.shipments.find((s) => s.id === o.shipmentId) : undefined
  const customer = o.customerId ? CUSTOMER_BY_ID[o.customerId] : null
  return (
    <article className="flex min-h-0 flex-col gap-4 rounded-2xl border border-white/5 bg-white/[0.02] p-4" aria-label={`Order ${o.id}`}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-faint">{KIND_LABEL[o.kind]} · {o.priority === 'urgent' ? 'Urgent' : 'Standard'}</div>
          <h2 className="font-mono text-xl text-fg">{o.id}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <OrderPill status={o.status} />
            <span className="text-xs text-faint">{o.temp === 'chilled' ? 'Chilled, reefer required' : 'Ambient'}</span>
          </div>
        </div>
        {onClose && (
          <IconButton label="Close record" onClick={onClose}>
            <X size={16} />
          </IconButton>
        )}
      </header>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Field label={o.kind === 'sales' ? 'Customer' : 'Receiving site'}>
          {customer ? (
            <button type="button" className="text-start underline decoration-white/20 underline-offset-2 hover:decoration-white/60" onClick={() => openCustomer(customer.id)}>
              {customer.name}
            </button>
          ) : (
            SITE_BY_ID[o.destNode]?.name
          )}
        </Field>
        <Field label="Destination">{customer ? `${customer.city} (wilaya ${customer.wilayaCode})` : SITE_BY_ID[o.destNode]?.name}</Field>
        <Field label="Shipping site">{o.siteId ? SITE_BY_ID[o.siteId].name : o.originNode ? placeName(o.originNode) : 'Not yet allocated'}</Field>
        <Field label="Logistics operator"><OperatorBadge id={o.operator} /> {ship?.carrier && ship.carrier !== o.operator ? <span className="text-xs text-muted">· carried by a partner</span> : null}</Field>
        {o.siteId && <Field label="Warehouse operated by">{OPERATORS[SITE_BY_ID[o.siteId].operator].name}</Field>}
        {o.declarationId && (
          <Field label="Customs declaration">
            <button type="button" className="text-start underline decoration-white/20 underline-offset-2 hover:decoration-white/60" onClick={() => openDeclaration(o.declarationId)}>
              {o.declarationId}
            </button>
          </Field>
        )}
        {o.container && <Field label="Container">{o.container}</Field>}
        <Field label="Order value">{DZD(o.value)}</Field>
        <Field label="Ordered">{formatClock(o.createdAt)}</Field>
        <Field label="Promised by">{formatClock(o.promisedBy)}</Field>
        {o.deliveredAt && <Field label="Delivered">{formatClock(o.deliveredAt)} {o.onTime ? '· on time' : '· late'}</Field>}
        {ship && <Field label="Shipment">{ship.id} · {ship.truckId ?? 'no truck yet'}</Field>}
      </dl>

      <div className="flex flex-wrap gap-2" aria-label="Actions">
        {(o.status === 'new' || o.status === 'backorder') && (
          <Button size="sm" variant="primary" onClick={() => { const ok = allocate(o); useApp.getState().toast(ok ? `${o.id} released to ${SITE_BY_ID[o.siteId!].code}. Pick tasks created in WMS.` : `${o.id}: not enough available stock. Order stays on backorder.`, ok ? 'info' : 'warning') }}>
            Release to warehouse
          </Button>
        )}
        {o.status === 'ready' && ship && (
          <Button size="sm" variant="primary" onClick={() => { const ok = assignTruck(ship.id); useApp.getState().toast(ok ? `Truck assigned to ${ship.id}.` : `No suitable ${ship.needs} truck is available yet.`, ok ? 'info' : 'warning') }}>
            Assign transport
          </Button>
        )}
        {['new', 'backorder', 'picking'].includes(o.status) && (
          <Button size="sm" variant="danger" onClick={() => cancelOrder(o.id)}>
            Cancel order
          </Button>
        )}
      </div>

      <Tabs value={tab} onChange={setTab} items={[{ id: 'lines', label: 'Lines', count: o.lines.length }, { id: 'flow', label: 'Document flow' }, { id: 'history', label: 'History', count: o.history.length }]} />
      {tab === 'lines' && (
        <div className="overflow-hidden rounded-xl border border-white/5">
          <DataTable
            dense
            rows={o.lines}
            rowKey={(l) => l.sku}
            onRowClick={(l) => openSku(l.sku)}
            columns={[
              { key: 'sku', header: 'Product', cell: (l) => <span>{PRODUCT_BY_SKU[l.sku].name}</span> },
              { key: 'pal', header: 'Pallets', align: 'right', cell: (l) => <span className="font-mono">{l.pallets}</span> },
              { key: 'cases', header: 'Cases', align: 'right', cell: (l) => <span className="font-mono">{fmt(l.pallets * PRODUCT_BY_SKU[l.sku].casesPerPallet)}</span> },
              { key: 'val', header: 'Value', align: 'right', cell: (l) => <span className="font-mono text-muted">{DZD(l.pallets * PRODUCT_BY_SKU[l.sku].casesPerPallet * PRODUCT_BY_SKU[l.sku].pricePerCase)}</span> },
            ]}
          />
        </div>
      )}
      {tab === 'flow' && (
        <div className="space-y-3">
          <DocumentFlow order={o} onStage={(sys) => (sys === 'WMS' && o.siteId ? openSite(o.siteId, 'outbound') : sys === 'TMS' && ship ? openShipment(ship.id) : undefined)} />
          <p className="text-xs text-muted">Select a WMS or TMS stage to open that system on this order.</p>
        </div>
      )}
      {tab === 'history' && (
        <div className="scroll-thin max-h-72 overflow-y-auto">
          <Timeline items={[...o.history].reverse().map((h) => ({ at: h.at, title: h.text, tag: h.system }))} />
        </div>
      )}

      <div className="space-y-1 border-t border-white/5 pt-3">
        <div className="text-xs font-medium tracking-wide text-faint uppercase">Links</div>
        <div className="flex flex-wrap gap-2">
          {o.siteId && (
            <Button size="sm" variant="ghost" onClick={() => openSite(o.siteId!, 'outbound')}>
              <WarehouseIcon size={14} /> Warehouse processing
            </Button>
          )}
          {ship && (
            <Button size="sm" variant="ghost" onClick={() => openShipment(ship.id)}>
              <TruckIcon size={14} /> Transport in TMS
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => showOnMap(o.destNode)}>
            <MapPin size={14} /> Destination on map
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openTrace(o.id)}>
            <TreeStructure size={14} /> Full trace
          </Button>
        </div>
      </div>
    </article>
  )
}

const KIND_LABEL: Record<Order['kind'], string> = { sales: 'Sales order', transfer: 'Transfer order (replenishment)', import: 'Inbound import order (customs released)', export: 'Export order (customs)' }

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="truncate text-fg">{children}</dd>
    </div>
  )
}

function Products() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const setCtx = useApp((s) => s.setCtx)
  const [cat, setCat] = useState<'all' | 'Sugar' | 'Oils' | 'Margarine' | 'Beverages'>('all')
  const rows = PRODUCTS.filter((p) => cat === 'all' || p.category === cat).map((p) => {
    const by = stockBySku(m, p.sku)
    return { p, available: by.reduce((s, x) => s + x.available, 0), reserved: by.reduce((s, x) => s + x.reserved, 0), incoming: by.reduce((s, x) => s + x.incoming, 0), transit: inTransitPallets(m, p.sku) }
  })
  const selected = PRODUCT_BY_SKU[ctx.sku ?? '']
  return (
    <div className="space-y-4">
      <FilterChips value={cat} onChange={setCat} items={(['Sugar', 'Oils', 'Margarine', 'Beverages'] as const).map((c) => ({ id: c, label: c }))} />
      <div className="overflow-hidden rounded-xl border border-white/5">
        <DataTable
          rows={rows}
          rowKey={(r) => r.p.sku}
          selectedKey={ctx.sku}
          onRowClick={(r) => setCtx({ sku: r.p.sku })}
          columns={[
            { key: 'sku', header: 'SKU', cell: (r) => <span className="font-mono">{r.p.sku}</span>, sort: (r) => r.p.sku },
            { key: 'name', header: 'Product', cell: (r) => <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: r.p.color }} />{r.p.name}</span>, sort: (r) => r.p.name },
            { key: 'cat', header: 'Category', cell: (r) => r.p.category, sort: (r) => r.p.category },
            { key: 'pack', header: 'Pack', cell: (r) => <span className="text-muted">{r.p.pack} · {r.p.casesPerPallet}/pallet</span> },
            { key: 'temp', header: 'Storage', cell: (r) => <span className={r.p.temp === 'chilled' ? 'text-[#7FB8E6]' : 'text-muted'}>{r.p.temp}</span> },
            { key: 'av', header: 'Available', align: 'right', cell: (r) => <span className="font-mono">{r.available}</span>, sort: (r) => r.available },
            { key: 'res', header: 'Reserved', align: 'right', cell: (r) => <span className="font-mono text-muted">{r.reserved}</span>, sort: (r) => r.reserved },
            { key: 'in', header: 'Incoming', align: 'right', cell: (r) => <span className="font-mono text-muted">{r.incoming}</span>, sort: (r) => r.incoming },
            { key: 'tr', header: 'In transit', align: 'right', cell: (r) => <span className="font-mono text-muted">{r.transit}</span>, sort: (r) => r.transit },
            { key: 'price', header: 'Price per case', align: 'right', cell: (r) => <span className="font-mono text-muted">{DZD(r.p.pricePerCase)}</span> },
          ]}
        />
      </div>
      {selected && <ProductRecord sku={selected.sku} />}
      <p className="text-xs text-faint">Quantities in pallets. Brands are products Cevital publicly markets; pack sizes, prices and stock are simulated.</p>
    </div>
  )
}

function ProductRecord({ sku }: { sku: string }) {
  const m = useModel()
  const p = PRODUCT_BY_SKU[sku]
  const by = stockBySku(m, sku)
  const recent = movements(m).filter((r) => r.sku === sku).slice(0, 10)
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Section title={`${p.name} · stock by site`}>
        <Bars rows={by.map((r) => ({ label: SITE_BY_ID[r.site].code + ' ' + SITE_BY_ID[r.site].name.replace('NUMILOG ', ''), value: r.available, onClick: () => openSite(r.site, 'stock') }))} format={(n) => `${n} pal`} />
        <p className="text-xs text-faint">Select a site to inspect its bins in the 3D warehouse.</p>
      </Section>
      <Section title="Recent movements">
        <DataTable
          dense
          rows={recent}
          rowKey={(r) => `${r.at}-${r.ref}-${r.type}-${r.site}-${r.sku}-${Math.random()}`}
          columns={[
            { key: 'at', header: 'Time', cell: (r) => <span className="font-mono text-xs text-muted">{time(r.at)}</span> },
            { key: 'type', header: 'Movement', cell: (r) => r.type },
            { key: 'site', header: 'Site', cell: (r) => SITE_BY_ID[r.site].code },
            { key: 'qty', header: 'Pallets', align: 'right', cell: (r) => <span className={cx('font-mono', r.qty < 0 ? 'text-[#E07A5F]' : 'text-accent')}>{r.qty > 0 ? '+1' : '−1'}</span> },
            { key: 'ref', header: 'Reference', cell: (r) => <span className="font-mono text-xs">{r.ref}</span> },
          ]}
        />
      </Section>
    </div>
  )
}

function StockBySite() {
  const m = useModel()
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-white/5">
        <DataTable
          rows={SITES}
          rowKey={(s) => s.id}
          onRowClick={(s) => openSite(s.id, 'stock')}
          columns={[
            { key: 'site', header: 'Site', cell: (s) => <span><span className="me-2 font-mono text-xs text-faint">{s.code}</span>{s.name}</span> },
            ...PRODUCTS.map((p) => ({
              key: p.sku,
              header: p.sku,
              align: 'right' as const,
              cell: (s: (typeof SITES)[number]) => {
                const n = m.bins.filter((b) => b.site === s.id && b.sku === p.sku && b.state !== 'free').length
                return <span className="font-mono" style={{ opacity: n ? 0.45 + Math.min(0.55, n / 40) : 0.3 }}>{n || '·'}</span>
              },
            })),
            {
              key: 'util',
              header: 'Utilisation',
              align: 'right',
              cell: (s) => {
                const bins = m.bins.filter((b) => b.site === s.id)
                const u = bins.filter((b) => b.state !== 'free').length / bins.length
                return <span className="font-mono">{Math.round(u * 100)}%</span>
              },
            },
          ]}
        />
      </div>
      <p className="text-xs text-faint">Pallets per SKU in each site’s scaled warehouse model. Select a site to open it in WMS.</p>
    </div>
  )
}

function Movements() {
  const m = useModel()
  const [site, setSite] = useState('all')
  const [type, setType] = useState('all')
  const rows = movements(m).filter((r) => (site === 'all' || r.site === site) && (type === 'all' || r.type === type))
  const types = ['Production receipt', 'Transfer receipt', 'Pick to dispatch', 'Return to stock']
  return (
    <div className="flex h-full min-h-[28rem] flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Site" value={site} onChange={(e) => setSite(e.target.value)} className="h-9 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg">
          <option value="all">All sites</option>
          {SITES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code} · {s.name}
            </option>
          ))}
        </select>
        <select aria-label="Movement type" value={type} onChange={(e) => setType(e.target.value)} className="h-9 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg">
          <option value="all">All movement types</option>
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <Button size="sm" variant="secondary" onClick={() => downloadCsv('stock-movements.csv', rows.map((r) => ({ time: formatClock(r.at), type: r.type, site: SITE_BY_ID[r.site].code, sku: r.sku, pallets: r.qty, reference: r.ref })))}>
          <DownloadSimple size={14} /> Export CSV
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-white/5">
        <DataTable
          dense
          rows={rows}
          rowKey={(r) => `${r.at}-${r.ref}-${r.sku}-${r.type}-${r.site}-${Math.random()}`}
          onRowClick={(r) => (r.ref.startsWith('SO') || r.ref.startsWith('TO') ? openOrder(r.ref) : openSite(r.site))}
          columns={[
            { key: 'at', header: 'Time', cell: (r) => <span className="font-mono text-xs text-muted">{time(r.at)}</span> },
            { key: 'type', header: 'Movement', cell: (r) => r.type },
            { key: 'site', header: 'Site', cell: (r) => <span className="font-mono text-xs">{SITE_BY_ID[r.site].code}</span> },
            { key: 'sku', header: 'Product', cell: (r) => PRODUCT_BY_SKU[r.sku].name },
            { key: 'qty', header: 'Pallets', align: 'right', cell: (r) => <span className={cx('font-mono', r.qty < 0 ? 'text-[#E07A5F]' : 'text-accent')}>{r.qty > 0 ? '+1' : '−1'}</span> },
            { key: 'ref', header: 'Reference', cell: (r) => <span className="font-mono text-xs">{r.ref}</span> },
          ]}
        />
      </div>
    </div>
  )
}

function Customers() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const setCtx = useApp((s) => s.setCtx)
  const rows = CUSTOMERS.map((c) => {
    const orders = m.orders.filter((o) => o.customerId === c.id)
    const delivered = orders.filter((o) => o.status === 'delivered')
    return { c, orders: orders.length, open: orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length, delivered: delivered.length, onTime: delivered.length ? delivered.filter((o) => o.onTime).length / delivered.length : null, value: delivered.reduce((s, o) => s + o.value, 0) }
  })
  const selected = CUSTOMER_BY_ID[ctx.customerId ?? '']
  const theirs = selected ? m.orders.filter((o) => o.customerId === selected.id) : []
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="overflow-hidden rounded-xl border border-white/5">
        <DataTable
          rows={rows}
          rowKey={(r) => r.c.id}
          selectedKey={ctx.customerId}
          onRowClick={(r) => setCtx({ customerId: r.c.id })}
          columns={[
            { key: 'id', header: 'Customer', cell: (r) => <span><span className="me-2 font-mono text-xs text-faint">{r.c.id}</span>{r.c.name}</span>, sort: (r) => r.c.name },
            { key: 'ch', header: 'Channel', cell: (r) => <span className="text-muted">{r.c.channel}</span>, sort: (r) => r.c.channel },
            { key: 'city', header: 'City', cell: (r) => r.c.city, sort: (r) => r.c.city },
            { key: 'o', header: 'Orders', align: 'right', cell: (r) => <span className="font-mono">{r.orders}</span>, sort: (r) => r.orders },
            { key: 'open', header: 'Open', align: 'right', cell: (r) => <span className="font-mono">{r.open}</span>, sort: (r) => r.open },
            { key: 'ot', header: 'On time', align: 'right', cell: (r) => <span className="font-mono">{r.onTime === null ? '—' : `${Math.round(r.onTime * 100)}%`}</span>, sort: (r) => r.onTime ?? -1 },
            { key: 'v', header: 'Delivered value', align: 'right', cell: (r) => <span className="font-mono text-muted">{DZD(r.value)}</span>, sort: (r) => r.value },
          ]}
        />
      </div>
      {selected ? (
        <Section title={selected.name} action={<Button size="sm" variant="ghost" onClick={() => showOnMap(selected.node)}><MapPin size={14} /> Map</Button>}>
          <p className="text-xs text-muted">
            {selected.channel} in {selected.city}. {selected.channel === 'Company retail (UNO)' ? 'The UNO Sétif store is documented by Cevital; its orders here are simulated.' : 'Fictional customer created for the simulation.'}
          </p>
          <DataTable
            dense
            rows={theirs}
            rowKey={(o) => o.id}
            onRowClick={(o) => openOrder(o.id)}
            empty="No orders yet."
            columns={[
              { key: 'id', header: 'Order', cell: (o) => <span className="font-mono">{o.id}</span> },
              { key: 'p', header: 'Pallets', align: 'right', cell: (o) => <span className="font-mono">{o.totalPallets}</span> },
              { key: 's', header: 'Status', cell: (o) => <OrderPill status={o.status} /> },
            ]}
          />
        </Section>
      ) : (
        <EmptyRecord text="Select a customer to see its orders." />
      )}
    </div>
  )
}

function Reports() {
  const m = useModel()
  const k = erpKpis(m)
  const valuation = ['Sugar', 'Oils', 'Margarine', 'Beverages'].map((c) => ({
    label: c,
    value: m.bins.filter((b) => b.sku && PRODUCT_BY_SKU[b.sku].category === c).reduce((s, b) => s + b.cases * PRODUCT_BY_SKU[b.sku!].pricePerCase, 0),
  }))
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Inventory valuation by category (simulated prices)">
          <Bars rows={valuation} format={(n) => `${(n / 1e6).toFixed(1)} M DA`} />
        </Section>
        <Section title="Service level">
          <div className="grid grid-cols-3 gap-3">
            <Kpi label="On time" value={k.otif === null ? 'n/a' : `${Math.round(k.otif * 100)}%`} />
            <Kpi label="Avg lead time" value={k.avgLead ? `${k.avgLead.toFixed(1)} h` : 'n/a'} />
            <Kpi label="Backorders" value={k.backorder} />
          </div>
        </Section>
      </div>
      <Section title="Exports">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => downloadCsv('orders.csv', m.orders.map((o) => ({ order: o.id, type: o.kind, destination: destinationLabel(o), site: o.siteId ? SITE_BY_ID[o.siteId].code : '', pallets: o.totalPallets, value_dzd: Math.round(o.value), status: o.status, ordered: formatClock(o.createdAt), delivered: o.deliveredAt ? formatClock(o.deliveredAt) : '', on_time: o.onTime === undefined ? '' : o.onTime ? 'yes' : 'no' })))}>
            <DownloadSimple size={14} /> Orders CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv('inventory.csv', SITES.flatMap((s) => PRODUCTS.map((p) => ({ site: s.code, sku: p.sku, product: p.name, pallets: m.bins.filter((b) => b.site === s.id && b.sku === p.sku && b.state !== 'free').length }))))}>
            <DownloadSimple size={14} /> Inventory CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv('shipments.csv', m.shipments.map((s) => ({ shipment: s.id, order: s.orderId, origin: SITE_BY_ID[s.origin].code, destination: s.dest, truck: s.truckId ?? '', km: Math.round(s.distance / 1000), cost_dzd: s.cost, status: s.status })))}>
            <DownloadSimple size={14} /> Shipments CSV
          </Button>
          <a className="inline-flex items-center gap-1 px-2 text-sm text-muted hover:text-fg" href="#" onClick={(e) => { e.preventDefault(); useApp.getState().set({ workspace: 'analytics' }) }}>
            Open analytics <ArrowSquareOut size={14} />
          </a>
        </div>
      </Section>
      <SimNotice />
    </div>
  )
}
