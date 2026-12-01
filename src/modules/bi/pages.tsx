import { CUSTOMERS, OPERATORS, PRODUCTS, SALES_PRODUCTS, SITES } from '../../ops/catalog'
import { TARIFF } from '../../ops/customsData'
import { CIRCUIT, DECL_STATUS, WORKFLOW } from '../../ops/customs'
import { openDeclaration, openShipment, showWilaya } from '../../ops/nav'
import type { BiPage } from '../../store'
import { COSTS, REGIONS, avg, distinct, groupBy, hours, regionOf, sum, where, wilayaName, type Dataset, type Field, type Filters, type Selection } from './semantic'
import { BarChart, Card, ColumnChart, DateSlicer, Donut, Funnel, Gauge, Kpi, LineChart, MapVisual, Matrix, Scatter, Table, TileSlicer, TimelineChart, Visual, fmt, useDrill, useReport, type MatrixNode } from './visuals'

export interface PageProps {
  ds: Dataset
  f: Filters
  sel: Selection | null
  pick: (field: Field, value: string, visual: string) => void
  setFilters: (patch: Partial<Filters>) => void
  drillThrough: (wilaya: number) => void
  go: (page: BiPage) => void
}

const ratio = (a: number, b: number) => (b ? a / b : null)
const S = (sel: Selection | null, field: Field, visual: string) => (sel && sel.visual === visual && sel.field === field ? sel.value : null)
const CARD = 'col-span-6 md:col-span-3 xl:col-span-3'
const CARD6 = 'col-span-6 md:col-span-4 xl:col-span-2'

function useWilayaMenu(p: PageProps) {
  const r = useReport()
  return (code: number, e: React.MouseEvent) =>
    r.menu(e, [
      { label: `Drill through › Wilaya details (${wilayaName(code)})`, onClick: () => p.drillThrough(code) },
      { label: 'Show on the 3D map', onClick: () => showWilaya(code) },
      { label: 'Include only this wilaya', onClick: () => p.setFilters({ wilaya: [code] }) },
    ])
}

/** Region > Wilaya hierarchy items for a measure. */
function geoItems<T extends { region: string; wilaya: number }>(rows: T[], level: number, path: string[], value: (rows: T[]) => number[]) {
  if (level === 0) return REGIONS.map((r) => ({ key: r, label: r, values: value(rows.filter((x) => x.region === r)) }))
  const scoped = path.length ? rows.filter((x) => x.region === path[0]) : rows
  return [...groupBy(scoped, (x) => String(x.wilaya)).entries()]
    .map(([k, list]) => ({ key: k, label: wilayaName(Number(k)), values: value(list) }))
    .sort((a, b) => b.values[0] - a.values[0])
    .slice(0, 24)
}

// ---------------------------------------------------------------- executive summary

export function Executive(p: PageProps) {
  const { ds, f, sel, pick } = p
  const L = (v?: string) => where(ds.lines, f, sel, v)
  const Sh = (v?: string) => where(ds.ships, f, sel, v)
  const T = where(ds.tasks, f, sel)
  const lines = L()
  const sales = lines.filter((l) => l.kind === 'sales')
  const delivered = sales.filter((l) => l.delivered)
  const orders = distinct(lines, (l) => l.orderId)
  const deliveries = distinct(lines.filter((l) => l.delivered), (l) => l.orderId)
  const revenue = sum(delivered, (l) => l.value)
  const ships = Sh()
  const freight = sum(ships.filter((s) => s.delivered), (s) => s.cost)
  const handling = T.length * COSTS.handling
  const cost = freight + handling
  const salesOrders = [...groupBy(sales, (l) => l.orderId).values()].map((g) => g[0])
  const done = salesOrders.filter((o) => o.delivered)
  const otif = ratio(done.filter((o) => o.onTime).length, done.length)
  const fill = ratio(salesOrders.filter((o) => o.status !== 'backorder').length, salesOrders.length)
  const prepFast = ratio(salesOrders.filter((o) => o.prepH !== undefined && o.prepH <= 1).length, salesOrders.filter((o) => o.prepH !== undefined).length)
  const util = ratio(ds.trucks.filter((t) => t.status !== 'available' && (!f.carrier.length || f.carrier.includes(t.operator))).length, ds.trucks.filter((t) => !f.carrier.length || f.carrier.includes(t.operator)).length) ?? 0
  const efficiency = 0.5 * util + 0.5 * (prepFast ?? 0)
  const costRatio = revenue ? Math.min(1, cost / revenue) : 1
  const scpi = 100 * (0.4 * (otif ?? 0) + 0.3 * (fill ?? 0) + 0.3 * (1 - costRatio))
  const range = hours(f.from ?? ds.minDate, f.to ?? ds.at, 36)
  const geo = useDrill(['Region', 'Wilaya'])
  const geoData = geoItems(L('rev'), geo.level, geo.path, (r) => [sum(r.filter((x) => x.kind === 'sales' && x.delivered), (x) => x.value)])
  const cats = [...groupBy(L('cat'), (l) => l.category).entries()].map(([k, v]) => ({ key: k, label: k, value: sum(v, (x) => x.pallets) }))
  const bySite = [...groupBy(Sh('site').filter((s) => s.delivered), (s) => s.site).entries()].map(([k, v]) => ({ key: k, label: k, values: [v.length] })).sort((a, b) => b.values[0] - a.values[0])
  const trend = range.map((t) => {
    const d = done.filter((o) => (o.delivered ?? 0) <= t + 3600)
    return d.length ? d.filter((o) => o.onTime).length / d.length : 0
  })
  const matrix: MatrixNode[] = REGIONS.map((reg) => {
    const rows = sales.filter((l) => l.region === reg)
    const measure = (rs: typeof rows): (number | null)[] => {
      const os = [...groupBy(rs, (l) => l.orderId).values()].map((g) => g[0])
      const dd = os.filter((o) => o.delivered)
      return [os.length, sum(rs, (x) => x.pallets), sum(rs.filter((x) => x.delivered), (x) => x.value), ratio(dd.filter((o) => o.onTime).length, dd.length)]
    }
    return { key: reg, label: reg, values: measure(rows), children: [...groupBy(rows, (l) => String(l.wilaya)).entries()].map(([k, v]) => ({ key: k, label: wilayaName(Number(k)), values: measure(v) })) }
  })
  const wMenu = useWilayaMenu(p)
  return (
    <>
      <Visual id="ex-period" title="Period" className="col-span-12 md:col-span-6 xl:col-span-4" height={96}>
        <DateSlicer min={ds.minDate} max={ds.at} from={f.from} to={f.to} onChange={(from, to) => p.setFilters({ from, to })} />
      </Visual>
      <Visual id="ex-cat" title="Product category" className="col-span-12 md:col-span-6 xl:col-span-8" height={96}>
        <TileSlicer options={['Sugar', 'Oils', 'Margarine', 'Beverages', 'Packaging'].map((c) => ({ key: c, label: c }))} value={f.category} onChange={(v) => p.setFilters({ category: v })} />
      </Visual>
      <Visual id="ex-orders" title="Total orders" className={CARD6} height={120} data={{ columns: ['Measure', 'Value'], rows: [['Orders', orders]] }}>
        <Card value={fmt(orders, 'int')} label="ERP orders (all types)" />
      </Visual>
      <Visual id="ex-deliv" title="Total deliveries" className={CARD6} height={120}>
        <Card value={fmt(deliveries, 'int')} label="Orders delivered (TMS proof of delivery)" />
      </Visual>
      <Visual id="ex-rev" title="Commercial revenue (simulated)" className={CARD6} height={120}>
        <Card value={fmt(revenue, 'dzd')} label="Delivered sales value" />
      </Visual>
      <Visual id="ex-cost" title="Logistics costs" className={CARD6} height={120}>
        <Card value={fmt(cost, 'dzd')} label="Freight + warehouse handling" sub={`${fmt(freight, 'dzd')} freight · ${fmt(handling, 'dzd')} handling`} />
      </Visual>
      <Visual id="ex-eff" title="Operational efficiency" subtitle="50% fleet utilisation + 50% orders prepared within 1 h" className={CARD6} height={120}>
        <Card value={fmt(efficiency, 'pct')} label="Efficiency index" />
      </Visual>
      <Visual id="ex-scpi" title="Supply chain performance" subtitle="40% OTIF · 30% fill rate · 30% cost efficiency" className={CARD6} height={120}>
        <Gauge value={scpi} max={100} target={85} format="num" label="Supply chain performance index" />
      </Visual>
      <Visual id="ex-flow" title="Orders created and delivered per hour" className="col-span-12 xl:col-span-8" height={250} data={{ columns: ['Hour', 'Created', 'Delivered'], rows: range.map((t) => [t, lines.filter((l) => l.date >= t && l.date < t + 3600).length, lines.filter((l) => (l.delivered ?? -1) >= t && (l.delivered ?? -1) < t + 3600).length]) }}>
        <LineChart
          x={range}
          area
          series={[
            { name: 'Orders created', values: range.map((t) => distinct(lines.filter((l) => l.date >= t && l.date < t + 3600), (l) => l.orderId)) },
            { name: 'Orders delivered', values: range.map((t) => distinct(lines.filter((l) => (l.delivered ?? -1) >= t && (l.delivered ?? -1) < t + 3600), (l) => l.orderId)) },
          ]}
        />
      </Visual>
      <Visual id="ex-otif" title="Distribution performance, on-time rate" className="col-span-12 md:col-span-6 xl:col-span-4" height={250}>
        <Kpi value={otif} goal={0.95} trend={trend} format="pct" />
      </Visual>
      <Visual id="ex-geo" title="Revenue by region" subtitle={geo.mode ? 'Drill mode on: select a column to drill down' : 'Select a column to cross-filter; right-click a wilaya to drill through'} drill={geo.drill} className="col-span-12 md:col-span-6 xl:col-span-4" height={280} data={{ columns: [geo.levels[geo.level], 'Revenue'], rows: geoData.map((i) => [i.label, i.values[0]]) }}>
        <ColumnChart
          items={geoData}
          series={['Revenue']}
          format="dzd"
          selected={S(sel, geo.level ? 'wilaya' : 'region', 'rev')}
          onPoint={(k) => (geo.mode && geo.into(k) ? undefined : pick(geo.level ? 'wilaya' : 'region', k, 'rev'))}
          onContext={geo.level ? (k, e) => wMenu(Number(k), e) : undefined}
        />
      </Visual>
      <Visual id="ex-catd" title="Pallets ordered by product category" className="col-span-12 md:col-span-6 xl:col-span-4" height={280} data={{ columns: ['Category', 'Pallets'], rows: cats.map((c) => [c.label, c.value]) }}>
        <Donut items={cats} selected={S(sel, 'category', 'cat')} onPoint={(k) => pick('category', k, 'cat')} />
      </Visual>
      <Visual id="ex-site" title="Deliveries by origin site" className="col-span-12 md:col-span-6 xl:col-span-4" height={280} data={{ columns: ['Site', 'Deliveries'], rows: bySite.map((i) => [i.label, i.values[0]]) }}>
        <BarChart items={bySite} series={['Deliveries']} selected={S(sel, 'site', 'site')} onPoint={(k) => pick('site', k, 'site')} />
      </Visual>
      <Visual id="ex-matrix" title="Regional performance" subtitle="Expand a region to see its wilayas" className="col-span-12" height={300}>
        <Matrix nodes={matrix} headers={['Orders', 'Pallets', 'Revenue', 'On time']} formats={['int', 'int', 'dzd', 'pct']} onRow={(k, depth) => (depth === 1 ? pick('wilaya', k, 'matrix') : pick('region', k, 'matrix'))} total={[distinct(sales, (l) => l.orderId), sum(sales, (l) => l.pallets), revenue, otif]} />
      </Visual>
    </>
  )
}

// ---------------------------------------------------------------- transport

export function Transport(p: PageProps) {
  const { ds, f, sel, pick } = p
  const Sh = (v?: string) => where(ds.ships, f, sel, v)
  const ships = Sh()
  const done = ships.filter((s) => s.delivered)
  const trucks = ds.trucks.filter((t) => !f.carrier.length || f.carrier.includes(t.operator))
  const active = trucks.filter((t) => t.status !== 'available').length
  const late = ships.filter((s) => s.late).length
  const fuel = sum(done, (s) => s.fuel)
  const cost = sum(done, (s) => s.cost)
  const km = sum(done, (s) => s.km)
  const onTime = ratio(done.filter((s) => s.onTime).length, done.filter((s) => s.onTime !== undefined).length)
  const geo = useDrill(['Region', 'Wilaya'])
  const geoData = geoItems(Sh('geo').filter((s) => s.delivered), geo.level, geo.path, (r) => [r.filter((x) => x.onTime).length, r.filter((x) => x.onTime === false).length])
  const carriers = [...groupBy(Sh('car'), (s) => s.carrier).entries()].map(([k, v]) => {
    const d = v.filter((s) => s.delivered)
    return { carrier: k, missions: v.length, delivered: d.length, km: sum(d, (s) => s.km), costKm: ratio(sum(d, (s) => s.cost), sum(d, (s) => s.km)), onTime: ratio(d.filter((s) => s.onTime).length, d.length), fuel100: ratio(sum(d, (s) => s.fuel) * 100, sum(d, (s) => s.km)), incidents: sum(v, (s) => s.incidents) }
  })
  const snaps = ds.snapshots.filter((s) => (f.from === null || s.at >= f.from) && (f.to === null || s.at <= f.to))
  const status = ['available', 'positioning', 'loading', 'in-transit', 'returning'].map((k) => ({ key: k, label: k.replace('-', ' '), value: trucks.filter((t) => t.status === k).length }))
  const lanes = [...groupBy(done, (s) => s.lane).entries()].map(([k, v]) => ({ lane: k, n: v.length, km: avg(v, (s) => s.km), dur: avg(v, (s) => s.durH), cost: sum(v, (s) => s.cost) })).sort((a, b) => b.n - a.n).slice(0, 12)
  const wMenu = useWilayaMenu(p)
  return (
    <>
      <Visual id="tr-car" title="Carrier" className="col-span-12 md:col-span-6" height={90}>
        <TileSlicer options={[{ key: 'NUMILOG', label: 'NUMILOG own means' }, { key: 'PARTNER', label: 'Partner carriers' }]} value={f.carrier} onChange={(v) => p.setFilters({ carrier: v })} />
      </Visual>
      <Visual id="tr-period" title="Period" className="col-span-12 md:col-span-6" height={90}>
        <DateSlicer min={ds.minDate} max={ds.at} from={f.from} to={f.to} onChange={(from, to) => p.setFilters({ from, to })} />
      </Visual>
      <Visual id="tr-active" title="Active trucks" className={CARD} height={110}><Card value={fmt(active, 'int')} label={`of ${trucks.length} in the sample fleet`} /></Visual>
      <Visual id="tr-done" title="Completed deliveries" className={CARD} height={110}><Card value={fmt(done.length, 'int')} label="Proof of delivery recorded" /></Visual>
      <Visual id="tr-late" title="Delayed deliveries" className={CARD} height={110}><Card value={fmt(late, 'int')} label="Late, overdue or with an incident" tone={late ? '#D64550' : undefined} /></Visual>
      <Visual id="tr-util" title="Fleet utilisation" className={CARD} height={110}><Card value={fmt(ratio(active, trucks.length), 'pct')} label="Trucks not idle, now" /></Visual>
      <Visual id="tr-fuel" title="Fuel consumption" className={CARD} height={110}><Card value={fmt(fuel, 'L')} label={`≈ ${fmt(fuel * COSTS.diesel, 'dzd')} diesel (simulated)`} /></Visual>
      <Visual id="tr-cost" title="Transportation costs" className={CARD} height={110}><Card value={fmt(cost, 'dzd')} label={`${fmt(ratio(cost, km), 'int')} DA per km`} /></Visual>
      <Visual id="tr-dur" title="Average delivery duration" className={CARD} height={110}><Card value={fmt(avg(done, (s) => s.durH), 'h')} label="Departure to delivery" /></Visual>
      <Visual id="tr-ot" title="On-time delivery rate" className={CARD} height={110}><Card value={fmt(onTime, 'pct')} label="Against the ERP promised time" tone={onTime !== null && onTime < 0.9 ? '#D64550' : '#1AAB40'} /></Visual>
      <Visual id="tr-geo" title="Deliveries by region, on time and late" drill={geo.drill} className="col-span-12 xl:col-span-6" height={280} data={{ columns: [geo.levels[geo.level], 'On time', 'Late'], rows: geoData.map((i) => [i.label, ...i.values]) }}>
        <ColumnChart items={geoData} series={['On time', 'Late']} stacked colors={['#1AAB40', '#D64550']} selected={S(sel, geo.level ? 'wilaya' : 'region', 'geo')} onPoint={(k) => (geo.mode && geo.into(k) ? undefined : pick(geo.level ? 'wilaya' : 'region', k, 'geo'))} onContext={geo.level ? (k, e) => wMenu(Number(k), e) : undefined} />
      </Visual>
      <Visual id="tr-fleet" title="Fleet in use over time" className="col-span-12 md:col-span-6 xl:col-span-3" height={280}>
        <LineChart x={snaps.map((s) => s.at)} series={[{ name: 'Active', values: snaps.map((s) => s.active) }, { name: 'In transit', values: snaps.map((s) => s.transit) }]} />
      </Visual>
      <Visual id="tr-status" title="Fleet status now" className="col-span-12 md:col-span-6 xl:col-span-3" height={280}>
        <Donut items={status} />
      </Visual>
      <Visual id="tr-carriers" title="NUMILOG transportation performance by carrier" className="col-span-12 xl:col-span-6" height={210} data={{ columns: ['Carrier', 'Missions', 'Delivered', 'Km', 'DA per km', 'On time', 'L per 100 km'], rows: carriers.map((c) => [c.carrier, c.missions, c.delivered, Math.round(c.km), Math.round(c.costKm ?? 0), c.onTime ?? 0, c.fuel100 ?? 0]) }}>
        <Table
          rows={carriers}
          rowKey={(c) => c.carrier}
          selected={S(sel, 'carrier', 'car')}
          onRow={(c) => pick('carrier', c.carrier, 'car')}
          columns={[
            { key: 'c', header: 'Carrier', value: (c) => (c.carrier === 'NUMILOG' ? 'NUMILOG own means' : c.carrier === 'PARTNER' ? 'Partner carriers' : c.carrier) },
            { key: 'm', header: 'Missions', value: (c) => c.missions, format: 'int', bar: true },
            { key: 'd', header: 'Delivered', value: (c) => c.delivered, format: 'int' },
            { key: 'k', header: 'Km', value: (c) => c.km, format: 'km' },
            { key: 'ck', header: 'DA per km', value: (c) => c.costKm, format: 'int' },
            { key: 'o', header: 'On time', value: (c) => c.onTime, format: 'pct' },
            { key: 'f', header: 'L per 100 km', value: (c) => c.fuel100, format: 'num' },
            { key: 'i', header: 'Incidents', value: (c) => c.incidents, format: 'int' },
          ]}
        />
      </Visual>
      <Visual id="tr-scatter" title="Freight cost against distance" subtitle="One point per delivered mission" className="col-span-12 md:col-span-6 xl:col-span-3" height={210}>
        <Scatter points={done.map((s) => ({ key: s.id, x: s.km, y: s.cost, label: `${s.id} · ${s.lane}`, group: s.carrier === 'NUMILOG' ? 0 : 2 }))} xFmt="km" yFmt="dzd" xLabel="Distance" yLabel="Cost" />
      </Visual>
      <Visual id="tr-lanes" title="Busiest lanes" className="col-span-12 md:col-span-6 xl:col-span-3" height={210} data={{ columns: ['Lane', 'Deliveries', 'Avg km', 'Avg h', 'Cost'], rows: lanes.map((l) => [l.lane, l.n, l.km ?? 0, l.dur ?? 0, l.cost]) }}>
        <Table rows={lanes} rowKey={(l) => l.lane} columns={[{ key: 'l', header: 'Lane', value: (l) => l.lane }, { key: 'n', header: 'Deliveries', value: (l) => l.n, format: 'int', bar: true }, { key: 'd', header: 'Avg h', value: (l) => l.dur, format: 'h' }]} />
      </Visual>
    </>
  )
}

// ---------------------------------------------------------------- warehouse

export function Warehouse(p: PageProps) {
  const { ds, f, sel, pick } = p
  const sites = ds.sites.filter((s) => (!f.site.length || f.site.includes(s.site)) && (!sel || sel.field !== 'site' || sel.visual === 'occ' || sel.value === s.site))
  const stock = where(ds.stock, { ...f, from: null, to: null }, sel)
  const tasks = where(ds.tasks, f, sel)
  const cap = sum(sites, (s) => s.capacity)
  const used = sum(sites, (s) => s.stored + s.reserved + s.incoming)
  const available = sum(stock, (s) => s.available)
  const span = Math.max(1, ((f.to ?? ds.at) - (f.from ?? ds.minDate)) / 3600)
  const picks = tasks.filter((t) => t.kind === 'pick')
  const avgInv = sum(stock, (s) => s.available + s.reserved) || 1
  const turnover = (picks.length / avgInv) * (24 / span)
  const combos = sites.flatMap((s) => SALES_PRODUCTS.filter((pr) => pr.temp === 'ambient' || SITES.find((x) => x.code === s.site)!.coldRacks).map((pr) => ({ site: s.site, sku: pr.sku, have: stock.filter((x) => x.site === s.site && x.sku === pr.sku).reduce((a, x) => a + x.available, 0) })))
  const shortages = combos.filter((c) => c.have < 3)
  const availability = ratio(combos.filter((c) => c.have > 0).length, combos.length)
  const prep = avg(where(ds.lines, f, sel).filter((l) => l.kind === 'sales'), (l) => l.prepH)
  const forklifts = sum(sites, (s) => s.forklifts)
  const productivity = tasks.length / Math.max(1, forklifts) / span
  const occ = sites.map((s) => ({ key: s.site, label: `${s.site} · ${s.operator === 'NUMILOG' ? 'NUMILOG' : 'Cevital'}`, values: [(s.stored + s.reserved + s.incoming) / Math.max(1, s.capacity)] }))
  const snaps = ds.snapshots.filter((s) => (f.from === null || s.at >= f.from) && (f.to === null || s.at <= f.to))
  const range = hours(f.from ?? ds.minDate, f.to ?? ds.at, 30)
  const cats = ['Sugar', 'Oils', 'Margarine', 'Beverages', 'Packaging']
  const heat = sites.map((s) => ({ site: s.site, name: s.name, ...Object.fromEntries(cats.map((c) => [c, stock.filter((x) => x.site === s.site && x.category === c).reduce((a, x) => a + x.available + x.reserved, 0)])) }) as { site: string; name: string } & Record<string, number>)
  const byOp = (['NUMILOG', 'CEVITAL'] as const).map((op) => {
    const ss = sites.filter((s) => s.operator === op)
    const ts = tasks.filter((t) => t.siteOp === op)
    return { key: op, label: OPERATORS[op].name, values: [ts.length / Math.max(1, sum(ss, (s) => s.forklifts)) / span] }
  })
  return (
    <>
      <Visual id="wh-site" title="Warehouse" className="col-span-12 xl:col-span-8" height={90}>
        <TileSlicer options={SITES.map((s) => ({ key: s.code, label: s.code }))} value={f.site} onChange={(v) => p.setFilters({ site: v })} />
      </Visual>
      <Visual id="wh-period" title="Period (movements)" className="col-span-12 xl:col-span-4" height={90}>
        <DateSlicer min={ds.minDate} max={ds.at} from={f.from} to={f.to} onChange={(from, to) => p.setFilters({ from, to })} />
      </Visual>
      <Visual id="wh-inv" title="Available inventory" className={CARD6} height={110}><Card value={fmt(available, 'int')} label="Pallets free to allocate" /></Visual>
      <Visual id="wh-occ" title="Warehouse occupancy" className={CARD6} height={110}><Card value={fmt(ratio(used, cap), 'pct')} label={`${fmt(used, 'int')} of ${fmt(cap, 'int')} modelled positions`} /></Visual>
      <Visual id="wh-in" title="Incoming and outgoing" className={CARD6} height={110}><Card value={`${sum(sites, (s) => s.openPutaway)} / ${sum(sites, (s) => s.openPicks + s.dispatch)}`} label="Putaways open / picks and dispatch" /></Visual>
      <Visual id="wh-turn" title="Inventory turnover" className={CARD6} height={110}><Card value={`${turnover.toFixed(2)}×`} label="Pallets picked per stocked pallet, per day" /></Visual>
      <Visual id="wh-short" title="Stock shortages" className={CARD6} height={110}><Card value={fmt(shortages.length, 'int')} label="Site and product pairs under 3 pallets" tone={shortages.length ? '#D64550' : undefined} /></Visual>
      <Visual id="wh-avail" title="Product availability" className={CARD6} height={110}><Card value={fmt(availability, 'pct')} label="Site and product pairs in stock" /></Visual>
      <Visual id="wh-occbar" title="Occupancy by warehouse and operator" className="col-span-12 md:col-span-6 xl:col-span-4" height={290} data={{ columns: ['Site', 'Occupancy'], rows: occ.map((o) => [o.label, o.values[0]]) }}>
        <BarChart items={occ} series={['Occupancy']} format="pct" max={1} selected={S(sel, 'site', 'occ')} onPoint={(k) => pick('site', k, 'occ')} />
      </Visual>
      <Visual id="wh-trend" title="Inventory over time" className="col-span-12 md:col-span-6 xl:col-span-4" height={290}>
        <LineChart x={snaps.map((s) => s.at)} area series={[{ name: 'Pallets in stock', values: snaps.map((s) => s.inv) }]} />
      </Visual>
      <Visual id="wh-tasks" title="Warehouse tasks completed per hour" className="col-span-12 xl:col-span-4" height={290}>
        <ColumnChart items={range.map((t) => ({ key: String(t), label: (fmtHour(t)), values: [tasks.filter((x) => x.kind === 'pick' && x.date >= t && x.date < t + 3600).length, tasks.filter((x) => x.kind === 'putaway' && x.date >= t && x.date < t + 3600).length] }))} series={['Picks', 'Putaways']} stacked />
      </Visual>
      <Visual id="wh-heat" title="Stock by warehouse and category (pallets)" className="col-span-12 xl:col-span-6" height={270} data={{ columns: ['Site', ...cats], rows: heat.map((h) => [h.site, ...cats.map((c) => h[c])]) }}>
        <Table rows={heat} rowKey={(h) => h.site} onRow={(h) => pick('site', h.site, 'heat')} selected={S(sel, 'site', 'heat')} columns={[{ key: 's', header: 'Site', value: (h) => `${h.site} ${h.name.replace('NUMILOG ', '')}` }, ...cats.map((c) => ({ key: c, header: c, value: (h: (typeof heat)[number]) => h[c], format: 'int' as const, heat: true }))]} />
      </Visual>
      <Visual id="wh-prep" title="Order preparation and productivity" className="col-span-12 md:col-span-6 xl:col-span-3" height={270}>
        <div className="grid h-full grid-rows-2">
          <Card value={fmt(prep, 'h')} label="Average release to ready for transport" />
          <Card value={productivity.toFixed(2)} label="Tasks per forklift per hour" />
        </div>
      </Visual>
      <Visual id="wh-numi" title="NUMILOG warehouse performance" subtitle="Tasks per forklift per hour, by operator" className="col-span-12 md:col-span-6 xl:col-span-3" height={270}>
        <BarChart items={byOp} series={['Tasks per forklift hour']} colors={['#293D94', '#E8B800']} format="num" />
      </Visual>
      <Visual id="wh-shortlist" title="Stock shortages detail" className="col-span-12" height={200} data={{ columns: ['Site', 'SKU', 'Available'], rows: shortages.map((s) => [s.site, s.sku, s.have]) }}>
        <Table rows={shortages} rowKey={(s) => `${s.site}${s.sku}`} columns={[{ key: 's', header: 'Site', value: (s) => s.site }, { key: 'k', header: 'Product', value: (s) => PRODUCTS.find((x) => x.sku === s.sku)?.name }, { key: 'a', header: 'Available pallets', value: (s) => s.have, format: 'int', color: (s) => (s.have === 0 ? '#D64550' : undefined) }]} />
      </Visual>
    </>
  )
}

const fmtHour = (t: number) => {
  const h = Math.floor((t % 86400) / 3600)
  return `${String(h).padStart(2, '0')}:00`
}

// ---------------------------------------------------------------- distribution

export function Distribution(p: PageProps) {
  const { ds, f, sel, pick } = p
  const L = (v?: string) => where(ds.lines, f, sel, v).filter((l) => l.kind === 'sales')
  const lines = L()
  const delivered = lines.filter((l) => l.delivered)
  const mapVals = new Map<number, number>()
  for (const l of L('map').filter((x) => x.delivered)) mapVals.set(l.wilaya, (mapVals.get(l.wilaya) ?? 0) + l.pallets)
  const geo = useDrill(['Region', 'Wilaya'])
  const vol = geoItems(L('vol'), geo.level, geo.path, (r) => [sum(r.filter((x) => x.delivered), (x) => x.pallets)])
  const demand = REGIONS.map((r) => ({ key: r, label: r, values: [sum(L('dem').filter((x) => x.region === r), (x) => x.pallets), sum(L('dem').filter((x) => x.region === r && x.delivered), (x) => x.pallets)] }))
  const customers = [...groupBy(L('cust'), (l) => l.customer).entries()].map(([k, v]) => {
    const os = [...groupBy(v, (l) => l.orderId).values()].map((g) => g[0])
    const d = os.filter((o) => o.delivered)
    return { name: k, channel: v[0].channel, orders: os.length, pallets: sum(v, (x) => x.pallets), revenue: sum(v.filter((x) => x.delivered), (x) => x.value), onTime: ratio(d.filter((o) => o.onTime).length, d.length), lead: avg(d, (o) => o.leadH) }
  }).sort((a, b) => b.revenue - a.revenue)
  const channels = [...groupBy(L('chan'), (l) => l.channel).entries()].map(([k, v]) => ({ key: k, label: k, value: sum(v, (x) => x.pallets) }))
  const cats = ['Sugar', 'Oils', 'Margarine', 'Beverages']
  const catRegion = REGIONS.map((r) => ({ key: r, label: r, values: cats.map((c) => sum(L('cr').filter((x) => x.region === r && x.category === c), (x) => x.pallets)) }))
  const ships = where(ds.ships, f, sel).filter((s) => s.kind === 'sales' && s.delivered)
  const cost = sum(ships, (s) => s.cost)
  const pallets = sum(ships, (s) => s.pallets)
  const wMenu = useWilayaMenu(p)
  return (
    <>
      <Visual id="di-cov" title="Geographical coverage" className={CARD} height={110}><Card value={`${new Set(delivered.map((l) => l.wilaya)).size} / 58`} label="Wilayas delivered in the period" /></Visual>
      <Visual id="di-cost" title="Distribution cost" className={CARD} height={110}><Card value={fmt(ratio(cost, pallets), 'dzd')} label="Freight per delivered pallet" /></Visual>
      <Visual id="di-eff" title="Regional delivery efficiency" className={CARD} height={110}><Card value={fmt(ratio(pallets * 100, sum(ships, (s) => s.km)), 'num')} label="Pallets per 100 km driven" /></Visual>
      <Visual id="di-lead" title="Average order lead time" className={CARD} height={110}><Card value={fmt(avg(delivered, (l) => l.leadH), 'h')} label="Order to proof of delivery" /></Visual>
      <Visual id="di-map" title="Delivered pallets by wilaya" subtitle="Linked to the 3D map: right-click a bubble" className="col-span-12 xl:col-span-6" height={360} data={{ columns: ['Wilaya', 'Pallets'], rows: [...mapVals.entries()].map(([k, v]) => [wilayaName(k), v]) }}>
        <MapVisual values={mapVals} selected={sel?.field === 'wilaya' && sel.visual === 'map' ? Number(sel.value) : null} onPoint={(c) => pick('wilaya', String(c), 'map')} onContext={wMenu} />
      </Visual>
      <Visual id="di-vol" title="Distribution volume" subtitle="Delivered pallets" drill={geo.drill} className="col-span-12 md:col-span-6 xl:col-span-3" height={360} data={{ columns: [geo.levels[geo.level], 'Pallets'], rows: vol.map((v) => [v.label, v.values[0]]) }}>
        <BarChart items={vol} series={['Pallets']} selected={S(sel, geo.level ? 'wilaya' : 'region', 'vol')} onPoint={(k) => (geo.mode && geo.into(k) ? undefined : pick(geo.level ? 'wilaya' : 'region', k, 'vol'))} onContext={geo.level ? (k, e) => wMenu(Number(k), e) : undefined} />
      </Visual>
      <Visual id="di-chan" title="Distribution channel performance" className="col-span-12 md:col-span-6 xl:col-span-3" height={360}>
        <Donut items={channels} selected={S(sel, 'channel', 'chan')} onPoint={(k) => pick('channel', k, 'chan')} />
      </Visual>
      <Visual id="di-dem" title="Regional demand and deliveries" subtitle="Pallets ordered and delivered" className="col-span-12 md:col-span-6 xl:col-span-4" height={270}>
        <ColumnChart items={demand} series={['Ordered', 'Delivered']} selected={S(sel, 'region', 'dem')} onPoint={(k) => pick('region', k, 'dem')} />
      </Visual>
      <Visual id="di-cat" title="Product distribution by category" className="col-span-12 md:col-span-6 xl:col-span-4" height={270}>
        <ColumnChart items={catRegion} series={cats} stacked selected={S(sel, 'region', 'cr')} onPoint={(k) => pick('region', k, 'cr')} />
      </Visual>
      <Visual id="di-cust" title="Distributor performance" className="col-span-12 xl:col-span-4" height={270} data={{ columns: ['Customer', 'Channel', 'Orders', 'Pallets', 'Revenue', 'On time', 'Lead h'], rows: customers.map((c) => [c.name, c.channel, c.orders, c.pallets, c.revenue, c.onTime ?? 0, c.lead ?? 0]) }}>
        <Table rows={customers} rowKey={(c) => c.name} selected={S(sel, 'customer', 'cust')} onRow={(c) => pick('customer', c.name, 'cust')} columns={[{ key: 'n', header: 'Customer', value: (c) => c.name }, { key: 'r', header: 'Revenue', value: (c) => c.revenue, format: 'dzd', bar: true }, { key: 'o', header: 'On time', value: (c) => c.onTime, format: 'pct' }]} />
      </Visual>
    </>
  )
}

// ---------------------------------------------------------------- maritime

export function Maritime(p: PageProps) {
  const { ds, f } = p
  const V = ds.voyages.filter((v) => (f.from === null || (v.done ?? ds.at) >= f.from) && (f.to === null || v.date <= f.to))
  const incoming = ds.voyages.filter((v) => v.status === 'at-sea' || v.status === 'scheduled')
  const alongside = ds.voyages.filter((v) => v.status === 'discharging' || v.status === 'anchored')
  const bulk = V.filter((v) => v.unit === 't')
  const boxes = V.filter((v) => v.unit === 'containers')
  const dischargeNow = alongside.filter((v) => v.status === 'discharging')
  const D = where(ds.decls, f, null).filter((d) => d.port)
  const from = f.from ?? ds.minDate
  const to = Math.max(f.to ?? ds.at, ds.at)
  const timeline = V.filter((v) => v.arrived || v.status === 'at-sea').map((v) => ({
    key: v.voyage,
    label: `${v.vessel.replace(/^M[VT] /, '')} ${v.voyage}`,
    segments: [
      ...(v.arrived && v.berth && v.berth > v.arrived ? [{ from: v.arrived, to: v.berth, kind: 2, label: 'Waiting at anchor' }] : []),
      ...(v.status === 'anchored' && v.arrived ? [{ from: v.arrived, to: ds.at, kind: 2, label: 'Waiting at anchor' }] : []),
      ...(v.berth ? [{ from: v.berth, to: v.done ?? ds.at, kind: 0, label: 'Alongside, discharging' }] : []),
      ...(v.status === 'at-sea' ? [{ from: Math.max(from, ds.at - 6 * 3600), to: ds.at, kind: 1, label: 'At sea, Mediterranean leg' }] : []),
    ],
  }))
  return (
    <>
      <Visual id="ma-in" title="Incoming vessels" className={CARD6} height={110}><Card value={fmt(incoming.length, 'int')} label="At sea or scheduled" /></Visual>
      <Visual id="ma-ship" title="Maritime shipments" className={CARD6} height={110}><Card value={fmt(V.filter((v) => v.status === 'completed').length, 'int')} label="Voyages completed in the period" /></Visual>
      <Visual id="ma-port" title="Port operations" className={CARD6} height={110}><Card value={fmt(alongside.length, 'int')} label="Vessels alongside or at anchor" /></Visual>
      <Visual id="ma-qty" title="Imported quantities" className={CARD6} height={110}><Card value={fmt(sum(bulk, (v) => (v.status === 'completed' ? v.discharged : 0)), 't')} label={`Bulk · ${sum(boxes, (v) => (v.status === 'completed' ? v.discharged : 0))} Cevital containers`} /></Visual>
      <Visual id="ma-wait" title="Port waiting time" className={CARD6} height={110}><Card value={fmt(avg(V, (v) => v.waitH), 'h')} label="Arrival to berth, average" /></Visual>
      <Visual id="ma-clr" title="Customs clearance duration" className={CARD6} height={110}><Card value={fmt(avg(D.filter((d) => d.flow === 'import'), (d) => d.durH), 'h')} label="Registration to release note" /></Visual>
      <Visual id="ma-time" title="Vessel calls" subtitle="Blue alongside · orange waiting · dark blue at sea" className="col-span-12 xl:col-span-8" height={280}>
        <TimelineChart rows={timeline} from={from} to={to} />
      </Visual>
      <Visual id="ma-prog" title="Cargo unloading progress" className="col-span-12 md:col-span-6 xl:col-span-4" height={280} data={{ columns: ['Voyage', 'Progress'], rows: dischargeNow.map((v) => [v.voyage, v.progress]) }}>
        {dischargeNow.length ? <BarChart items={dischargeNow.map((v) => ({ key: v.voyage, label: `${v.vessel.replace(/^M[VT] /, '')}`, values: [v.progress] }))} series={['Discharged']} format="pct" max={1} /> : <Card value="0" label="No vessel discharging now" />}
      </Visual>
      <Visual id="ma-vol" title="Imported quantity by voyage" className="col-span-12 md:col-span-6 xl:col-span-6" height={260}>
        <BarChart items={bulk.filter((v) => v.discharged > 0).map((v) => ({ key: v.voyage, label: `${v.voyage} ${v.vessel.replace(/^M[VT] /, '')}`, values: [v.discharged] }))} series={['Tonnes']} format="t" />
      </Visual>
      <Visual id="ma-cost" title="Maritime logistics costs (simulated)" className="col-span-12 md:col-span-6 xl:col-span-6" height={260} data={{ columns: ['Voyage', 'Vessel', 'Port', 'Status', 'Cost DZD'], rows: V.map((v) => [v.voyage, v.vessel, v.port, v.status, v.cost]) }}>
        <Table rows={V} rowKey={(v) => v.voyage} columns={[{ key: 'v', header: 'Voyage', value: (v) => `${v.voyage} ${v.vessel}` }, { key: 'p', header: 'Port', value: (v) => v.port }, { key: 's', header: 'Status', value: (v) => v.status }, { key: 'w', header: 'Wait', value: (v) => v.waitH, format: 'h' }, { key: 'c', header: 'Freight and dues', value: (v) => v.cost, format: 'dzd', bar: true }]} total={['Total', '', '', null, sum(V, (v) => v.cost)]} />
      </Visual>
    </>
  )
}

// ---------------------------------------------------------------- customs

export function Customs(p: PageProps) {
  const { ds, f, sel, pick } = p
  const D = (v?: string) => where(ds.decls, f, sel, v)
  const d = D()
  const pending = d.filter((x) => !x.released && x.status !== 'rejected')
  const released = d.filter((x) => x.released)
  const duties = sum(d, (x) => x.dd + x.tva)
  const circuits = (['green', 'orange', 'red'] as const).map((c) => ({ key: c, label: CIRCUIT[c].label, value: D('circ').filter((x) => x.circuit === c).length, color: CIRCUIT[c].color }))
  const funnel = WORKFLOW.map((w) => ({ key: w.status[0], label: w.label, value: D('wf').filter((x) => w.status.includes(x.status as never) || WORKFLOW.findIndex((z) => z.status.includes(x.status as never)) > WORKFLOW.indexOf(w)).length }))
  const chapters = [...groupBy(D('hs'), (x) => x.hsChapter).entries()].map(([k, v]) => ({ key: k, label: TARIFF.find((t) => t.code.startsWith(k))?.chapter ?? k, values: [sum(v, (x) => x.dd), sum(v, (x) => x.tva)] }))
  const snaps = ds.snapshots.filter((s) => (f.from === null || s.at >= f.from) && (f.to === null || s.at <= f.to))
  return (
    <>
      <Visual id="cu-reg" title="Registered declarations" className={CARD} height={110}><Card value={fmt(d.length, 'int')} label={`${d.filter((x) => x.flow === 'import').length} import · ${d.filter((x) => x.flow === 'export').length} export`} /></Visual>
      <Visual id="cu-pend" title="Pending declarations" className={CARD} height={110}><Card value={fmt(pending.length, 'int')} label="Not yet released" /></Visual>
      <Visual id="cu-clr" title="Cleared shipments" className={CARD} height={110}><Card value={fmt(released.length, 'int')} label="Release note issued" tone="#1AAB40" /></Visual>
      <Visual id="cu-dur" title="Customs processing duration" className={CARD} height={110}><Card value={fmt(avg(d, (x) => x.durH), 'h')} label="Registration to release, average" /></Visual>
      <Visual id="cu-insp" title="Inspection status" className={CARD} height={110}><Card value={fmt(d.filter((x) => x.inspected).length, 'int')} label={`${d.filter((x) => x.circuit === 'red').length} physical · ${d.filter((x) => x.circuit === 'orange').length} documentary`} /></Visual>
      <Visual id="cu-tax" title="Duties and taxes (simulated)" className={CARD} height={110}><Card value={fmt(duties, 'dzd')} label={`Duty ${fmt(sum(d, (x) => x.dd), 'dzd')} · VAT ${fmt(sum(d, (x) => x.tva), 'dzd')}`} /></Visual>
      <Visual id="cu-rel" title="Released cargo" className={CARD} height={110}><Card value={fmt(sum(released.filter((x) => x.unit === 't'), (x) => x.qty), 't')} label={`and ${sum(released.filter((x) => x.unit === 'pallets'), (x) => x.qty)} pallets`} /></Visual>
      <Visual id="cu-delay" title="Customs-related logistics delay" className={CARD} height={110}><Card value={fmt(avg(d, (x) => x.delayH), 'h')} label="Berthing to release note, average" /></Visual>
      <Visual id="cu-circ" title="Declarations by circuit" className="col-span-12 md:col-span-6 xl:col-span-4" height={270}>
        <Donut items={circuits} selected={S(sel, 'circuit', 'circ')} onPoint={(k) => pick('circuit', k, 'circ')} />
      </Visual>
      <Visual id="cu-wf" title="Clearance workflow" subtitle="Declarations that reached each stage" className="col-span-12 md:col-span-6 xl:col-span-4" height={270}>
        <Funnel stages={funnel} />
      </Visual>
      <Visual id="cu-hs" title="Duties and taxes by tariff chapter" className="col-span-12 xl:col-span-4" height={270}>
        <ColumnChart items={chapters} series={['Customs duty', 'VAT']} stacked format="dzd" />
      </Visual>
      <Visual id="cu-trend" title="Declarations in progress over time" className="col-span-12 md:col-span-5" height={250}>
        <LineChart x={snaps.map((s) => s.at)} series={[{ name: 'In progress', values: snaps.map((s) => s.customs) }, { name: 'Bonded tonnes ÷ 1,000', values: snaps.map((s) => s.bonded / 1000) }]} />
      </Visual>
      <Visual id="cu-list" title="Declarations" subtitle="Select a row to open it in ALCES" className="col-span-12 md:col-span-7" height={250} data={{ columns: ['Declaration', 'Flow', 'Status', 'Circuit', 'Port', 'Value', 'Duties', 'Hours'], rows: d.map((x) => [x.id, x.flow, x.status, x.circuit, x.port, x.value, x.dd + x.tva, x.durH ?? '']) }}>
        <Table rows={d} rowKey={(x) => x.id} onRow={(x) => openDeclaration(x.id)} columns={[{ key: 'id', header: 'Declaration', value: (x) => x.id }, { key: 's', header: 'Status', value: (x) => DECL_STATUS[x.status as keyof typeof DECL_STATUS]?.label }, { key: 'c', header: 'Circuit', value: (x) => x.circuit, color: (x) => (x.circuit in CIRCUIT ? CIRCUIT[x.circuit as 'green'].color : undefined) }, { key: 'v', header: 'Customs value', value: (x) => x.value, format: 'dzd' }, { key: 't', header: 'Duties', value: (x) => x.dd + x.tva, format: 'dzd', bar: true }, { key: 'h', header: 'Hours', value: (x) => x.durH, format: 'h' }]} />
      </Visual>
    </>
  )
}

// ---------------------------------------------------------------- NUMILOG

export function Numilog(p: PageProps) {
  const { ds, f, sel, pick } = p
  const ships = where(ds.ships, f, sel)
  const own = ships.filter((s) => s.carrier === 'NUMILOG')
  const done = ships.filter((s) => s.delivered)
  const active = ships.filter((s) => ['assigned', 'loading', 'in-transit'].includes(s.status))
  const sites = ds.sites.filter((s) => s.operator === 'NUMILOG')
  const tasks = where(ds.tasks, f, sel).filter((t) => t.siteOp === 'NUMILOG')
  const span = Math.max(1, ((f.to ?? ds.at) - (f.from ?? ds.minDate)) / 3600)
  const decls = where(ds.decls, f, null)
  const base = [...groupBy(ships, (s) => s.site).entries()].map(([k, v]) => ({ key: k, label: k, values: [v.filter((x) => x.carrier === 'NUMILOG').length, v.filter((x) => x.carrier === 'PARTNER').length] })).sort((a, b) => b.values[0] + b.values[1] - a.values[0] - a.values[1])
  const cover = new Map<number, number>()
  for (const s of done) cover.set(s.wilaya, (cover.get(s.wilaya) ?? 0) + s.pallets)
  const wMenu = useWilayaMenu(p)
  const ot = ratio(done.filter((s) => s.onTime).length, done.filter((s) => s.onTime !== undefined).length)
  return (
    <>
      <Visual id="nu-missions" title="Missions completed" className={CARD6} height={110}><Card value={fmt(done.length, 'int')} label={`${own.filter((s) => s.delivered).length} with NUMILOG own trucks`} /></Visual>
      <Visual id="nu-active" title="Active missions" className={CARD6} height={110}><Card value={fmt(active.length, 'int')} label="Assigned, loading or on the road" /></Visual>
      <Visual id="nu-ot" title="On-time rate" className={CARD6} height={110}><Card value={fmt(ot, 'pct')} label="NUMILOG as responsible operator" /></Visual>
      <Visual id="nu-km" title="Distance and fuel" className={CARD6} height={110}><Card value={fmt(sum(done, (s) => s.km), 'km')} label={`${fmt(sum(done, (s) => s.fuel), 'L')} diesel`} /></Visual>
      <Visual id="nu-wh" title="NUMILOG-operated warehouses" className={CARD6} height={110}><Card value={`${sites.length}`} label={`${fmt(tasks.length / span, 'num')} tasks per hour`} /></Visual>
      <Visual id="nu-ff" title="Freight forwarding, customs files" className={CARD6} height={110}><Card value={fmt(decls.length, 'int')} label={`${decls.filter((d) => d.released).length} released`} /></Visual>
      <Visual id="nu-base" title="Missions by origin and carrier" className="col-span-12 md:col-span-6 xl:col-span-4" height={290}>
        <BarChart items={base} series={['NUMILOG own means', 'Partner carriers']} stacked colors={['#293D94', '#8B9098']} selected={S(sel, 'site', 'base')} onPoint={(k) => pick('site', k, 'base')} />
      </Visual>
      <Visual id="nu-map" title="NUMILOG delivery coverage" className="col-span-12 md:col-span-6 xl:col-span-4" height={290}>
        <MapVisual values={cover} onPoint={(c) => pick('wilaya', String(c), 'nmap')} selected={sel?.field === 'wilaya' ? Number(sel.value) : null} onContext={wMenu} />
      </Visual>
      <Visual id="nu-sites" title="NUMILOG warehouse activity" className="col-span-12 xl:col-span-4" height={290} data={{ columns: ['Site', 'Occupancy', 'Open picks', 'Open putaways'], rows: sites.map((s) => [s.site, (s.stored + s.reserved) / s.capacity, s.openPicks, s.openPutaway]) }}>
        <Table rows={sites} rowKey={(s) => s.site} onRow={(s) => pick('site', s.site, 'nsites')} selected={S(sel, 'site', 'nsites')} columns={[{ key: 's', header: 'Site', value: (s) => s.name.replace('NUMILOG ', '') }, { key: 'o', header: 'Occupancy', value: (s) => (s.stored + s.reserved + s.incoming) / Math.max(1, s.capacity), format: 'pct', bar: true }, { key: 'p', header: 'Picks', value: (s) => s.openPicks, format: 'int' }, { key: 'u', header: 'Putaways', value: (s) => s.openPutaway, format: 'int' }]} />
      </Visual>
      <Visual id="nu-list" title="Current NUMILOG missions" subtitle="Select a row to open it in the TMS" className="col-span-12" height={220}>
        <Table rows={active} rowKey={(s) => s.id} onRow={(s) => openShipment(s.id)} columns={[{ key: 'i', header: 'Mission', value: (s) => s.id }, { key: 'l', header: 'Lane', value: (s) => s.lane }, { key: 'c', header: 'Carrier', value: (s) => (s.carrier === 'NUMILOG' ? 'NUMILOG' : 'Partner') }, { key: 't', header: 'Truck', value: (s) => s.truck }, { key: 'k', header: 'Kind', value: (s) => s.kind }, { key: 's', header: 'Status', value: (s) => s.status }, { key: 'p', header: 'Pallets', value: (s) => s.pallets, format: 'int' }]} />
      </Visual>
    </>
  )
}

// ---------------------------------------------------------------- drill-through: wilaya details

export function WilayaDetail(p: PageProps) {
  const { ds, f } = p
  const code = f.wilaya[0]
  if (!code) return <div className="col-span-12 rounded bg-white p-6 text-sm text-[#605E5C]">Right-click a wilaya on any map, column or matrix and choose Drill through to open this page.</div>
  const lines = where(ds.lines, f, null).filter((l) => l.kind === 'sales')
  const ships = where(ds.ships, f, null)
  const os = [...groupBy(lines, (l) => l.orderId).values()].map((g) => g[0])
  const d = os.filter((o) => o.delivered)
  const products = [...groupBy(lines, (l) => l.sku).entries()].map(([k, v]) => ({ key: k, label: PRODUCTS.find((x) => x.sku === k)?.name ?? k, values: [sum(v, (x) => x.pallets)] })).sort((a, b) => b.values[0] - a.values[0])
  const custs = CUSTOMERS.filter((c) => c.wilayaCode === code)
  return (
    <>
      <div className="col-span-12 flex flex-wrap items-center justify-between gap-2 rounded-[4px] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
        <div>
          <div className="text-[11px] text-[#605E5C]">Drill-through · {regionOf(code)} region</div>
          <div className="text-lg font-semibold text-[#252423]">{wilayaName(code)} ({code})</div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => showWilaya(code)} className="rounded-[2px] border border-[#C8C6C4] px-3 py-1 text-[12px] text-[#252423] hover:bg-[#F3F2F1]">Show on the 3D map</button>
          <button type="button" onClick={() => { p.setFilters({ wilaya: [] }); p.go('distribution') }} className="rounded-[2px] bg-[#118DFF] px-3 py-1 text-[12px] font-semibold text-white hover:bg-[#0F7FE6]">Back to Distribution</button>
        </div>
      </div>
      <Visual id="wd-o" title="Orders" className={CARD} height={110}><Card value={fmt(os.length, 'int')} label={`${d.length} delivered`} /></Visual>
      <Visual id="wd-p" title="Pallets ordered" className={CARD} height={110}><Card value={fmt(sum(lines, (l) => l.pallets), 'int')} label="All sales orders" /></Visual>
      <Visual id="wd-r" title="Revenue" className={CARD} height={110}><Card value={fmt(sum(lines.filter((l) => l.delivered), (l) => l.value), 'dzd')} label="Delivered value" /></Visual>
      <Visual id="wd-t" title="On time" className={CARD} height={110}><Card value={fmt(ratio(d.filter((o) => o.onTime).length, d.length), 'pct')} label={`Lead time ${fmt(avg(d, (o) => o.leadH), 'h')}`} /></Visual>
      <Visual id="wd-prod" title="Products delivered" className="col-span-12 md:col-span-6" height={260}><BarChart items={products} series={['Pallets']} /></Visual>
      <Visual id="wd-cust" title="Customers in this wilaya" className="col-span-12 md:col-span-6" height={260}>
        <Table rows={custs} rowKey={(c) => c.id} columns={[{ key: 'n', header: 'Customer', value: (c) => c.name }, { key: 'c', header: 'Channel', value: (c) => c.channel }, { key: 'o', header: 'Orders', value: (c) => os.filter((o) => o.customer === c.name).length, format: 'int' }]} />
      </Visual>
      <Visual id="wd-ship" title="Transport missions to this wilaya" className="col-span-12" height={220}>
        <Table rows={ships} rowKey={(s) => s.id} onRow={(s) => openShipment(s.id)} columns={[{ key: 'i', header: 'Mission', value: (s) => s.id }, { key: 'l', header: 'Lane', value: (s) => s.lane }, { key: 'c', header: 'Carrier', value: (s) => s.carrier }, { key: 's', header: 'Status', value: (s) => s.status }, { key: 'k', header: 'Km', value: (s) => s.km, format: 'km' }, { key: 'd', header: 'Hours', value: (s) => s.durH, format: 'h' }]} />
      </Visual>
    </>
  )
}
