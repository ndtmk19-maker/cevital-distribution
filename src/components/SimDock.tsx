import { ArrowCounterClockwise, ArrowRight, CaretDown, CaretUp, Crosshair, Pause, Play, SkipForward, Truck, ListBullets } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { LOCATIONS, LOCATION_BY_ID } from '../data/locations'
import { globe } from '../globe/controller'
import { engine, formatClock, useSim, type VehicleSnapshot } from '../sim/engine'
import { routeOptions, type RouteOption } from '../sim/routing'
import { SCENARIOS, SCENARIO_BY_ID } from '../sim/scenarios'
import { SPEEDS, VEHICLE_TYPES, type VehicleType } from '../sim/vehicles'
import { useApp } from '../store'
import { Button, IconButton, Select, VerificationBadge, cx } from './ui'

const ROUTABLE = LOCATIONS.filter((l) => l.routable)

export function SimDock() {
  const tab = useApp((s) => s.dockTab)
  const set = useApp((s) => s.set)
  const [showLog, setShowLog] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const state = useSim((s) => s.state)
  const clock = useSim((s) => s.clock)

  const switchTab = (next: 'automatic' | 'manual') => {
    if (next === tab) return
    set({ dockTab: next })
    if (useSim.getState().mode === 'guided') engine.clear(next)
  }

  return (
    <section className="glass pointer-events-auto w-full max-w-[56rem] min-w-0 overflow-hidden rounded-2xl" aria-label="Simulation controls">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2">
        <div role="tablist" aria-label="Simulation mode" className="flex shrink-0 rounded-lg bg-white/5 p-0.5">
          {(['automatic', 'manual'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => switchTab(t)}
              className={cx(
                'rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-3 sm:text-sm',
                tab === t ? 'bg-surface-4 text-fg' : 'text-muted hover:text-fg',
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <StateDot state={state} />
        <span className="font-mono text-xs whitespace-nowrap text-fg tabular sm:text-sm">{formatClock(clock)}</span>
        <span className="hidden text-xs text-faint md:inline">simulated clock</span>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <VerificationBadge status="simulation" className="max-sm:!hidden" />
          <IconButton label={showLog ? 'Hide event log' : 'Show event log'} active={showLog} onClick={() => setShowLog(!showLog)}>
            <ListBullets size={16} />
          </IconButton>
          <IconButton label={collapsed ? 'Expand dock' : 'Collapse dock'} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <CaretUp size={16} /> : <CaretDown size={16} />}
          </IconButton>
        </div>
      </div>
      {!collapsed && (
        <div className="space-y-3 p-3">
          <AwaitingBanner />
          {tab === 'automatic' ? <AutomaticControls /> : <ManualControls />}
          <Timeline />
          {showLog && <EventLog />}
        </div>
      )}
    </section>
  )
}

function StateDot({ state }: { state: string }) {
  const tone =
    state === 'running' ? 'bg-accent animate-pulse' : state === 'paused' || state === 'awaiting' ? 'bg-historical' : state === 'completed' ? 'bg-accent' : state === 'ready' ? 'bg-simulation' : 'bg-unavailable'
  const label = { idle: 'Standby', ready: 'Ready', running: 'Running', paused: 'Paused', awaiting: 'At stop', completed: 'Complete' }[state]
  return (
    <span className="ms-2 inline-flex items-center gap-2 text-sm text-muted">
      <span className={cx('size-2 rounded-full', tone)} /> {label}
    </span>
  )
}

function AwaitingBanner() {
  const awaiting = useSim((s) => s.awaiting)
  if (!awaiting) return null
  const l = LOCATION_BY_ID[awaiting.locationId]
  return (
    <div className="flex items-center gap-3 rounded-xl border border-historical/30 bg-historical/10 px-3 py-2 rise-in">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-fg">Arrived at {l?.name}</div>
        {awaiting.caption && <div className="text-xs text-muted">{awaiting.caption}</div>}
      </div>
      <Button variant="primary" size="sm" onClick={() => engine.continueFromStop()}>
        <SkipForward size={14} /> Continue
      </Button>
    </div>
  )
}

function SpeedSelect() {
  const speed = useSim((s) => s.speed)
  return (
    <Select label="Speed" value={String(speed)} onChange={(v) => engine.setSpeed(Number(v))} className="w-24">
      {SPEEDS.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </Select>
  )
}

function TrackingButton() {
  const tracking = useApp((s) => s.tracking)
  const set = useApp((s) => s.set)
  return (
    <Button size="sm" variant={tracking ? 'primary' : 'secondary'} onClick={() => set({ tracking: !tracking })} aria-pressed={tracking} title="Follow the lead or selected truck with the camera">
      <Crosshair size={14} /> {tracking ? 'Tracking' : 'Track'}
    </Button>
  )
}

function AutomaticControls() {
  const selectedScenario = useApp((s) => s.selectedScenario)
  const set = useApp((s) => s.set)
  const state = useSim((s) => s.state)
  const scenarioId = useSim((s) => s.scenarioId)
  const mode = useSim((s) => s.mode)
  const loading = useSim((s) => s.loading)
  const pauseAtStops = useSim((s) => s.pauseAtStops)
  const loaded = scenarioId === selectedScenario && mode !== 'manual'

  const start = async () => {
    if (!loaded || state === 'idle') {
      await engine.loadScenario(selectedScenario, 'automatic')
      globe.flyNorth(2)
      setTimeout(() => engine.start(), 1800)
      return
    }
    engine.resume()
  }

  const primaryLabel = loading
    ? 'Preparing routes'
    : !loaded || state === 'idle' || state === 'ready'
      ? 'Start simulation'
      : state === 'running'
        ? 'Pause'
        : state === 'awaiting'
          ? 'Continue'
          : state === 'completed'
            ? 'Run again'
            : 'Resume'

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Select label="Scenario" value={selectedScenario} onChange={(v) => set({ selectedScenario: v })} className="min-w-[14rem] flex-1">
        {SCENARIOS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title}
          </option>
        ))}
      </Select>
      <Button variant="primary" disabled={loading} onClick={() => (loaded && state === 'running' ? engine.pause() : start())} className="min-w-[10.5rem]">
        {loaded && state === 'running' ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
        {primaryLabel}
      </Button>
      <Button variant="secondary" disabled={!loaded || state === 'ready'} onClick={() => engine.reset()}>
        <ArrowCounterClockwise size={16} /> Reset
      </Button>
      <SpeedSelect />
      <label className="flex h-9 cursor-pointer items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={pauseAtStops} onChange={(e) => engine.setPauseAtStops(e.target.checked)} className="size-4 accent-[#46B565]" />
        Pause at stops
      </label>
      <TrackingButton />
      <p className="w-full text-xs text-faint">{SCENARIO_BY_ID[selectedScenario]?.summary} Turn off pause at stops for automatic progression with a simulated 45 minute unload.</p>
    </div>
  )
}

function ManualControls() {
  const manual = useApp((s) => s.manual)
  const setManual = useApp((s) => s.setManual)
  const liveRouting = useApp((s) => s.settings.liveRouting)
  const state = useSim((s) => s.state)
  const mode = useSim((s) => s.mode)
  const [options, setOptions] = useState<RouteOption[]>([])
  const [loading, setLoading] = useState(false)
  const [warning, setWarning] = useState<string | undefined>()
  const same = manual.from === manual.to
  const sameSpot =
    !same &&
    LOCATION_BY_ID[manual.from].coordinates.latitude === LOCATION_BY_ID[manual.to].coordinates.latitude &&
    LOCATION_BY_ID[manual.from].coordinates.longitude === LOCATION_BY_ID[manual.to].coordinates.longitude

  useEffect(() => {
    if (same || sameSpot) {
      setOptions([])
      return
    }
    let alive = true
    setLoading(true)
    setWarning(undefined)
    const pick = (next: RouteOption[]) => {
      const keep = next.find((o) => o.key === useApp.getState().manual.routeKey)
      setManual({ routeKey: keep ? keep.key : next[0]?.key ?? null })
    }
    // Precomputed roads first so the presenter can start at once; live alternatives follow.
    routeOptions(manual.from, manual.to, false).then(({ options: base }) => {
      if (!alive) return
      const hasRoad = base.some((o) => o.source !== 'straight-line')
      setOptions(base)
      pick(base)
      setLoading(liveRouting && !hasRoad)
      if (!liveRouting) return
      routeOptions(manual.from, manual.to, true).then(({ options: next, warning: w }) => {
        if (!alive) return
        setOptions(next)
        setWarning(w)
        setLoading(false)
        pick(next)
      })
    })
    return () => {
      alive = false
    }
  }, [manual.from, manual.to, liveRouting, same, sameSpot, setManual])

  const chosen = options.find((o) => o.key === manual.routeKey)
  const dispatch = () => {
    if (!chosen) return
    const id = engine.dispatch(manual.from, manual.to, manual.vehicle, chosen)
    useApp.getState().select({ type: 'vehicle', id })
    useApp.getState().set({ tracking: true })
  }
  const active = mode === 'manual'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Origin" value={manual.from} onChange={(v) => setManual({ from: v, routeKey: null })} className="min-w-[11rem] flex-1">
          {ROUTABLE.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
        <button
          type="button"
          aria-label="Swap origin and destination"
          title="Swap"
          onClick={() => setManual({ from: manual.to, to: manual.from, routeKey: null })}
          className="mb-1 rounded-lg p-2 text-muted hover:bg-white/10 hover:text-fg"
        >
          <ArrowRight size={16} />
        </button>
        <Select label="Destination" value={manual.to} onChange={(v) => setManual({ to: v, routeKey: null })} className="min-w-[11rem] flex-1">
          {ROUTABLE.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
        <Select label="Vehicle" value={manual.vehicle} onChange={(v) => setManual({ vehicle: v as VehicleType })} className="w-48">
          {(['semi', 'reefer', 'rigid'] as const).map((t) => (
            <option key={t} value={t}>
              {VEHICLE_TYPES[t].label}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-xs text-faint">Route</div>
          {same || sameSpot ? (
            <div className="rounded-lg border border-dashed border-white/10 px-3 py-2 text-sm text-muted">
              {same ? 'Choose two different locations.' : 'These records share the same city level position, so there is no road leg to simulate.'}
            </div>
          ) : loading ? (
            <div className="flex gap-2">
              <div className="skeleton h-9 flex-1 rounded-lg" />
              <div className="skeleton h-9 flex-1 rounded-lg" />
            </div>
          ) : (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Route options">
              {options.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  role="radio"
                  aria-checked={manual.routeKey === o.key}
                  title={o.note}
                  onClick={() => setManual({ routeKey: o.key })}
                  className={cx(
                    'rounded-lg border px-3 py-1 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]',
                    manual.routeKey === o.key ? 'border-accent/60 bg-accent/10' : 'border-white/10 hover:bg-white/5',
                  )}
                >
                  <div className="text-sm text-fg">{o.label}</div>
                  <div className="font-mono text-xs text-faint tabular">
                    {Math.round(o.distance / 1000).toLocaleString('en-US')} km · {(o.distance / 1000 / VEHICLE_TYPES[manual.vehicle].speedKmh).toFixed(1)} h
                  </div>
                </button>
              ))}
            </div>
          )}
          {warning && <div className="text-xs text-historical">{warning}</div>}
        </div>
        <Button variant="primary" disabled={!chosen || loading} onClick={dispatch}>
          <Truck size={16} /> Start movement
        </Button>
        <Button variant="secondary" disabled={!active || state === 'idle'} onClick={() => engine.toggle()}>
          {active && state === 'running' ? <Pause size={16} /> : <Play size={16} />}
          {active && state === 'running' ? 'Pause' : 'Resume'}
        </Button>
        <Button variant="secondary" disabled={!active || state === 'idle'} onClick={() => engine.reset()}>
          <ArrowCounterClockwise size={16} /> Reset
        </Button>
        <SpeedSelect />
        <TrackingButton />
      </div>
      <p className="text-xs text-faint">Tip: select any marker on the globe and use “Route from here” or “Route to here”. Each start adds another simulated truck.</p>
    </div>
  )
}

function Timeline() {
  const vehicles = useSim((s) => s.vehicles)
  const selection = useApp((s) => s.selection)
  if (!vehicles.length) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-sm text-muted">
        No journey yet. Pick a scenario and press Start simulation, or plan a run in the manual tab.
      </div>
    )
  }
  if (vehicles.length > 1 && vehicles.every((v) => v.legCount === 1)) {
    return (
      <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {vehicles.map((v) => (
          <FleetRow key={v.id} v={v} selected={selection?.type === 'vehicle' && selection.id === v.id} />
        ))}
      </div>
    )
  }
  const v = (selection?.type === 'vehicle' && vehicles.find((x) => x.id === selection.id)) || vehicles[0]
  const stops = [v.legs[0].fromName, ...v.legs.map((l) => l.toName)]
  return (
    <div className="space-y-2" aria-label="Journey timeline">
      <div className="flex items-center justify-between text-xs">
        <button type="button" className="font-mono text-fg hover:underline" onClick={() => useApp.getState().select({ type: 'vehicle', id: v.id })}>
          {v.id}
        </button>
        <span className="text-faint">
          {v.status === 'completed' ? 'Journey complete' : `ETA ${formatClock(v.etaClock)}`} · {Math.round(v.odometer / 1000)} of {Math.round(v.totalDistance / 1000)} km
        </span>
      </div>
      <div className="flex items-center">
        {stops.map((name, i) => {
          const leg = v.legs[i]
          const reached = i === 0 ? true : v.legs[i - 1].status === 'completed'
          return (
            <div key={i} className={cx('flex items-center', i < stops.length - 1 && 'flex-1')}>
              <div className="flex flex-col items-center">
                <span className={cx('size-3 rounded-full border-2', reached ? 'border-accent bg-accent' : 'border-white/30 bg-surface-2')} />
              </div>
              {leg && (
                <div className="mx-1 h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full origin-left rtl:origin-right rounded-full bg-accent transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `scaleX(${leg.status === 'completed' ? 1 : leg.status === 'active' ? v.legProgress : 0})` }}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="flex justify-between gap-2">
        {stops.map((name, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              const id = i === 0 ? v.legs[0].from : v.legs[i - 1].to
              if (LOCATION_BY_ID[id]) {
                useApp.getState().select({ type: 'location', id })
                useApp.getState().set({ tracking: false })
                globe.flyToLocation(id)
              }
            }}
            className={cx('min-w-0 flex-1 truncate text-xs text-muted hover:text-fg', i === 0 ? 'text-start' : i === stops.length - 1 ? 'text-end' : 'text-center')}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

function FleetRow({ v, selected }: { v: VehicleSnapshot; selected: boolean }) {
  return (
    <button
      type="button"
      onClick={() => useApp.getState().select({ type: 'vehicle', id: v.id })}
      className={cx('flex items-center gap-2 rounded-lg px-2 py-1 text-start', selected ? 'bg-accent/10' : 'hover:bg-white/5')}
    >
      <span className="w-14 shrink-0 font-mono text-xs text-fg">{v.id}</span>
      <span className="w-28 shrink-0 truncate text-xs text-muted">{v.destinationName}</span>
      <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full origin-left rtl:origin-right rounded-full bg-accent" style={{ transform: `scaleX(${v.progress})` }} />
      </span>
      <span className="w-9 shrink-0 text-end font-mono text-xs text-faint tabular">{Math.round(v.progress * 100)}%</span>
    </button>
  )
}

function EventLog() {
  const events = useSim((s) => s.events)
  return (
    <div className="scroll-thin max-h-40 space-y-1 overflow-y-auto rounded-xl bg-black/30 p-2" aria-live="polite">
      {!events.length && <div className="px-1 text-xs text-faint">Events appear here as trucks depart, arrive or are delayed.</div>}
      {events.map((e) => (
        <div key={e.id} className="flex gap-3 px-1 text-xs">
          <span className="shrink-0 font-mono text-faint tabular">{formatClock(e.clock).replace('Day ', 'D')}</span>
          <span className={cx(e.kind === 'delay' ? 'text-unverified' : e.kind === 'arrive' || e.kind === 'complete' ? 'text-accent' : 'text-muted')}>{e.text}</span>
        </div>
      ))}
    </div>
  )
}
