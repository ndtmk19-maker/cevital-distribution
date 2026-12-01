import { LOCATIONS } from '../data/locations'
import { STATISTICS } from '../data/stats'
import type { Statistic } from '../data/types'
import { Modal } from './Modal'
import { SectionLabel, SourceLink, VerificationBadge } from './ui'

const GROUPS: { id: Statistic['group']; title: string }[] = [
  { id: 'fleet', title: 'Fleet' },
  { id: 'storage', title: 'Storage capacity' },
  { id: 'network', title: 'Logistics network' },
  { id: 'retail', title: 'Retail distribution' },
  { id: 'industry', title: 'Production' },
  { id: 'maritime', title: 'Maritime' },
  { id: 'group', title: 'Group' },
]

export function StatsModal() {
  const clrs = LOCATIONS.filter((l) => l.category === 'warehouse')
    .map((l) => ({
      name: l.name.replace('CLR ', ''),
      units: Number(l.facts[0].value.replace(/,/g, '')),
      cold: l.facts[1].status === 'official' ? Number(l.facts[1].value) : null,
    }))
    .sort((a, b) => b.units - a.units)
  const max = Math.max(...clrs.map((c) => c.units))
  return (
    <Modal
      wide
      title="Network statistics"
      subtitle="Cevital, NUMILOG and Numidis figures with their unit, scope, source and status. Undated official pages are marked historical rather than current."
    >
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {GROUPS.map((g) => {
            const items = STATISTICS.filter((s) => s.group === g.id)
            return (
              <section key={g.id} className="space-y-3">
                <SectionLabel>{g.title}</SectionLabel>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {items.map((s) => (
                    <article key={s.id} className="flex flex-col gap-2 rounded-xl border border-white/5 bg-white/[0.02] p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm text-muted">{s.label}</h3>
                        <VerificationBadge status={s.status} className="shrink-0" />
                      </div>
                      <div className={s.value === null ? 'text-base text-muted' : 'font-mono text-3xl text-fg tabular'}>{s.display}</div>
                      {s.unit && <div className="text-xs text-muted">{s.unit}</div>}
                      <div className="text-xs text-faint">Scope: {s.scope}</div>
                      {s.note && <div className="text-xs text-historical">{s.note}</div>}
                      <div className="mt-auto space-y-1 border-t border-white/5 pt-2">
                        <SourceLink id={s.sourceId} />
                        <div className="text-xs text-faint">{s.asOf}</div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )
          })}
        </div>

        <aside className="space-y-6">
          <section className="space-y-3">
            <SectionLabel>Regional centre capacity</SectionLabel>
            <p className="text-xs text-muted">Storage units published per CLR. Lighter bar segment marks cold room units where stated.</p>
            <div className="space-y-2" role="list">
              {clrs.map((c) => (
                <div key={c.name} role="listitem" className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-2">
                  <span className="truncate text-xs text-muted">{c.name}</span>
                  <span className="relative h-2 overflow-hidden rounded-full bg-white/5">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[#A07CF2]" style={{ width: `${(c.units / max) * 100}%` }} />
                    {c.cold && <span className="absolute inset-y-0 left-0 rounded-full bg-[#D9CCFF]" style={{ width: `${Math.max(1.5, (c.cold / max) * 100)}%` }} />}
                  </span>
                  <span className="text-end font-mono text-xs text-fg tabular">{c.units.toLocaleString('en-US')}</span>
                </div>
              ))}
            </div>
            <SourceLink id="numilog-clr" />
          </section>

          <section className="space-y-3">
            <SectionLabel>How to read these figures</SectionLabel>
            <ul className="space-y-2 text-xs text-muted">
              <li>Total fleet (800) is national. No source splits it by wilaya, so wilaya dashboards show “Not publicly documented”.</li>
              <li>Pallet positions measure storage capacity, not a number of warehouses.</li>
              <li>Logistics platforms and regional centres are NUMILOG storage sites, not retail branches.</li>
              <li>The 23 UNO stores are company owned. Independent wholesalers and retailers that sell Cevital products are not counted anywhere.</li>
              <li>The 800 trucks and 130 reefer trucks come from different pages and dates; do not subtract one from the other.</li>
            </ul>
          </section>
        </aside>
      </div>
    </Modal>
  )
}
