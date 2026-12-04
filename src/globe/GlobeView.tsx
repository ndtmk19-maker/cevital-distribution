import { useEffect, useRef, useState } from 'react'
import { LOCATION_BY_ID, CATEGORY_META } from '../data/locations'
import { WILAYA_BY_CODE } from '../data/wilayas'
import { engine, useSim } from '../sim/engine'
import { useApp } from '../store'
import { globe } from './controller'
import { getModel } from '../ops/model'
import { useLang } from '../i18n'
import { relatedContext } from '../ops/nav'
import { CUSTOMER_BY_ID } from '../ops/catalog'

/** Turn a picked entity id into an app selection. */
export function selectFromPick(id: string | null) {
  const app = useApp.getState()
  if (!id) return
  if (id.startsWith('loc:')) {
    const locationId = id.slice(4)
    app.select({ type: 'location', id: locationId })
    globe.flyToLocation(locationId)
  } else if (id.startsWith('wil:')) {
    const code = Number(id.slice(4))
    app.select({ type: 'wilaya', code })
    globe.flyToWilaya(code)
  } else if (id.startsWith('veh:')) {
    const vehicleId = id.slice(4)
    app.select({ type: 'vehicle', id: vehicleId })
    app.set({ tracking: true })
    // A TMS truck or vessel carries its shipment context to ERP, WMS and TMS.
    const m = getModel()
    const truck = m?.trucks.find((t) => t.id === vehicleId)
    if (truck) app.setCtx(truck.shipmentId ? { ...relatedContext(m.shipments.find((x) => x.id === truck.shipmentId)!.orderId), truckId: truck.id } : { truckId: truck.id })
    if (m?.voyages.some((v) => v.vesselId === vehicleId)) app.setCtx({ vesselId: vehicleId })
  } else if (id.startsWith('cus:')) {
    app.select({ type: 'customer', id: id.slice(4) })
    app.setCtx({ customerId: id.slice(4) })
  }
}

/** Workspaces that cover the globe completely; Cesium rendering pauses there. */
const FULLSCREEN = ['erp', 'wms', 'analytics', 'customs', 'ai']

export function GlobeView() {
  const container = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ text: string; sub: string; x: number; y: number } | null>(null)

  useEffect(() => {
    if (!container.current) return
    let viewer
    try {
      viewer = globe.init(container.current)
    } catch (error) {
      useApp.getState().set({
        globe: { phase: 'error', render: 'offline', terrain: 'ellipsoid', message: `WebGL could not start: ${(error as Error).message}. Try another browser or enable hardware acceleration.` },
      })
      return
    }
    globe.onPick = selectFromPick
    globe.onHover = (id, x, y) => {
      if (!id) return setTip(null)
      if (id.startsWith('loc:')) {
        const l = LOCATION_BY_ID[id.slice(4)]
        setTip({ text: l.name, sub: `${CATEGORY_META[l.category].label} · ${l.operator}`, x, y })
      } else if (id.startsWith('wil:')) {
        const w = WILAYA_BY_CODE[Number(id.slice(4))]
        setTip({ text: `${w.code} · ${w.name}`, sub: `Wilaya · ${w.nameAr}`, x, y })
      } else if (id.startsWith('cus:')) {
        const c = CUSTOMER_BY_ID[id.slice(4)]
        setTip({ text: c.name, sub: `${c.channel} · ${c.city} · simulated customer`, x, y })
      } else {
        const m = getModel()
        const truck = m?.trucks.find((t) => t.id === id.slice(4))
        const sub = truck?.shipmentId ? `TMS truck · shipment ${truck.shipmentId}` : 'Simulated vehicle, not real fleet tracking'
        setTip({ text: id.slice(4), sub, x, y })
      }
    }
    globe.onImageryFailure = (message) => useApp.getState().toast(message, 'warning')

    // Render mode follows settings
    let lastKey = ''
    const applySettings = () => {
      const s = useApp.getState().settings
      const key = [s.googleKey, s.ionToken, s.preferredRender, s.showLabels, s.highQuality].join('|')
      if (key === lastKey) {
        globe.setBordersVisible(s.showBorders)
        globe.setWilayaPointsVisible(s.showWilayaPoints)
        return
      }
      lastKey = key
      useApp.getState().set({ globe: { ...useApp.getState().globe, phase: useApp.getState().globe.phase === 'ready' ? 'ready' : 'booting' } })
      globe.applyRender(s).then((status) => {
        useApp.getState().set({ globe: status })
        if (status.message) useApp.getState().toast(status.message, 'warning')
      })
    }
    applySettings()

    const unsubApp = useApp.subscribe((state, prev) => {
      if (state.settings !== prev.settings) applySettings()
      if (state.hiddenCategories !== prev.hiddenCategories || state.wilayaFilter !== prev.wilayaFilter || state.search !== prev.search) {
        globe.setLocationFilter(state.hiddenCategories, state.wilayaFilter, state.search)
      }
      if (state.selection !== prev.selection) globe.showSelection(state.selection)
      if (state.tracking !== prev.tracking || state.selection !== prev.selection || state.workspace !== prev.workspace) syncTracking()
      if (state.workspace !== prev.workspace) globe.setRendering(!FULLSCREEN.includes(state.workspace))
    })

    let revision = -1
    const syncTracking = () => {
      const app = useApp.getState()
      const sim = useSim.getState()
      if (!app.tracking) return globe.track(null)
      if (app.selection?.type === 'vehicle') return globe.track(app.selection.id)
      if (app.workspace !== 'network' || sim.state === 'idle' || sim.state === 'ready') return globe.track(null)
      globe.track(sim.vehicles[0]?.id ?? null)
    }
    const unsubSim = useSim.subscribe((state, prev) => {
      if (state.revision !== revision) {
        revision = state.revision
        globe.rebuildSimulation()
      } else {
        globe.updateRouteStyles()
      }
      if (state.state !== prev.state) syncTracking()
      // Re-attach tracking once a newly dispatched truck exists on the globe.
      if (state.revision !== prev.revision) syncTracking()
    })
    const offArrival = engine.onArrival((_vehicle, locationId) => globe.arrivalBurst(locationId))
    // Labels are canvas images: redraw them for the active language and once web fonts are ready.
    const unsubLang = useLang.subscribe(() => globe.relabel())
    document.fonts?.ready.then(() => globe.relabel())

    return () => {
      unsubApp()
      unsubSim()
      offArrival()
      unsubLang()
      globe.destroy()
      void viewer
    }
  }, [])

  return (
    <div className="absolute inset-0">
      <div ref={container} className="absolute inset-0" aria-label="Interactive 3D globe of the Cevital logistics network" role="application" />
      {tip && (
        <div
          className="pointer-events-none absolute z-30 rounded-lg border border-white/10 bg-surface-1/95 px-3 py-2 shadow-xl"
          style={{ transform: `translate(${tip.x + 14}px, ${tip.y + 14}px)`, left: 0, top: 0 }}
        >
          <div className="text-sm font-medium text-fg">{tip.text}</div>
          <div className="text-xs text-muted">{tip.sub}</div>
        </div>
      )}
    </div>
  )
}
