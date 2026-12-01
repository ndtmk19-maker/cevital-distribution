import { ArrowRight, CheckCircle, Circle, FileText, Info, MagnifyingGlass, Seal, Star, Stamp, TreeStructure, Truck, Warehouse, X } from '@phosphor-icons/react'
import { useMemo, useState, type ReactNode } from 'react'
import { DZD, PORTS, PRODUCT_BY_SKU, SALES_PRODUCTS, SITES, SITE_BY_ID, VESSEL_BY_ID } from '../../ops/catalog'
import { CIRCUIT, DECL_STATUS, WORKFLOW, advance, assess, createFromForm, fxToDzd, missingDocs, nextStep, rejectDeclaration, reviewDocument, submitDocument, validateForm, type DeclarationForm } from '../../ops/customs'
import { COUNTRIES, DECLARANT, DOC_TYPES, FX, IMPORTER, SUPPORTING_DOCS, TARIFF, TARIFF_BY_CODE, ALCES_ACCESSED, type DocType } from '../../ops/customsData'
import { availableAt, useModel, type CustomsDoc, type Declaration, type Manifest } from '../../ops/model'
import { openBi, openOrder, openShipment, openTrace, openVessel } from '../../ops/nav'
import { placeName } from '../../ops/places'
import { formatClock } from '../../sim/engine'
import { useLang } from '../../i18n'
import { useApp, type CustomsView } from '../../store'
import { cx } from '../../components/ui'
import { ScenarioPanel } from '../../components/ScenarioPanel'

const NAVY = '#224870'
const time = (t?: number) => (t ? formatClock(t).replace('Day ', 'D') : '—')

const MENU: { id: CustomsView; label: string; fr: string; group: string }[] = [
  { id: 'home', label: 'Operations center', fr: 'Tableau de bord', group: 'Portal' },
  { id: 'manifests', label: 'Port calls and manifests', fr: 'Comptes d’escale · Manifestes', group: 'Cargo' },
  { id: 'declarations', label: 'Detailed declarations', fr: 'Déclarations en détail', group: 'Clearance' },
  { id: 'new', label: 'Create a declaration', fr: 'Établir la déclaration', group: 'Clearance' },
  { id: 'documents', label: 'Attached documents', fr: 'Documents joints', group: 'Clearance' },
  { id: 'control', label: 'Risk and inspections', fr: 'Circuits · Visites physiques', group: 'Risk management' },
  { id: 'payments', label: 'Payment notices and receipts', fr: 'Avis de paiement · Quittances', group: 'Collection' },
  { id: 'release', label: 'Release notes', fr: 'Bons à enlever', group: 'Release' },
  { id: 'tariff', label: 'Tariff and exchange rates', fr: 'Code SH · Taux de change', group: 'Reference' },
]

/** French ALCES term shown under the English label, except when the interface is already French. */
function Fr({ children, className }: { children: ReactNode; className?: string }) {
  const lang = useLang((s) => s.lang)
  if (lang === 'fr') return null
  return (
    <span translate="no" lang="fr" className={cx('block text-[11px] italic opacity-75', className)}>
      {children}
    </span>
  )
}

export function AlcesWorkspace() {
  const view = useApp((s) => s.customsView)
  const set = useApp((s) => s.set)
  const m = useModel()
  const pending = m.declarations.filter((d) => !['released', 'transferred', 'closed', 'rejected', 'draft'].includes(d.status)).length
  return (
    <div className="pointer-events-auto flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-[#F2F2F2] text-[#2B2B2B]" style={{ fontFamily: "'Segoe UI', 'DejaVu Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif" }}>
      <header className="flex h-14 shrink-0 items-center gap-3 px-4 text-white" style={{ background: NAVY }}>
        <span className="inline-flex size-9 items-center justify-center rounded-full border-2 border-[#C9B458] text-[#E6D27A]" aria-hidden>
          <Seal size={20} weight="fill" />
        </span>
        <div className="leading-tight" translate="no">
          <div className="text-lg font-bold tracking-[0.18em]">
            ALCES<sup className="ms-1 text-[10px] tracking-normal text-[#E6D27A]">SIM</sup>
          </div>
          <div className="text-[10px] font-semibold tracking-wider text-white/70">SIMULATED CUSTOMS PORTAL</div>
        </div>
        <p className="hidden text-[11px] text-white/70 lg:block">Educational simulation inspired by the public ALCES external portal. Not connected to the Algerian customs administration (DGD); no real declaration is submitted.</p>
        <div className="ms-auto flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1 text-[12px]">
          <span className="size-2 rounded-full bg-[#7FD18B]" />
          <span translate="no">NUMILOG</span>
          <span className="text-white/70">· {DECLARANT.role}</span>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="scroll-thin hidden w-56 shrink-0 flex-col gap-2 overflow-y-auto p-3 text-white md:flex" style={{ background: 'linear-gradient(180deg,#3C77AC 0%,#36658E 100%)' }}>
          <button type="button" onClick={() => set({ customsView: 'new' })} className="rounded bg-[#2C5B86] px-3 py-2 text-center text-[12px] font-semibold uppercase tracking-wide hover:bg-[#244D73]">
            Create a declaration
            <Fr className="not-italic">Établir la déclaration</Fr>
          </button>
          <button type="button" onClick={() => set({ customsView: 'declarations' })} className="rounded bg-[#2C5B86] px-3 py-2 text-center text-[12px] font-semibold uppercase tracking-wide hover:bg-[#244D73]">
            Track declarations
            <span className="mt-0.5 block text-[11px] font-normal normal-case text-white/80">{`${pending} in progress`}</span>
          </button>
          <div className="-mx-3 mt-2 px-3 py-2 text-[12px] font-semibold tracking-wide uppercase" style={{ background: NAVY }}>
            Main navigation
            <Fr className="not-italic font-normal">Navigation principale</Fr>
          </div>
          <nav aria-label="ALCES navigation" className="flex flex-col">
            {MENU.map((i, n) => (
              <div key={i.id}>
                {(n === 0 || MENU[n - 1].group !== i.group) && <div className="mt-2 mb-0.5 text-[10px] font-semibold tracking-wider text-white/60 uppercase">{i.group}</div>}
                <button type="button" aria-current={view === i.id ? 'page' : undefined} onClick={() => set({ customsView: i.id })} className={cx('w-full rounded px-2 py-1.5 text-start text-[13px]', view === i.id ? 'bg-white text-[#224870] font-semibold' : 'text-white hover:bg-white/10')}>
                  {i.label}
                  <Fr>{i.fr}</Fr>
                </button>
              </div>
            ))}
          </nav>
        </aside>
        <main className="scroll-thin min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
          <div className="mb-3 flex gap-1 overflow-x-auto md:hidden scroll-thin">
            {MENU.map((i) => (
              <button key={i.id} type="button" onClick={() => set({ customsView: i.id })} className={cx('shrink-0 rounded px-2 py-1 text-xs', view === i.id ? 'bg-[#224870] text-white' : 'bg-white')}>
                {i.label}
              </button>
            ))}
          </div>
          {view === 'home' && <Home />}
          {view === 'manifests' && <Manifests />}
          {view === 'declarations' && <Declarations />}
          {view === 'new' && <NewDeclaration />}
          {view === 'documents' && <Documents />}
          {view === 'control' && <Control />}
          {view === 'payments' && <Payments />}
          {view === 'release' && <Release />}
          {view === 'tariff' && <Tariff />}
        </main>
      </div>
      <footer className="flex h-8 shrink-0 items-center justify-between bg-[#343A40] px-4 text-[11px] text-white/70">
        <span>Simulation · Cevital Distribution Simulator (educational project)</span>
        <span>Terminology and workflow from the public ALCES portal, read {ALCES_ACCESSED}. ALCES states it follows the WCO standard.</span>
      </footer>
    </div>
  )
}

// ---------------------------------------------------------------- building blocks

function Title({ children, fr, action }: { children: ReactNode; fr?: string; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-2">
      <h2 className="flex items-start gap-2 text-[15px] font-bold tracking-wide text-[#3A3A3A] uppercase">
        <Star size={16} className="mt-0.5 shrink-0 text-[#5C7895]" />
        <span>
          {children}
          {fr && <Fr className="font-normal normal-case">{fr}</Fr>}
        </span>
      </h2>
      {action}
    </div>
  )
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('rounded-lg bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.08)]', className)}>{children}</section>
}

function Btn({ children, onClick, tone = 'primary', disabled, title }: { children: ReactNode; onClick: () => void; tone?: 'primary' | 'secondary' | 'danger' | 'gold'; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        tone === 'primary' && 'bg-[#224870] text-white hover:bg-[#1A3A5C]',
        tone === 'secondary' && 'border border-[#B9C4D0] bg-white text-[#224870] hover:bg-[#EEF3F8]',
        tone === 'danger' && 'border border-[#E3B3B3] bg-white text-[#A33A3A] hover:bg-[#FBEFEF]',
        tone === 'gold' && 'bg-[#AC9D44] text-white hover:bg-[#958738]',
      )}
    >
      {children}
    </button>
  )
}

export function DeclPill({ d }: { d: Declaration }) {
  const s = DECL_STATUS[d.status]
  return (
    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap" style={{ background: `${s.color}22`, color: s.color === '#8FB3FF' ? '#3D63B8' : s.color }}>
      <span className="size-1.5 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  )
}

function CircuitDot({ c }: { c: Declaration['circuit'] }) {
  if (!c) return <span className="text-[11px] text-[#8A8A8A]">—</span>
  return (
    <span className="inline-flex items-center gap-1 text-[12px]">
      <span className="size-2.5 rounded-full" style={{ background: CIRCUIT[c].color }} />
      {CIRCUIT[c].label}
    </span>
  )
}

function Grid<T>({ rows, cols, onRow, selected, rowKey, empty = 'No records.' }: { rows: T[]; cols: { h: string; c: (r: T) => ReactNode; right?: boolean }[]; onRow?: (r: T) => void; selected?: string; rowKey: (r: T) => string; empty?: string }) {
  return (
    <div className="scroll-thin overflow-auto rounded border border-[#DADFE5]">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-white" style={{ background: NAVY }}>
            {cols.map((c) => (
              <th key={c.h} className={cx('px-2 py-1.5 font-semibold whitespace-nowrap', c.right ? 'text-end' : 'text-start')}>{c.h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} className={cx('border-t border-[#E6EAEE] odd:bg-[#F7F9FB]', onRow && 'cursor-pointer hover:bg-[#E8F0F8]', selected === rowKey(r) && '!bg-[#DCE8F4]')}>
              {cols.map((c) => (
                <td key={c.h} className={cx('px-2 py-1.5 whitespace-nowrap', c.right && 'text-end tabular')}>{c.c(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="p-4 text-center text-[12px] text-[#777]">{empty}</div>}
    </div>
  )
}

function Def({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-[#6B7785]">{label}</dt>
      <dd className="truncate text-[13px] text-[#2B2B2B]">{children}</dd>
    </div>
  )
}

const openDecl = (id: string) => {
  const app = useApp.getState()
  app.setCtx({ declarationId: id })
  app.set({ customsView: 'declarations' })
}

// ---------------------------------------------------------------- operations center

function Home() {
  const m = useModel()
  const set = useApp((s) => s.set)
  const d = m.declarations.filter((x) => x.status !== 'draft')
  const released = d.filter((x) => ['released', 'transferred', 'closed'].includes(x.status))
  const dur = released.filter((x) => x.releasedAt && x.lodgedAt).map((x) => (x.releasedAt! - x.lodgedAt!) / 3600)
  const calls = m.manifests.filter((x) => x.status !== 'apured').slice(0, 6)
  const tiles: [string, string, string][] = [
    ['Registered declarations', String(d.length), 'Déclarations enregistrées'],
    ['In progress', String(d.filter((x) => !['released', 'transferred', 'closed', 'rejected'].includes(x.status)).length), 'En cours'],
    ['Release notes issued', String(released.length), 'Bons à enlever'],
    ['Physical inspections', String(d.filter((x) => x.circuit === 'red').length), 'Visites physiques'],
    ['Average clearance time', dur.length ? `${(dur.reduce((a, b) => a + b, 0) / dur.length).toFixed(1)} h` : '—', 'Délai moyen'],
    ['Duties and taxes assessed', DZD(d.reduce((a, x) => a + (x.duties?.total ?? 0), 0)), 'Droits et taxes liquidés'],
  ]
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-4">
        <Title fr="Tableau de bord des opérations douanières">Customs operations center</Title>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {tiles.map(([label, value, fr]) => (
            <Panel key={label} className="!p-3">
              <div className="text-[11px] text-[#6B7785]">{label}</div>
              <Fr className="text-[#6B7785]">{fr}</Fr>
              <div className="mt-1 text-xl font-bold text-[#224870] tabular">{value}</div>
            </Panel>
          ))}
        </div>
        <Panel>
          <Title fr="Circuit de dédouanement">Clearance workflow</Title>
          <ol className="grid grid-cols-3 gap-2 md:grid-cols-9">
            {WORKFLOW.map((w, i) => {
              const n = d.filter((x) => w.status.includes(x.status)).length
              return (
                <li key={w.label}>
                  <button type="button" onClick={() => set({ customsView: 'declarations' })} className="w-full rounded border border-[#DADFE5] p-2 text-start hover:bg-[#EEF3F8]">
                    <div className="text-[10px] text-[#6B7785]">{`Step ${i + 1}`}</div>
                    <div className="truncate text-[12px] font-semibold">{w.label}</div>
                    <Fr className="truncate text-[#6B7785]">{w.fr}</Fr>
                    <div className="mt-1 text-lg font-bold text-[#224870] tabular">{n}</div>
                  </button>
                </li>
              )
            })}
          </ol>
        </Panel>
        <Panel>
          <Title fr="Comptes d’escale en cours" action={<Btn tone="secondary" onClick={() => set({ customsView: 'manifests' })}>All manifests</Btn>}>Current port calls</Title>
          <Grid
            rows={calls}
            rowKey={(x) => x.id}
            onRow={(x) => { useApp.getState().setCtx({ manifestId: x.id }); set({ customsView: 'manifests' }) }}
            cols={[
              { h: 'Manifest', c: (x) => <span className="font-mono">{x.id}</span> },
              { h: 'Vessel', c: (x) => VESSEL_BY_ID[x.vesselId].name },
              { h: 'Port', c: (x) => placeName(x.port) },
              { h: 'Status', c: (x) => MAN_STATUS[x.status] },
              { h: 'Declaration', c: (x) => x.lines[0].declarationId ?? 'Not lodged' },
            ]}
          />
        </Panel>
        <ScenarioPanel light />
      </div>
      <div className="space-y-4">
        <FxPanel />
        <Panel>
          <Title fr="Annonce">Notice</Title>
          <p className="text-[13px] text-[#3A3A3A]">Every declaration here is simulated. The workflow follows the steps and terms visible in the public ALCES portal: manifest, arrival, detailed declaration, admissibility, targeting circuit, control, assessment, receipt, release note and clearance of the manifest.</p>
          <p className="mt-2 text-[12px] text-[#6B7785]">Duty and VAT rates per tariff line, risk scores and timings are simulation values. Rates use the Algerian bands (0, 5, 15, 30 percent duty; 9 and 19 percent VAT) but are not confirmed for these products.</p>
        </Panel>
      </div>
    </div>
  )
}

function FxPanel() {
  return (
    <Panel className="!p-0 overflow-hidden">
      <div className="px-4 pt-4">
        <Title fr="Taux de change">Exchange rates</Title>
      </div>
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-[#3A3A3A]">
            <th className="px-4 py-1 text-start font-semibold">Foreign trade</th>
            <th className="px-2 py-1 text-end font-semibold">Buy</th>
            <th className="px-4 py-1 text-end font-semibold">Sell</th>
          </tr>
        </thead>
        <tbody>
          {FX.map((f) => (
            <tr key={f.code} className="border-t border-[#EEE]">
              <td className="px-4 py-1.5"><span className="me-2 rounded bg-[#EEF3F8] px-1.5 py-0.5 font-mono text-[11px] text-[#224870]">{f.code}</span>{f.name}</td>
              <td className="px-2 py-1.5 text-end text-[#6B7785] tabular">{f.buy.toFixed(4)}</td>
              <td className="px-4 py-1.5 text-end tabular">{f.sell.toFixed(4)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bg-[#6C757D] px-4 py-2 text-[11px] text-white">DZD per unit, as displayed on the ALCES portal ({ALCES_ACCESSED}). Used for customs values in this simulation.</div>
    </Panel>
  )
}

// ---------------------------------------------------------------- manifests

const MAN_STATUS: Record<Manifest['status'], string> = { lodged: 'Lodged before arrival', arrived: 'Arrival registered', discharging: 'Discharge authorised', discharged: 'Discharged', apured: 'Cleared (apuré)' }

function Manifests() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const set = useApp((s) => s.set)
  const sel = m.manifests.find((x) => x.id === ctx.manifestId) ?? m.manifests[0]
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <div>
        <Title fr="Liste des manifestes (Import maritime)">Cargo manifests, maritime import</Title>
        <Grid
          rows={m.manifests}
          rowKey={(x) => x.id}
          selected={sel?.id}
          onRow={(x) => useApp.getState().setCtx({ manifestId: x.id })}
          cols={[
            { h: 'Manifest', c: (x) => <span className="font-mono">{x.id}</span> },
            { h: 'Port call', c: (x) => <span className="font-mono text-[11px]">{x.escale}</span> },
            { h: 'Vessel · voyage', c: (x) => `${VESSEL_BY_ID[x.vesselId].name} · ${x.voyage}` },
            { h: 'Port', c: (x) => placeName(x.port) },
            { h: 'Lodged', c: (x) => time(x.lodgedAt) },
            { h: 'Status', c: (x) => MAN_STATUS[x.status] },
          ]}
        />
      </div>
      {sel && (
        <Panel>
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] text-[#6B7785]">Manifest · {MAN_STATUS[sel.status]}</div>
              <h3 className="font-mono text-lg font-bold text-[#224870]">{sel.id}</h3>
            </div>
            <Btn tone="secondary" onClick={() => openVessel(sel.vesselId)}>Vessel</Btn>
          </div>
          <dl className="mb-3 grid grid-cols-2 gap-2">
            <Def label="Vessel">{VESSEL_BY_ID[sel.vesselId].name}</Def>
            <Def label="Voyage">{sel.voyage}</Def>
            <Def label="Port of arrival">{placeName(sel.port)}</Def>
            <Def label="Port call account">{sel.escale}</Def>
            <Def label="Lodged">{time(sel.lodgedAt)}</Def>
            <Def label="Arrival registered">{time(sel.arrivedAt)}</Def>
          </dl>
          {sel.lines.map((l) => (
            <div key={l.bl} className="mb-3 rounded border border-[#DADFE5] p-3 text-[12px]">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-mono font-semibold">{l.bl}</span>
                <span className="text-[#6B7785]">SH {l.hs}</span>
              </div>
              <div>{l.description}</div>
              <div className="text-[#6B7785]">{l.qty.toLocaleString('en-US')} {l.unit} · consignee {l.consignee}</div>
              {l.containers.length > 0 && <div className="mt-1 font-mono text-[11px] text-[#6B7785]">{l.containers.join(' · ')}</div>}
              <div className="mt-2 flex flex-wrap gap-2">
                {l.declarationId ? (
                  <Btn onClick={() => openDecl(l.declarationId!)}><FileText size={14} /> {l.declarationId}</Btn>
                ) : (
                  <Btn onClick={() => { useApp.getState().setCtx({ manifestId: sel.id }); set({ customsView: 'new' }) }}>Declare this line</Btn>
                )}
                <Btn tone="secondary" onClick={() => openTrace(l.bl)}><TreeStructure size={14} /> Trace</Btn>
              </div>
            </div>
          ))}
          <div className="text-[11px] font-semibold tracking-wide text-[#6B7785] uppercase">Events</div>
          <EventList items={sel.events} />
        </Panel>
      )}
    </div>
  )
}

function EventList({ items }: { items: { at: number; code: string; text: string }[] }) {
  return (
    <ol className="mt-1 space-y-1.5">
      {[...items].reverse().map((e, i) => (
        <li key={i} className="grid grid-cols-[4.5rem_2.5rem_1fr] gap-2 text-[12px]">
          <span className="font-mono text-[#6B7785]">{time(e.at)}</span>
          <span className="font-mono text-[11px] text-[#224870]">{e.code}</span>
          <span>{e.text}</span>
        </li>
      ))}
    </ol>
  )
}

// ---------------------------------------------------------------- declarations

function Declarations() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const [status, setStatus] = useState<string>('all')
  const [flow, setFlow] = useState<string>('all')
  const [q, setQ] = useState('')
  const rows = m.declarations.filter((d) => (status === 'all' || d.status === status) && (flow === 'all' || d.flow === flow) && (!q || `${d.id} ${d.bl ?? ''} ${d.items.map((i) => i.description).join(' ')} ${d.containers.join(' ')}`.toLowerCase().includes(q.toLowerCase())))
  const sel = m.declarations.find((d) => d.id === ctx.declarationId)
  return (
    <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_34rem]">
      <div className="min-w-0">
        <Title fr="Gestion et suivi des déclarations">Declaration tracking</Title>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label className="relative">
            <MagnifyingGlass size={14} className="absolute start-2 top-2 text-[#6B7785]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Declaration, bill of lading, container" aria-label="Search declarations" className="h-8 w-64 rounded border border-[#B9C4D0] bg-white ps-7 pe-2 text-[12px]" />
          </label>
          <select aria-label="Flow" value={flow} onChange={(e) => setFlow(e.target.value)} className="h-8 rounded border border-[#B9C4D0] bg-white px-2 text-[12px]">
            <option value="all">Import and export</option>
            <option value="import">Import</option>
            <option value="export">Export</option>
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded border border-[#B9C4D0] bg-white px-2 text-[12px]">
            <option value="all">All statuses</option>
            {Object.entries(DECL_STATUS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
        <Grid
          rows={rows}
          rowKey={(d) => d.id}
          selected={sel?.id}
          onRow={(d) => openDecl(d.id)}
          empty="No declaration matches."
          cols={[
            { h: 'Declaration', c: (d) => <span className="font-mono">{d.id}</span> },
            { h: 'Flow', c: (d) => (d.flow === 'import' ? 'Import' : 'Export') },
            { h: 'Goods', c: (d) => <span className="block max-w-[14rem] truncate">{d.items.map((i) => i.description).join(', ')}</span> },
            { h: 'Office', c: (d) => PORTS[d.port]?.code ?? d.port },
            { h: 'Circuit', c: (d) => <CircuitDot c={d.circuit} /> },
            { h: 'Registered', c: (d) => time(d.lodgedAt) },
            { h: 'Status', c: (d) => <DeclPill d={d} /> },
          ]}
        />
      </div>
      {sel ? <DeclarationDetail d={sel} /> : <Panel className="grid place-items-center text-center text-[13px] text-[#6B7785]">Select a declaration to see its articles, documents, assessment, control and history.</Panel>}
    </div>
  )
}

function DeclarationDetail({ d }: { d: Declaration }) {
  const m = useModel()
  const [tab, setTab] = useState<'general' | 'items' | 'docs' | 'duties' | 'control' | 'history'>('general')
  const [preview, setPreview] = useState<CustomsDoc | null>(null)
  const next = nextStep(d)
  const missing = missingDocs(d)
  const stage = WORKFLOW.findIndex((w) => w.status.includes(d.status))
  const orders = m.orders.filter((o) => d.orderIds.includes(o.id))
  const est = d.duties ?? assess(d.items, d.flow)
  const close = () => useApp.getState().setCtx({ declarationId: undefined })
  return (
    <Panel className="min-w-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-[#6B7785]">{d.flow === 'import' ? 'Import' : 'Export'} · regime {d.regime} · {d.source === 'auto' ? 'lodged by NUMILOG freight forwarding' : 'entered manually'}{d.sandbox ? ' · practice file, no physical cargo' : ''}</div>
          <h3 className="truncate font-mono text-lg font-bold text-[#224870]">{d.id}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <DeclPill d={d} />
            <CircuitDot c={d.circuit} />
            {d.bae && <span className="rounded bg-[#E6F4EA] px-2 py-0.5 font-mono text-[11px] text-[#1E7B34]">{d.bae}</span>}
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={close} className="rounded p-1 text-[#6B7785] hover:bg-[#EEF3F8]">
          <X size={16} />
        </button>
      </div>
      <ol className="my-3 flex gap-1 overflow-x-auto scroll-thin" aria-label="Workflow">
        {WORKFLOW.map((w, i) => {
          const done = d.status !== 'rejected' && i < stage
          const now = i === stage
          return (
            <li key={w.label} className={cx('min-w-[4.6rem] flex-1 rounded border px-1.5 py-1 text-[10px]', now ? 'border-[#224870] bg-[#EEF3F8]' : 'border-[#E1E5EA]')}>
              <span className="flex items-center gap-1">
                {done ? <CheckCircle size={11} weight="fill" className="text-[#2EA043]" /> : <Circle size={11} className={now ? 'text-[#224870]' : 'text-[#B0B8C2]'} />}
                {i + 1}
              </span>
              <span className={cx('block truncate', done || now ? 'text-[#2B2B2B]' : 'text-[#8A94A0]')}>{w.label}</span>
            </li>
          )
        })}
      </ol>
      <div className="mb-3 flex flex-wrap gap-2">
        {next && (
          <Btn onClick={() => advance(d.id)} title="Performs the next simulated step now. With autopilot on, steps also run on their own when due.">
            <ArrowRight size={14} className="rtl:rotate-180" /> {next}
          </Btn>
        )}
        {d.status === 'control' && (
          <>
            <Btn tone="secondary" onClick={() => advance(d.id, { result: 'conform' })}>Result: conform</Btn>
            <Btn tone="danger" onClick={() => advance(d.id, { result: 'discrepancy' })}>Result: discrepancy</Btn>
          </>
        )}
        {missing.length > 0 && d.status !== 'rejected' && <Btn tone="gold" onClick={() => missing.forEach((x) => submitDocument(d.id, x.type))}>Attach missing documents ({missing.length})</Btn>}
        {!['released', 'transferred', 'closed', 'rejected'].includes(d.status) && <Btn tone="danger" onClick={() => rejectDeclaration(d.id)}>Withdraw</Btn>}
        <Btn tone="secondary" onClick={() => openTrace(d.id)}><TreeStructure size={14} /> Full trace</Btn>
      </div>
      {d.nextAt && m.settings.autopilot && !['released', 'transferred', 'closed', 'rejected', 'draft'].includes(d.status) && <p className="mb-2 text-[11px] text-[#6B7785]">Autopilot: next step due around {time(d.nextAt)}.</p>}
      <div role="tablist" className="mb-3 flex gap-1 border-b border-[#E1E5EA] overflow-x-auto scroll-thin">
        {(
          [
            ['general', 'General'],
            ['items', 'Articles'],
            ['docs', 'Documents'],
            ['duties', 'Assessment'],
            ['control', 'Risk and control'],
            ['history', 'History'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('shrink-0 border-b-2 px-2 py-1.5 text-[12px] font-semibold', tab === k ? 'border-[#224870] text-[#224870]' : 'border-transparent text-[#6B7785] hover:text-[#2B2B2B]')}>
            {l}
            {k === 'docs' && missing.length > 0 && <span className="ms-1 rounded bg-[#FBEFEF] px-1 text-[#A33A3A]">{missing.length}</span>}
          </button>
        ))}
      </div>
      {tab === 'general' && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Def label={d.flow === 'import' ? 'Importer' : 'Exporter'}>{d.party}</Def>
          <Def label="NIF (fictional)">{d.partyNif}</Def>
          <Def label="Declarant">{d.declarant}</Def>
          <Def label="Customs office">{d.office}</Def>
          <Def label="Transport method">{d.transport}</Def>
          <Def label={d.flow === 'import' ? 'Port of arrival' : 'Port of loading'}>{placeName(d.port)}</Def>
          {d.vesselId && <Def label="Vessel · voyage">{VESSEL_BY_ID[d.vesselId].name} · {d.voyage}</Def>}
          {d.bl && <Def label="Bill of lading">{d.bl}</Def>}
          {d.manifestId && <Def label="Manifest">{d.manifestId}</Def>}
          {d.containers.length > 0 && <Def label="Containers">{d.containers.join(', ')}</Def>}
          {d.destSite && <Def label="Destination warehouse">{SITE_BY_ID[d.destSite].name}</Def>}
          {d.originSite && <Def label="Shipping warehouse">{SITE_BY_ID[d.originSite].name}</Def>}
          {d.country && <Def label="Destination country">{COUNTRIES[d.country] ?? d.country}</Def>}
          <Def label="Registered">{time(d.lodgedAt)}</Def>
          <Def label="Released">{time(d.releasedAt)}</Def>
          {orders.length > 0 && (
            <div className="col-span-2">
              <dt className="text-[11px] text-[#6B7785]">Logistics hand-over (ERP and TMS)</dt>
              <dd className="mt-1 flex flex-wrap gap-2">
                {orders.map((o) => (
                  <span key={o.id} className="inline-flex gap-1">
                    <Btn tone="secondary" onClick={() => openOrder(o.id)}><Warehouse size={14} /> {o.id}</Btn>
                    {o.shipmentId && <Btn tone="secondary" onClick={() => openShipment(o.shipmentId!)}><Truck size={14} /> {o.shipmentId}</Btn>}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>
      )}
      {tab === 'items' && (
        <Grid
          rows={d.items}
          rowKey={(i) => i.hs + i.description}
          cols={[
            { h: 'SH code', c: (i) => <span className="font-mono">{i.hs}</span> },
            { h: 'Description', c: (i) => i.description },
            { h: 'Origin', c: (i) => COUNTRIES[i.origin] ?? i.origin },
            { h: 'Quantity', c: (i) => `${i.qty.toLocaleString('en-US')} ${i.unit}`, right: true },
            { h: 'Invoice value', c: (i) => `${Math.round(i.valueFx).toLocaleString('en-US')} ${i.currency}`, right: true },
            { h: 'Value DZD', c: (i) => DZD(i.valueDzd), right: true },
          ]}
        />
      )}
      {tab === 'docs' && (
        <Grid
          rows={d.documents}
          rowKey={(x) => x.type + x.ref}
          cols={[
            { h: 'Document', c: (x) => <span>{DOC_TYPES[x.type].en}<Fr className="text-[#6B7785]">{DOC_TYPES[x.type].fr}</Fr></span> },
            { h: 'Reference', c: (x) => <span className="font-mono text-[11px]">{x.ref}</span> },
            { h: 'Status', c: (x) => <DocStatus s={x.status} /> },
            {
              h: 'Actions',
              c: (x) => (
                <span className="flex gap-1">
                  {x.status !== 'missing' && <Btn tone="secondary" onClick={() => setPreview(x)}>Preview</Btn>}
                  {(x.status === 'missing' || x.status === 'rejected') && <Btn tone="gold" onClick={() => submitDocument(d.id, x.type)}>Attach</Btn>}
                  {x.status === 'submitted' && DOC_TYPES[x.type].required && (
                    <>
                      <Btn tone="secondary" onClick={() => reviewDocument(d.id, x.type, true)}>Validate</Btn>
                      <Btn tone="danger" onClick={() => reviewDocument(d.id, x.type, false)}>Reject</Btn>
                    </>
                  )}
                </span>
              ),
            },
          ]}
        />
      )}
      {tab === 'duties' && (
        <div className="space-y-2 text-[13px]">
          <p className="text-[11px] text-[#6B7785]">{d.duties ? `Assessment notice ${d.avis ?? ''}` : 'Estimate. The assessment is final once the declaration reaches the assessment step.'} All rates are simulated.</p>
          <dl className="grid grid-cols-2 gap-2">
            <Def label="Customs value (CIF)">{DZD(est.customsValue)}</Def>
            <Def label="Customs duty (DD)">{DZD(est.dd)}</Def>
            <Def label="VAT (TVA)">{DZD(est.tva)}</Def>
            <Def label="Total duties and taxes">{DZD(est.total)}</Def>
            <Def label="Payment notice">{d.avis ?? '—'}</Def>
            <Def label="Payment receipt">{d.quittance ?? '—'}</Def>
          </dl>
          {d.items.map((i) => {
            const t = TARIFF_BY_CODE[i.hs]
            return t ? <p key={i.hs} className="text-[12px] text-[#6B7785]">{i.hs} · {t.label}: duty {Math.round(t.dd * 100)}%, VAT {Math.round(t.tva * 100)}% (simulated).</p> : null
          })}
        </div>
      )}
      {tab === 'control' && (
        <div className="space-y-2 text-[13px]">
          <dl className="grid grid-cols-2 gap-2">
            <Def label="Risk score (simulated)">{d.risk ?? 'Not assessed yet'}</Def>
            <Def label="Targeting circuit">{d.circuit ? <CircuitDot c={d.circuit} /> : '—'}</Def>
            <Def label="Assigned officer">{d.inspection?.agent ?? '—'}</Def>
            <Def label="Inspection result">{d.inspection?.result ?? '—'}</Def>
          </dl>
          <ul className="list-disc ps-5 text-[12px]">
            {d.riskFactors.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <p className="text-[11px] text-[#6B7785]">ALCES has a risk management module; its targeting criteria are not public. This score combines simulated weights for tariff line, origin and file completeness.</p>
        </div>
      )}
      {tab === 'history' && <EventList items={d.events} />}
      {preview && <DocPreview d={d} doc={preview} onClose={() => setPreview(null)} />}
    </Panel>
  )
}

function DocStatus({ s }: { s: CustomsDoc['status'] }) {
  const meta = { missing: ['Missing', '#A33A3A'], submitted: ['Submitted', '#3D63B8'], validated: ['Validated', '#1E7B34'], rejected: ['Rejected', '#A33A3A'] }[s]
  return <span className="text-[12px] font-semibold" style={{ color: meta[1] }}>{meta[0]}</span>
}

/** Paper style preview of a simulated document. */
function DocPreview({ d, doc, onClose }: { d: Declaration; doc: CustomsDoc; onClose: () => void }) {
  const it = d.items[0]
  const rows: [string, string][] = [
    ['Reference', doc.ref],
    ['Date', time(doc.at)],
    [d.flow === 'import' ? 'Consignee / importer' : 'Exporter', d.party],
    ['Goods', d.items.map((i) => i.description).join(', ')],
    ['Tariff code', it?.hs ?? ''],
    ['Quantity', d.items.map((i) => `${i.qty.toLocaleString('en-US')} ${i.unit}`).join(', ')],
  ]
  if (doc.type === 'INV') rows.push(['Invoice value', d.items.map((i) => `${Math.round(i.valueFx).toLocaleString('en-US')} ${i.currency}`).join(', ')], ['Incoterm', 'CFR (simulated)'])
  if (doc.type === 'PKL') rows.push(['Packages', d.containers.length ? `${d.containers.length} × 40 ft container` : 'Bulk'], ['Containers', d.containers.join(', ') || '—'])
  if (doc.type === 'BL') rows.push(['Vessel', d.vesselId ? VESSEL_BY_ID[d.vesselId].name : '—'], ['Port of discharge', placeName(d.port)], ['Bill of lading', d.bl ?? '—'])
  if (doc.type === 'COO') rows.push(['Country of origin', COUNTRIES[it?.origin ?? ''] ?? it?.origin ?? ''])
  if (doc.type === 'BLQ' && d.duties) rows.push(['Customs value', DZD(d.duties.customsValue)], ['Duty', DZD(d.duties.dd)], ['VAT', DZD(d.duties.tva)], ['Total', DZD(d.duties.total)])
  if (doc.type === 'BAE') rows.push(['Declaration', d.id], ['Release authorised', time(d.releasedAt)], ['Logistics operator', 'NUMILOG'])
  if (doc.type === 'MAN') rows.push(['Manifest', d.manifestId ?? ''], ['Voyage', d.voyage ?? ''])
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-label={DOC_TYPES[doc.type].en} className="w-full max-w-lg rounded bg-[#FFFEFB] p-6 text-[#2B2B2B] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b-2 border-[#224870] pb-2">
          <div>
            <div className="text-[11px] tracking-widest text-[#6B7785] uppercase">Simulated document · specimen</div>
            <h3 className="text-lg font-bold">{DOC_TYPES[doc.type].en}</h3>
            <Fr className="text-[#6B7785]">{DOC_TYPES[doc.type].fr}</Fr>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-[#EEF3F8]"><X size={16} /></button>
        </div>
        <dl className="my-4 grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-[#6B7785]">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center justify-between border-t border-dashed border-[#B9C4D0] pt-3 text-[11px] text-[#6B7785]">
          <span>Status: <DocStatus s={doc.status} /></span>
          <span className="inline-flex items-center gap-1 rounded border-2 border-[#AC9D44] px-2 py-0.5 font-bold text-[#AC9D44] -rotate-3"><Stamp size={14} /> SPECIMEN</span>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- new declaration form

function NewDeclaration() {
  const m = useModel()
  const ctx = useApp((s) => s.ctx)
  const open = m.manifests.flatMap((man) => man.lines.filter((l) => !l.declarationId).map((l) => ({ man, l })))
  const pre = open.find((x) => x.man.id === ctx.manifestId) ?? open[0]
  const init = (flow: 'import' | 'export', p = pre): DeclarationForm => {
    if (flow === 'import' && p) {
      const v = VESSEL_BY_ID[p.man.vesselId]
      const firstSku = v.consignment?.[0][0].sku ?? ''
      const valueDzd = v.consignment ? v.consignment.flat().reduce((a, x) => a + x.pallets * PRODUCT_BY_SKU[x.sku].casesPerPallet * PRODUCT_BY_SKU[x.sku].pricePerCase, 0) : 0
      return { flow, manifestId: p.man.id, bl: p.l.bl, sku: firstSku, hs: p.l.hs, description: p.l.description, qty: p.l.qty, origin: v.origin, currency: v.consignment ? 'EUR' : 'USD', value: v.consignment ? Math.round(valueDzd / 150.3783) : Math.round(p.l.qty * (p.l.hs === '17011400' ? 455 : 1010)), transport: 'maritime', port: p.man.port, destSite: 'cevital-complex', originSite: 'plat-bouira', country: '', docs: [...SUPPORTING_DOCS] }
    }
    return { flow, manifestId: '', bl: '', sku: 'SUG-50KG', hs: PRODUCT_BY_SKU['SUG-50KG'].hs, description: PRODUCT_BY_SKU['SUG-50KG'].name, qty: 6, origin: 'DZ', currency: 'USD', value: 9_000, transport: 'maritime', port: 'port-bejaia', destSite: 'cevital-complex', originSite: 'cevital-complex', country: 'TN', docs: ['INV', 'PKL', 'COO'] }
  }
  const [f, setF] = useState<DeclarationForm>(() => init(pre ? 'import' : 'export'))
  const [tried, setTried] = useState(false)
  const errors = useMemo(() => validateForm(f), [f, m])
  const ok = Object.keys(errors).length === 0
  const up = (patch: Partial<DeclarationForm>) => setF((x) => ({ ...x, ...patch }))
  const est = assess([{ hs: f.hs, description: f.description, origin: f.origin, qty: f.qty, unit: 'pallets', currency: f.currency, valueFx: f.value, valueDzd: fxToDzd(f.value || 0, f.currency) }], f.flow)
  const save = (submit: boolean) => {
    setTried(true)
    if (submit && !ok) return
    const d = createFromForm(f, submit)
    useApp.getState().toast(submit ? `${d.id} registered in the simulated ALCES.` : `${d.id} saved as draft.`)
    openDecl(d.id)
  }
  const err = (k: string) => (tried && errors[k] ? <span className="text-[11px] text-[#A33A3A]">{errors[k]}</span> : null)
  const field = 'h-8 w-full rounded border border-[#B9C4D0] bg-white px-2 text-[13px]'
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel>
        <Title fr="Établir la déclaration en détail">Create a detailed declaration</Title>
        <div className="mb-3 flex gap-2" role="radiogroup" aria-label="Flow">
          {(['import', 'export'] as const).map((fl) => (
            <button key={fl} type="button" role="radio" aria-checked={f.flow === fl} onClick={() => setF(init(fl))} className={cx('rounded border px-3 py-1.5 text-[13px] font-semibold', f.flow === fl ? 'border-[#224870] bg-[#224870] text-white' : 'border-[#B9C4D0] bg-white text-[#224870]')}>
              {fl === 'import' ? 'Import · 4000 Mise à la consommation' : 'Export · 1000 Exportation définitive'}
            </button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <L label="Declaration reference">
            <input className={field} value="Assigned on registration" disabled />
          </L>
          <L label={f.flow === 'import' ? 'Importer' : 'Exporter'}>
            <input className={field} value={`${IMPORTER.name} · NIF ${IMPORTER.nif}`} disabled />
          </L>
          <L label="Transport method">
            <select className={field} value={f.transport} onChange={(e) => up({ transport: e.target.value as DeclarationForm['transport'] })}>
              <option value="maritime">Maritime</option>
              <option value="road">Road (practice file)</option>
              <option value="air">Air (practice file)</option>
            </select>
          </L>
          <L label={f.flow === 'import' ? 'Port of arrival' : 'Port of loading'}>
            <select className={field} value={f.port} onChange={(e) => up({ port: e.target.value })} disabled={f.flow === 'import' && f.transport === 'maritime'}>
              {Object.values(PORTS).map((p) => (
                <option key={p.id} value={p.id}>{p.name} · {p.office}</option>
              ))}
            </select>
            {err('port')}
          </L>
          {f.flow === 'import' && f.transport === 'maritime' && (
            <L label="Manifest line (bill of lading)" wide>
              <select className={field} value={`${f.manifestId}|${f.bl}`} onChange={(e) => { const [mid, bl] = e.target.value.split('|'); const p = open.find((x) => x.man.id === mid && x.l.bl === bl); if (p) setF(init('import', p)) }}>
                {!open.length && <option value="|">No undeclared manifest line</option>}
                {open.map(({ man, l }) => (
                  <option key={man.id + l.bl} value={`${man.id}|${l.bl}`}>{l.bl} · {VESSEL_BY_ID[man.vesselId].name} · {l.description} · {MAN_STATUS[man.status]}</option>
                ))}
              </select>
              {err('bl')}
            </L>
          )}
          {f.flow === 'export' && (
            <>
              <L label="Product">
                <select className={field} value={f.sku} onChange={(e) => { const p = PRODUCT_BY_SKU[e.target.value]; up({ sku: p.sku, hs: p.hs, description: p.name }) }}>
                  {SALES_PRODUCTS.map((p) => (
                    <option key={p.sku} value={p.sku}>{p.name}</option>
                  ))}
                </select>
                {err('sku')}
              </L>
              <L label="Shipping warehouse">
                <select className={field} value={f.originSite} onChange={(e) => up({ originSite: e.target.value })}>
                  {SITES.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} · {s.name} ({availableAt(s.id, f.sku)} pallets free)</option>
                  ))}
                </select>
                {err('originSite')}
              </L>
            </>
          )}
          <L label="Product description" wide>
            <input className={field} value={f.description} onChange={(e) => up({ description: e.target.value })} />
            {err('description')}
          </L>
          <L label="Tariff code (SH, 8 digits)">
            <input className={cx(field, 'font-mono')} inputMode="numeric" list="alces-hs" value={f.hs} onChange={(e) => up({ hs: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
            <datalist id="alces-hs">
              {TARIFF.map((t) => (
                <option key={t.code} value={t.code}>{t.label}</option>
              ))}
            </datalist>
            {err('hs') ?? (TARIFF_BY_CODE[f.hs] && <span className="text-[11px] text-[#6B7785]">{TARIFF_BY_CODE[f.hs].label}</span>)}
          </L>
          <L label={`Quantity (${f.flow === 'import' && f.transport === 'maritime' ? (open.find((x) => x.l.bl === f.bl)?.l.unit ?? '') : 'pallets'})`}>
            <input className={field} type="number" min={0} value={f.qty} onChange={(e) => up({ qty: Number(e.target.value) })} />
            {err('qty')}
          </L>
          {f.flow === 'import' ? (
            <L label="Country of origin">
              <select className={field} value={f.origin} onChange={(e) => up({ origin: e.target.value })}>
                {Object.entries(COUNTRIES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              {err('origin')}
            </L>
          ) : (
            <L label="Destination country">
              <select className={field} value={f.country} onChange={(e) => up({ country: e.target.value })}>
                <option value="">Choose</option>
                {Object.entries(COUNTRIES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              {err('country')}
            </L>
          )}
          <L label="Commercial value">
            <div className="flex gap-1">
              <input className={field} type="number" min={0} value={f.value} onChange={(e) => up({ value: Number(e.target.value) })} />
              <select className="h-8 rounded border border-[#B9C4D0] bg-white px-1 text-[13px]" value={f.currency} onChange={(e) => up({ currency: e.target.value as 'USD' | 'EUR' })}>
                <option>USD</option>
                <option>EUR</option>
              </select>
            </div>
            {err('value')}
          </L>
          {f.flow === 'import' && f.transport === 'maritime' && (
            <L label="Destination warehouse after release">
              <select className={field} value={f.destSite} onChange={(e) => up({ destSite: e.target.value })}>
                {SITES.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} · {s.name}</option>
                ))}
              </select>
              {err('destSite')}
            </L>
          )}
        </div>
        <fieldset className="mt-4">
          <legend className="mb-1 text-[12px] font-semibold">Supporting documents <Fr className="inline font-normal">Documents joints</Fr></legend>
          <div className="flex flex-wrap gap-3">
            {(f.flow === 'import' ? SUPPORTING_DOCS : (['INV', 'PKL', 'COO'] as DocType[])).map((t) => (
              <label key={t} className="inline-flex items-center gap-1.5 text-[13px]">
                <input type="checkbox" className="accent-[#224870]" checked={f.docs.includes(t)} onChange={() => up({ docs: f.docs.includes(t) ? f.docs.filter((x) => x !== t) : [...f.docs, t] })} />
                {DOC_TYPES[t].en}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-[#6B7785]">Missing documents keep the declaration at the admissibility check until they are attached.</p>
        </fieldset>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E1E5EA] pt-3">
          <Btn onClick={() => save(true)} disabled={tried && !ok}>Register declaration</Btn>
          <Btn tone="secondary" onClick={() => save(false)}>Save as draft</Btn>
          {tried && !ok && <span className="self-center text-[12px] text-[#A33A3A]">{Object.keys(errors).length} field(s) to correct.</span>}
        </div>
      </Panel>
      <div className="space-y-4">
        <Panel>
          <Title fr="Calcul des droits et taxes exigibles">Estimated duties and taxes</Title>
          <dl className="space-y-1 text-[13px]">
            <Row k="Invoice value" v={DZD(fxToDzd(f.value || 0, f.currency))} />
            <Row k="Customs value (CIF, +6% simulated)" v={DZD(est.customsValue)} />
            <Row k={`Customs duty (${TARIFF_BY_CODE[f.hs] && f.flow === 'import' ? Math.round(TARIFF_BY_CODE[f.hs].dd * 100) : 0}%)`} v={DZD(est.dd)} />
            <Row k={`VAT (${TARIFF_BY_CODE[f.hs] && f.flow === 'import' ? Math.round(TARIFF_BY_CODE[f.hs].tva * 100) : 0}%)`} v={DZD(est.tva)} />
            <div className="border-t border-[#E1E5EA] pt-1"><Row k="Total" v={DZD(est.total)} bold /></div>
          </dl>
          <p className="mt-2 flex gap-1 text-[11px] text-[#6B7785]"><Info size={13} className="shrink-0" /> Simulated estimate. Exports carry no duty. Exchange rate from the ALCES portal (sell rate).</p>
        </Panel>
        <FxPanel />
      </div>
    </div>
  )
}

function L({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={cx('flex min-w-0 flex-col gap-1 text-[12px] font-semibold text-[#3A3A3A]', wide && 'md:col-span-2')}>
      {label}
      <span className="font-normal">{children}</span>
    </label>
  )
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={cx('flex justify-between gap-3', bold && 'font-bold')}>
      <dt className="text-[#6B7785]">{k}</dt>
      <dd className="tabular">{v}</dd>
    </div>
  )
}

// ---------------------------------------------------------------- documents, control, payments, release, tariff

function Documents() {
  const m = useModel()
  const [status, setStatus] = useState('all')
  const [preview, setPreview] = useState<{ d: Declaration; doc: CustomsDoc } | null>(null)
  const rows = m.declarations.flatMap((d) => d.documents.map((doc) => ({ d, doc }))).filter((r) => status === 'all' || r.doc.status === status)
  return (
    <div>
      <Title fr="Gestion électronique des documents" action={
        <select aria-label="Document status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded border border-[#B9C4D0] bg-white px-2 text-[12px]">
          <option value="all">All statuses</option>
          <option value="missing">Missing</option>
          <option value="submitted">Submitted</option>
          <option value="validated">Validated</option>
          <option value="rejected">Rejected</option>
        </select>
      }>Electronic document management</Title>
      <Grid
        rows={rows.slice(0, 300)}
        rowKey={(r) => r.d.id + r.doc.type + r.doc.ref}
        cols={[
          { h: 'Document', c: (r) => DOC_TYPES[r.doc.type].en },
          { h: 'Reference', c: (r) => <span className="font-mono text-[11px]">{r.doc.ref}</span> },
          { h: 'Declaration', c: (r) => <button type="button" className="font-mono text-[#224870] hover:underline" onClick={() => openDecl(r.d.id)}>{r.d.id}</button> },
          { h: 'Date', c: (r) => time(r.doc.at) },
          { h: 'Status', c: (r) => <DocStatus s={r.doc.status} /> },
          { h: '', c: (r) => (r.doc.status === 'missing' ? <Btn tone="gold" onClick={() => submitDocument(r.d.id, r.doc.type)}>Attach</Btn> : <Btn tone="secondary" onClick={() => setPreview(r)}>Preview</Btn>) },
        ]}
      />
      {preview && <DocPreview d={preview.d} doc={preview.doc} onClose={() => setPreview(null)} />}
    </div>
  )
}

function Control() {
  const m = useModel()
  const rows = m.declarations.filter((d) => d.circuit === 'orange' || d.circuit === 'red' || d.status === 'risk' || d.status === 'checking')
  return (
    <div>
      <Title fr="Circuit de ciblage · Visite physique · Compte-rendu de visite">Risk management and inspections</Title>
      <div className="mb-3 grid grid-cols-3 gap-3">
        {(['green', 'orange', 'red'] as const).map((c) => (
          <Panel key={c} className="!p-3">
            <div className="flex items-center gap-2 text-[12px] font-semibold"><span className="size-3 rounded-full" style={{ background: CIRCUIT[c].color }} />{CIRCUIT[c].label} circuit</div>
            <div className="text-[11px] text-[#6B7785]">{c === 'green' ? 'Release without control' : c === 'orange' ? 'Documentary control' : 'Physical inspection'}</div>
            <div className="mt-1 text-xl font-bold tabular" style={{ color: CIRCUIT[c].color }}>{m.declarations.filter((d) => d.circuit === c).length}</div>
          </Panel>
        ))}
      </div>
      <Grid
        rows={rows}
        rowKey={(d) => d.id}
        onRow={(d) => openDecl(d.id)}
        empty="No declaration under risk review or control."
        cols={[
          { h: 'Declaration', c: (d) => <span className="font-mono">{d.id}</span> },
          { h: 'Goods', c: (d) => d.items[0]?.description },
          { h: 'Score', c: (d) => d.risk ?? '—', right: true },
          { h: 'Circuit', c: (d) => <CircuitDot c={d.circuit} /> },
          { h: 'Officer', c: (d) => d.inspection?.agent ?? '—' },
          { h: 'Result', c: (d) => d.inspection?.result ?? '—' },
          { h: 'Status', c: (d) => <DeclPill d={d} /> },
          { h: '', c: (d) => (d.status === 'control' ? <span className="flex gap-1" onClick={(e) => e.stopPropagation()}><Btn tone="secondary" onClick={() => advance(d.id, { result: 'conform' })}>Conform</Btn><Btn tone="danger" onClick={() => advance(d.id, { result: 'discrepancy' })}>Discrepancy</Btn></span> : null) },
        ]}
      />
    </div>
  )
}

function Payments() {
  const m = useModel()
  const rows = m.declarations.filter((d) => d.avis)
  return (
    <div>
      <Title fr="Avis de paiement · Quittances de paiement des droits et taxes">Payment notices and receipts</Title>
      <Grid
        rows={rows}
        rowKey={(d) => d.id}
        onRow={(d) => openDecl(d.id)}
        cols={[
          { h: 'Payment notice', c: (d) => <span className="font-mono">{d.avis}</span> },
          { h: 'Declaration', c: (d) => <span className="font-mono">{d.id}</span> },
          { h: 'Duty', c: (d) => DZD(d.duties?.dd ?? 0), right: true },
          { h: 'VAT', c: (d) => DZD(d.duties?.tva ?? 0), right: true },
          { h: 'Total', c: (d) => <b>{DZD(d.duties?.total ?? 0)}</b>, right: true },
          { h: 'Receipt', c: (d) => d.quittance ?? <span className="text-[#A33A3A]">Unpaid</span> },
          { h: '', c: (d) => (d.status === 'liquidated' ? <span onClick={(e) => e.stopPropagation()}><Btn onClick={() => advance(d.id)}>Pay (simulated)</Btn></span> : null) },
        ]}
      />
    </div>
  )
}

function Release() {
  const m = useModel()
  const rows = m.declarations.filter((d) => d.bae)
  return (
    <div>
      <Title fr="Consultation des bons à enlever">Release notes and hand-over to the logistics operator</Title>
      <Grid
        rows={rows}
        rowKey={(d) => d.id}
        onRow={(d) => openDecl(d.id)}
        cols={[
          { h: 'Release note', c: (d) => <span className="font-mono">{d.bae}</span> },
          { h: 'Declaration', c: (d) => <span className="font-mono">{d.id}</span> },
          { h: 'Goods', c: (d) => d.items[0]?.description },
          { h: 'Released', c: (d) => time(d.releasedAt) },
          { h: 'Hand-over', c: (d) => (d.containers.length ? `${d.dispatched} of ${d.containers.length} containers to NUMILOG` : d.flow === 'export' ? (d.orderIds[0] ?? 'Pending') : 'Bulk stock released to ERP') },
          { h: 'Status', c: (d) => <DeclPill d={d} /> },
          { h: '', c: (d) => (nextStep(d) && d.status === 'released' ? <span onClick={(e) => e.stopPropagation()}><Btn onClick={() => advance(d.id)}>{nextStep(d)}</Btn></span> : null) },
        ]}
      />
      <div className="mt-3 flex gap-2">
        <Btn tone="secondary" onClick={() => openBi('customs')}>Customs report</Btn>
      </div>
    </div>
  )
}

function Tariff() {
  const [q, setQ] = useState('')
  const rows = TARIFF.filter((t) => !q || `${t.code} ${t.label} ${t.chapter}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div>
        <Title fr="Classement tarifaire · Code SH (8 chiffres)" action={<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or description" aria-label="Search tariff" className="h-8 w-56 rounded border border-[#B9C4D0] bg-white px-2 text-[12px]" />}>Tariff classification</Title>
        <Grid
          rows={rows}
          rowKey={(t) => t.code}
          cols={[
            { h: 'SH code', c: (t) => <span className="font-mono">{t.code}</span> },
            { h: 'Description', c: (t) => t.label },
            { h: 'Chapter', c: (t) => t.chapter },
            { h: 'Duty (sim.)', c: (t) => `${Math.round(t.dd * 100)}%`, right: true },
            { h: 'VAT (sim.)', c: (t) => `${Math.round(t.tva * 100)}%`, right: true },
          ]}
        />
        <p className="mt-2 text-[11px] text-[#6B7785]">Codes follow the Harmonized System. Rates are simulation values within the Algerian bands, not the official tariff schedule.</p>
      </div>
      <FxPanel />
    </div>
  )
}
