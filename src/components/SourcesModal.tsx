import { LOCATIONS } from '../data/locations'
import { SOURCES } from '../data/sources'
import { CONFLICTS, STATISTICS } from '../data/stats'
import type { Verification } from '../data/types'
import { Modal } from './Modal'
import { SectionLabel, SourceLink, VerificationBadge, VERIFICATION_META, cx } from './ui'

const ORDER: Verification[] = ['official', 'historical', 'unverified', 'unavailable', 'simulation']

function Distribution({ title, counts, total }: { title: string; counts: Record<string, number>; total: number }) {
  return (
    <div className="space-y-2 rounded-xl border border-white/5 bg-white/[0.02] p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-fg">{title}</span>
        <span className="font-mono text-xs text-faint">{total} records</span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-white/5">
        {ORDER.map((k) => (counts[k] ? <span key={k} className={VERIFICATION_META[k].dot} style={{ width: `${(counts[k] / total) * 100}%` }} /> : null))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {ORDER.filter((k) => counts[k]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1 text-xs text-muted">
            <span className={cx('size-2 rounded-full', VERIFICATION_META[k].dot)} /> {VERIFICATION_META[k].label} {counts[k]}
          </span>
        ))}
      </div>
    </div>
  )
}

export function SourcesModal() {
  const locCounts = LOCATIONS.reduce<Record<string, number>>((m, l) => ({ ...m, [l.verification]: (m[l.verification] ?? 0) + 1 }), {})
  const factCounts = LOCATIONS.flatMap((l) => l.facts).reduce<Record<string, number>>((m, f) => ({ ...m, [f.status]: (m[f.status] ?? 0) + 1 }), {})
  const statCounts = STATISTICS.reduce<Record<string, number>>((m, s) => ({ ...m, [s.status]: (m[s.status] ?? 0) + 1 }), {})
  const precision = LOCATIONS.reduce<Record<string, number>>((m, l) => ({ ...m, [l.precision]: (m[l.precision] ?? 0) + 1 }), {})
  const factTotal = LOCATIONS.flatMap((l) => l.facts).length
  return (
    <Modal wide title="Sources and data health" subtitle="What is confirmed, what is old, what is missing, and where official sources disagree.">
      <div className="space-y-8">
        <section className="space-y-3">
          <SectionLabel>Verification status</SectionLabel>
          <div className="grid gap-3 md:grid-cols-3">
            <Distribution title="Mapped locations" counts={locCounts} total={LOCATIONS.length} />
            <Distribution title="Location facts" counts={factCounts} total={factTotal} />
            <Distribution title="Company statistics" counts={statCounts} total={STATISTICS.length} />
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            {ORDER.map((k) => (
              <div key={k} className="space-y-1">
                <VerificationBadge status={k} />
                <p className="text-xs text-muted">{VERIFICATION_META[k].help}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <SectionLabel>Location precision</SectionLabel>
          <div className="grid gap-3 md:grid-cols-3">
            {[
              ['site', 'Site position', 'The facility itself is mapped in OpenStreetMap and matches the official address.'],
              ['locality', 'Locality level', 'The official source names the commune or district, not the plot.'],
              ['city', 'City level', 'Only the city is published. The marker sits on the city centre and is fanned out on screen when several records share it.'],
            ].map(([k, title, body]) => (
              <div key={k} className="rounded-xl border border-white/5 bg-white/[0.02] p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-fg">{title}</span>
                  <span className="font-mono text-2xl text-fg tabular">{precision[k] ?? 0}</span>
                </div>
                <p className="mt-1 text-xs text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <SectionLabel>Conflicts between official sources</SectionLabel>
          <div className="grid gap-3 md:grid-cols-3">
            {CONFLICTS.map((c) => (
              <div key={c.topic} className="space-y-2 rounded-xl border border-historical/20 bg-historical/5 p-4">
                <div className="text-sm font-medium text-fg">{c.topic}</div>
                {c.facts.map((f) => (
                  <div key={f.label} className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-muted">{f.label}</span>
                      <span className="font-mono text-sm text-fg">{f.value}</span>
                    </div>
                    <SourceLink id={f.sourceId} compact />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <SectionLabel>Methodology</SectionLabel>
          <ul className="grid gap-2 text-sm text-muted md:grid-cols-2">
            <li>Only sites named by Cevital, NUMILOG or Numidis are mapped. One OpenStreetMap only site is flagged unverified.</li>
            <li>Missing figures read “Not publicly documented”, never zero. Company totals are never divided across wilayas.</li>
            <li>Coordinates come from OpenStreetMap. No street address was guessed.</li>
            <li>Roads come from OSRM on OpenStreetMap. Every route, truck, cargo, speed and timing is a simulation.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <SectionLabel>All sources ({SOURCES.length})</SectionLabel>
          <div className="overflow-hidden rounded-xl border border-white/5">
            <table className="w-full text-start text-sm">
              <thead className="bg-white/[0.03] text-xs text-faint">
                <tr>
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">Published</th>
                  <th className="px-4 py-2 font-medium">Read</th>
                </tr>
              </thead>
              <tbody>
                {SOURCES.map((s) => (
                  <tr key={s.id} className="border-t border-white/5">
                    <td className="px-4 py-2">
                      <SourceLink id={s.id} />
                    </td>
                    <td className="px-4 py-2 text-xs text-muted">{s.type.replace(/-/g, ' ')}</td>
                    <td className="px-4 py-2 font-mono text-xs text-muted">{s.published ?? 'Undated'}</td>
                    <td className="px-4 py-2 font-mono text-xs text-muted">{s.accessed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </Modal>
  )
}
