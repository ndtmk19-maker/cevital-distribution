import { ArrowCounterClockwise, Pause, Play, Plus, Robot, Lightning } from '@phosphor-icons/react'
import { useState } from 'react'
import { engine, formatClock, useSim } from '../sim/engine'
import { SPEEDS } from '../sim/vehicles'
import { resetOps, setOpsSettings, useModel, useOps } from '../ops/model'
import { erpKpis, tmsKpis } from '../ops/selectors'
import { useApp } from '../store'
import { Button, cx } from './ui'

/** Shared ecosystem clock and automation controls, visible in every module. */
export function OpsStrip() {
  const ready = useOps((s) => s.ready)
  const m = useModel()
  const clock = useSim((s) => s.clock)
  const running = useSim((s) => s.clockRunning)
  const speed = useSim((s) => s.speed)
  const simState = useSim((s) => s.state)
  const set = useApp((s) => s.set)
  const [confirm, setConfirm] = useState(false)
  if (!ready || !m) {
    return <div className="glass pointer-events-auto h-11 rounded-2xl skeleton" aria-label="Loading operational data" />
  }
  const erp = erpKpis(m)
  const tms = tmsKpis(m)
  const atSea = m.voyages.filter((v) => v.status === 'at-sea').length
  const awaiting = simState === 'awaiting'
  return (
    <div className="glass pointer-events-auto flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-2xl px-2.5 py-1.5 md:gap-x-4 md:gap-y-1 md:px-3 md:py-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => (awaiting ? engine.continueFromStop() : engine.setKeepAlive(!running))}
          aria-label={running ? 'Pause the ecosystem clock' : 'Run the ecosystem clock'}
          className={cx('inline-flex size-8 items-center justify-center rounded-lg transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]', running ? 'bg-accent text-black' : 'bg-white/10 text-fg hover:bg-white/15')}
        >
          {running ? <Pause size={14} weight="fill" /> : <Play size={14} weight="fill" />}
        </button>
        <div className="leading-tight">
          <div className="font-mono text-sm text-fg tabular">{formatClock(clock)}</div>
          <div className="text-xs text-faint">{awaiting ? 'Network scenario waiting at a stop' : running ? 'Shared simulation clock' : 'Clock paused'}</div>
        </div>
        <select aria-label="Simulation speed" value={speed} onChange={(e) => engine.setSpeed(Number(e.target.value))} className="h-8 rounded-lg border border-white/10 bg-surface-2 px-1 text-sm text-fg">
          {SPEEDS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-1">
        <ToggleChip on={m.settings.autopilot} onClick={() => setOpsSettings({ autopilot: !m.settings.autopilot })} icon={<Robot size={14} />} label="Autopilot" hint="Automatically release orders, assign trucks and replenish" />
        <ToggleChip on={m.settings.generator} onClick={() => setOpsSettings({ generator: !m.settings.generator })} icon={<Lightning size={14} />} label="Order flow" hint="Generate simulated distributor orders" />
      </div>
      <Button size="sm" variant="primary" onClick={() => set({ orderModal: true })}>
        <Plus size={14} /> New sales order
      </Button>
      <div className="ms-auto hidden items-center gap-4 lg:flex">
        <Counter value={erp.active} label="orders in progress" onClick={() => set({ workspace: 'erp', erpView: 'orders' })} />
        <Counter value={tms.inTransit} label="trucks moving" onClick={() => set({ workspace: 'tms', tmsView: 'fleet' })} />
        <Counter value={atSea} label="vessels at sea" onClick={() => set({ workspace: 'maritime' })} />
        <Counter value={erp.completed} label="delivered" onClick={() => set({ workspace: 'analytics' })} />
      </div>
      {confirm ? (
        <span className="flex items-center gap-1 text-xs text-muted">
          Reset all simulated data?
          <Button size="sm" variant="danger" onClick={() => { resetOps(); setConfirm(false); useApp.getState().toast('Simulated operational data reset to the initial dataset.') }}>
            Reset
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
            Keep
          </Button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} title="Reset simulated operational data" aria-label="Reset simulated operational data" className="rounded-lg p-2 text-faint hover:bg-white/5 hover:text-fg">
          <ArrowCounterClockwise size={16} />
        </button>
      )}
    </div>
  )
}

function ToggleChip({ on, onClick, icon, label, hint }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string; hint: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={hint}
      onClick={onClick}
      className={cx(
        'inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-medium transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] sm:text-sm',
        on ? 'border-accent/40 bg-accent/10 text-accent' : 'border-white/10 text-muted hover:text-fg',
      )}
    >
      {icon}
      {label}
      <span className="font-mono text-xs">{on ? 'ON' : 'OFF'}</span>
    </button>
  )
}

function Counter({ value, label, onClick }: { value: number; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-baseline gap-1 rounded-md px-1 hover:bg-white/5">
      <span className="font-mono text-base text-fg tabular">{value}</span>
      <span className="text-xs text-faint">{label}</span>
    </button>
  )
}
