import { Fragment, useEffect, useState } from 'react'
import { ListBullets, MapTrifold } from '@phosphor-icons/react'
import { useLang } from './i18n'
import { InfoPanel } from './components/InfoPanel'
import { Intro } from './components/Intro'
import { MapControls } from './components/MapControls'
import { OpsStrip } from './components/OpsStrip'
import { Presentation, presentationControls } from './components/Presentation'
import { SettingsModal } from './components/SettingsModal'
import { Sidebar } from './components/Sidebar'
import { SimDock } from './components/SimDock'
import { SourcesModal } from './components/SourcesModal'
import { StatsModal } from './components/StatsModal'
import { Toasts } from './components/Toasts'
import { MODULES, TopBar, toggleFullscreen } from './components/TopBar'
import { LOCATION_BY_ID } from './data/locations'
import { WILAYA_BY_CODE } from './data/wilayas'
import { globe } from './globe/controller'
import { GlobeView } from './globe/GlobeView'
import { PowerBiWorkspace } from './modules/bi/PowerBiWorkspace'
import { AlcesWorkspace } from './modules/customs/AlcesWorkspace'
import { NumilogWorkspace } from './modules/NumilogWorkspace'
import { TraceModal } from './components/TraceModal'
import { ErpWorkspace } from './modules/ErpWorkspace'
import { MaritimeWorkspace } from './modules/MaritimeWorkspace'
import { OrderModal } from './modules/OrderModal'
import { OverviewWorkspace } from './modules/OverviewWorkspace'
import { AiWorkspace } from './modules/AiWorkspace'
import { TmsWorkspace } from './modules/TmsWorkspace'
import { WmsWorkspace } from './modules/wms/WmsWorkspace'
import { initOps, useOps } from './ops/model'
import { openOrder, openShipment } from './ops/nav'
import { engine, useSim } from './sim/engine'
import { SCENARIO_BY_ID } from './sim/scenarios'
import { useApp, type Workspace } from './store'

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null
  return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable))
}

const MAP_WORKSPACES: Workspace[] = ['overview', 'tms', 'maritime', 'numilog']
const FULL_WORKSPACES: Workspace[] = ['erp', 'wms', 'analytics', 'customs', 'ai']

export default function App() {
  const presentation = useApp((s) => s.presentation)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const modal = useApp((s) => s.modal)
  const orderModal = useApp((s) => s.orderModal)
  const introDone = useApp((s) => s.introDone)
  const globeStatus = useApp((s) => s.globe)
  const workspace = useApp((s) => s.workspace)
  const ctx = useApp((s) => s.ctx)
  const selection = useApp((s) => s.selection)
  const opsReady = useOps((s) => s.ready)
  const lang = useLang((s) => s.lang)
  const trace = useApp((s) => s.trace)
  const [mobileMapOnly, setMobileMapOnly] = useState(false)

  useEffect(() => {
    setMobileMapOnly(false)
  }, [workspace])

  // Shared operational data (ERP, WMS, TMS, maritime) on the existing simulation clock.
  useEffect(() => {
    initOps().catch((e) => useApp.getState().toast(`Operational data could not start: ${(e as Error).message}`, 'error'))
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, unknown>
      import('./ops/model').then((m) => (w.__ops = m))
      import('./ops/customs').then((m) => (w.__customs = m))
      import('./ops/presentation').then((m) => (w.__pres = m))
      w.__engine = engine
    }
  }, [])
  useEffect(() => {
    if (introDone && opsReady) engine.setKeepAlive(true)
  }, [introDone, opsReady])

  // Arrival of Network tab vehicles: highlight and open the destination panel for the lead truck.
  useEffect(() => {
    return engine.onArrival((vehicleId, locationId, final, kind) => {
      const app = useApp.getState()
      if (app.presentation || kind === 'ops') return
      const sim = useSim.getState()
      const lead = sim.vehicles[0]?.id === vehicleId || sim.vehicles.length <= 1
      const name = LOCATION_BY_ID[locationId]?.name ?? locationId
      if ((lead || sim.mode === 'manual') && app.workspace === 'network') {
        app.select({ type: 'location', id: locationId })
        if (final) app.toast(`${vehicleId} reached ${name}. Journey complete.`)
      } else {
        app.toast(`${vehicleId} arrived at ${name}.`)
      }
    })
  }, [])

  // Deep links: ?select= · ?wilaya= · ?scenario= · ?present=1 · ?module=erp|wms|tms|maritime|analytics · ?order= · ?shipment=
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const select = params.get('select')
    const wilaya = Number(params.get('wilaya'))
    const scenario = params.get('scenario')
    const present = params.get('present')
    const module = params.get('module') as Workspace | null
    const order = params.get('order')
    const shipment = params.get('shipment')
    if (!select && !wilaya && !scenario && !present && !module && !order && !shipment) return
    const app = useApp.getState()
    app.set({ introDone: true })
    if (module && MODULES.some((m) => m.id === module)) app.set({ workspace: module })
    setTimeout(() => {
      if (select && LOCATION_BY_ID[select]) {
        app.set({ workspace: 'network' })
        app.select({ type: 'location', id: select })
        globe.flyToLocation(select)
      } else if (wilaya && WILAYA_BY_CODE[wilaya]) {
        app.set({ workspace: 'network', section: 'wilayas' })
        app.select({ type: 'wilaya', code: wilaya })
        globe.flyToWilaya(wilaya)
      } else if (scenario && SCENARIO_BY_ID[scenario]) {
        app.set({ workspace: 'network', selectedScenario: scenario, section: 'routes' })
        engine.loadScenario(scenario).then(() => globe.flyNorth())
      } else if (!module) {
        globe.flyAlgeria(3)
      }
      const waitOps = (fn: () => void) => (useOps.getState().ready ? fn() : setTimeout(() => waitOps(fn), 300))
      if (order) waitOps(() => openOrder(order))
      if (shipment) waitOps(() => openShipment(shipment))
      if (present) app.set({ presentation: true })
    }, 700)
  }, [])

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const app = useApp.getState()
      if (!app.introDone) {
        if (e.key === 'Enter') {
          app.set({ introDone: true })
          globe.spin(false)
          globe.introFlight()
        }
        return
      }
      if (e.key === 'Escape') {
        if (app.trace !== null) app.set({ trace: null })
        else if (app.orderModal) app.set({ orderModal: false })
        else if (app.modal) app.set({ modal: null })
        else if (app.selection) app.select(null)
        else if (app.presentation) app.set({ presentation: false })
        return
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (e.key === ' ' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault()
        const sim = useSim.getState()
        if (app.presentation) presentationControls.togglePause()
        else if (sim.state === 'awaiting') engine.continueFromStop()
        else if (app.workspace === 'network' && sim.vehicles.length) engine.toggle()
        else engine.setKeepAlive(!sim.clockRunning)
      } else if (app.presentation && (key === 'n' || e.key === 'ArrowRight' || e.key === 'PageDown')) {
        e.preventDefault()
        presentationControls.next()
      } else if (app.presentation && (e.key === 'ArrowLeft' || e.key === 'PageUp')) {
        e.preventDefault()
        presentationControls.previous()
      } else if (/^[1-9]$/.test(e.key) && !app.presentation && MODULES[Number(e.key) - 1]) {
        app.set({ workspace: MODULES[Number(e.key) - 1].id })
      } else if (e.key === '/' && !app.presentation) {
        e.preventDefault()
        app.set({ workspace: 'network', sidebarOpen: true, section: ['wilayas', 'routes', 'history', 'sources'].includes(app.section) ? 'overview' : app.section })
        setTimeout(() => document.getElementById('global-search')?.focus(), 50)
      } else if (key === 'p') {
        app.set({ presentation: !app.presentation })
      } else if (key === 'f') {
        toggleFullscreen()
      } else if (key === 'h') {
        globe.flyAlgeria(2)
      } else if (key === 't') {
        app.set({ tracking: !app.tracking })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const rightPane = workspace === 'overview' || workspace === 'numilog' || (workspace === 'tms' && Boolean(ctx.shipmentId || ctx.truckId)) || (workspace === 'maritime' && Boolean(ctx.vesselId))
  const showInfo = selection && !(selection.type === 'vehicle' && (workspace === 'tms' || workspace === 'maritime'))

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <GlobeView />
      {/* Remount the interface on language change so English strings return untouched */}
      <Fragment key={lang}>

      {globeStatus.phase === 'error' && !FULL_WORKSPACES.includes(workspace) && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-surface-1 p-8">
          <div className="max-w-md space-y-2 text-center">
            <h1 className="text-2xl font-semibold text-fg">The 3D globe could not start</h1>
            <p className="text-sm text-muted">{globeStatus.message}</p>
            <p className="text-sm text-muted">ERP, WMS and Analytics still work from the top navigation.</p>
          </div>
        </div>
      )}

      {introDone && !presentation && (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col gap-2 md:inset-3 md:gap-3">
          <TopBar />
          <OpsStrip />
          <main id="main-controls" className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-2 md:flex-row md:gap-3">
            {workspace === 'network' && (
              <>
                {sidebarOpen && <div className={mobileMapOnly ? 'hidden lg:contents' : 'contents'}><Sidebar /></div>}
                <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-end gap-3 md:justify-between">
                  <div className={`w-full justify-end ${mobileMapOnly ? 'flex' : 'hidden md:flex'}`}>
                    <MapControls />
                  </div>
                  <div className={`w-full flex justify-center ${mobileMapOnly ? 'hidden lg:flex' : 'flex'}`}>
                    <SimDock />
                  </div>
                </div>
                {selection && (
                  <div className="flex min-h-0 flex-col items-end max-md:absolute max-md:inset-0 max-md:z-30">
                    <InfoPanel />
                  </div>
                )}
              </>
            )}
            {MAP_WORKSPACES.includes(workspace) && (
              <div className="relative min-h-0 min-w-0 flex-1">
                <div className={mobileMapOnly ? 'hidden lg:contents' : 'contents'}>
                  {workspace === 'overview' && opsReady && <OverviewWorkspace />}
                  {workspace === 'tms' && opsReady && <TmsWorkspace />}
                  {workspace === 'maritime' && opsReady && <MaritimeWorkspace />}
                  {workspace === 'numilog' && opsReady && <NumilogWorkspace />}
                </div>
                <div className={`pointer-events-none absolute top-0 end-0 max-h-full flex-row-reverse items-start gap-3 ${mobileMapOnly ? 'flex' : 'hidden lg:flex'} ${rightPane ? 'lg:end-[25.75rem]' : ''}`}>
                  <MapControls />
                  {showInfo && (
                    <div className="max-lg:fixed max-lg:inset-2 max-lg:z-30 lg:contents">
                      <InfoPanel />
                    </div>
                  )}
                </div>
              </div>
            )}
            {(workspace === 'network' || MAP_WORKSPACES.includes(workspace)) && (
              <button
                type="button"
                onClick={() => setMobileMapOnly((v) => !v)}
                className="glass pointer-events-auto fixed bottom-3 end-3 z-30 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-surface-1/90 px-4 py-2.5 text-sm font-semibold text-fg shadow-lg transition active:scale-[0.97] lg:hidden"
              >
                {mobileMapOnly ? <ListBullets size={16} className="text-accent" /> : <MapTrifold size={16} className="text-accent" />}
                {mobileMapOnly ? 'Show panels' : 'View map'}
              </button>
            )}
            {FULL_WORKSPACES.includes(workspace) && (
              <div className="min-h-0 min-w-0 flex-1">
                {!opsReady ? (
                  <div className="pointer-events-auto grid h-full place-items-center rounded-2xl bg-surface-1">
                    <div className="w-72 space-y-2">
                      <div className="skeleton h-4 rounded" />
                      <div className="skeleton h-4 w-2/3 rounded" />
                      <p className="text-sm text-muted">Preparing the simulated operational dataset…</p>
                    </div>
                  </div>
                ) : workspace === 'erp' ? (
                  <ErpWorkspace />
                ) : workspace === 'wms' ? (
                  <WmsWorkspace />
                ) : workspace === 'customs' ? (
                  <AlcesWorkspace />
                ) : workspace === 'ai' ? (
                  <AiWorkspace />
                ) : (
                  <PowerBiWorkspace />
                )}
              </div>
            )}
          </main>
        </div>
      )}

      {/* Full screen modules hide the paused globe behind an opaque backdrop */}
      {introDone && !presentation && FULL_WORKSPACES.includes(workspace) && <div className="absolute inset-0 z-10 bg-black" />}
      {introDone && presentation && <Presentation />}
      {modal === 'stats' && <StatsModal />}
      {modal === 'sources' && <SourcesModal />}
      {modal === 'settings' && <SettingsModal />}
      {orderModal && opsReady && <OrderModal />}
      {trace !== null && opsReady && <TraceModal />}
      <Toasts />
      {!introDone && <Intro />}
      </Fragment>
    </div>
  )
}
