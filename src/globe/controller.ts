import * as Cesium from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import { CATEGORY_META, LOCATIONS, LOCATION_BY_ID } from '../data/locations'
import { WILAYAS, WILAYA_BY_CODE } from '../data/wilayas'
import type { Category } from '../data/types'
import { engine, type LegStatus } from '../sim/engine'
import type { GlobeStatus, RenderMode, Selection, Settings } from '../store'
import { CUSTOMERS, CUSTOMER_BY_ID } from '../ops/catalog'
import { nodePoint } from '../data/nodes'
import { getLang, t } from '../i18n'
import { chevronIcon, dotIcon, markerIcon, ringIcon, vesselIcon } from './icons'

const GREEN = Cesium.Color.fromCssColorString('#46B565')
const BASE = import.meta.env.BASE_URL
const FONT = '500 13px Geist, system-ui, sans-serif'

type Ring = [number, number][]
interface RouteRecord {
  vehicleId: string
  legIndex: number
  entity: Cesium.Entity
  arrows: Cesium.Entity[]
  pulses: Cesium.Entity[]
  status: LegStatus | 'init'
  selected: boolean
}

export type PickHandler = (id: string | null) => void
export type HoverHandler = (id: string | null, x: number, y: number) => void

class GlobeController {
  viewer: Cesium.Viewer | null = null
  private handler: Cesium.ScreenSpaceEventHandler | null = null
  private locationEntities = new Map<string, Cesium.Entity>()
  private wilayaPoints = new Map<number, Cesium.Entity>()
  private wilayaRings = new Map<number, Ring[]>()
  private borderEntities: Cesium.Entity[] = []
  private nationalBorder: Cesium.Entity[] = []
  private highlight: Cesium.Entity[] = []
  private selectionRing: Cesium.Entity | null = null
  private routes: RouteRecord[] = []
  private vehicles = new Map<string, Cesium.Entity>()
  private tileset: Cesium.Cesium3DTileset | null = null
  private overlayLayers: Cesium.ImageryLayer[] = []
  private renderToken = 0
  private selectedVehicle: string | null = null
  private bordersLoaded: Promise<void> | null = null
  onPick: PickHandler = () => {}
  onHover: HoverHandler = () => {}
  onImageryFailure: (message: string) => void = () => {}

  init(container: HTMLElement) {
    if (this.viewer) return this.viewer
    const viewer = new Cesium.Viewer(container, {
      baseLayer: Cesium.ImageryLayer.fromProviderAsync(
        Cesium.TileMapServiceImageryProvider.fromUrl(Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII')),
      ),
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      animation: false,
      timeline: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      msaaSamples: window.matchMedia('(max-width: 767px)').matches ? 1 : 4,
      showRenderLoopErrors: false,
    })
    this.viewer = viewer
    const scene = viewer.scene
    scene.globe.baseColor = Cesium.Color.fromCssColorString('#0B1220')
    scene.globe.enableLighting = false
    scene.globe.showGroundAtmosphere = true
    scene.globe.depthTestAgainstTerrain = false
    scene.fog.enabled = !window.matchMedia('(max-width: 767px)').matches
    // The sun and moon add nothing without lighting, and the sun shader fails on some software GPUs.
    if (scene.sun) scene.sun.show = false
    if (scene.moon) scene.moon.show = false
    let recoveries = 0
    scene.renderError.addEventListener((_scene, error) => {
      const restart = (delay: number) =>
        setTimeout(() => {
          if (this.viewer && !this.viewer.isDestroyed() && this.renderingWanted) this.viewer.useDefaultRenderLoop = true
        }, delay)
      // A zero sized drawing buffer (minimised window, display change, capture) is transient: retry quietly.
      const canvas = viewer.canvas
      // Network failures surfacing through the render loop (blocked tiles, offline): retry quietly.
      if (error && typeof error === 'object' && 'statusCode' in (error as object)) {
        restart(800)
        return
      }
      if (!canvas.clientWidth || !canvas.clientHeight || /width to be greater than 0|height to be greater than 0/.test(String((error as Error)?.message))) {
        restart(400)
        return
      }
      // A shader that will not compile on this GPU: drop optional sky effects one by one and retry.
      if (/shader failed to compile/i.test(String((error as Error)?.message))) {
        if (scene.skyBox && scene.skyBox.show) {
          scene.skyBox.show = false
          restart(250)
          return
        }
        if (scene.skyAtmosphere && scene.skyAtmosphere.show) {
          scene.skyAtmosphere.show = false
          scene.globe.showGroundAtmosphere = false
          restart(250)
          return
        }
      }
      recoveries++
      console.error('[globe render error]', (error as Error)?.stack ?? error)
      if (recoveries > 3) {
        this.onImageryFailure(`3D rendering stopped after repeated errors (${(error as Error)?.message ?? 'unknown'}). Reload the page or switch to Offline mode in Settings.`)
        return
      }
      this.onImageryFailure('A rendering error occurred. The globe restarted automatically.')
      setTimeout(() => {
        if (this.viewer && !this.viewer.isDestroyed() && this.renderingWanted) this.viewer.useDefaultRenderLoop = true
      }, 250)
    })
    scene.postProcessStages.fxaa.enabled = true
    scene.screenSpaceCameraController.minimumZoomDistance = 120
    scene.screenSpaceCameraController.maximumZoomDistance = 45_000_000
    viewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(-12, 18, 26_000_000) })

    this.addLocations()
    this.addWilayaPoints()
    this.addCustomers()
    this.addSelectionRing()
    this.bindInput()
    this.bordersLoaded = this.loadBorders()
    return viewer
  }

  destroy() {
    this.handler?.destroy()
    this.handler = null
    if (this.viewer && !this.viewer.isDestroyed()) this.viewer.destroy()
    this.viewer = null
    this.locationEntities.clear()
    this.wilayaPoints.clear()
    this.wilayaRings.clear()
    this.borderEntities = []
    this.nationalBorder = []
    this.highlight = []
    this.routes = []
    this.vehicles.clear()
    this.tileset = null
    this.overlayLayers = []
    this.selectionRing = null
    this.vehicleRefs.clear()
    this.customerEntities = []
    this.textLabels = []
  }

  // ---------------- imagery, terrain and 3D tiles ----------------

  async applyRender(settings: Settings): Promise<GlobeStatus> {
    const viewer = this.viewer
    if (!viewer) return { phase: 'booting', render: 'offline', terrain: 'ellipsoid' }
    const token = ++this.renderToken
    const scene = viewer.scene
    const mobile = window.matchMedia('(max-width: 767px)').matches
    viewer.resolutionScale = mobile ? Math.min(window.devicePixelRatio || 1, 1.25) : settings.highQuality ? Math.min(window.devicePixelRatio || 1, 1.5) : 1
    scene.globe.maximumScreenSpaceError = mobile ? 2.0 : settings.highQuality ? 1.5 : 2.5

    // Clear previous mode
    if (this.tileset) {
      scene.primitives.remove(this.tileset)
      this.tileset = null
    }
    for (const layer of this.overlayLayers) viewer.imageryLayers.remove(layer, true)
    this.overlayLayers = []
    scene.globe.show = true

    let message: string | undefined
    let terrain: GlobeStatus['terrain'] = 'ellipsoid'
    if (settings.ionToken) {
      Cesium.Ion.defaultAccessToken = settings.ionToken
      try {
        const provider = await Cesium.createWorldTerrainAsync({ requestVertexNormals: true, requestWaterMask: true })
        if (token !== this.renderToken) return this.status(settings.preferredRender, terrain)
        viewer.terrainProvider = provider
        terrain = 'world'
      } catch {
        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider()
        message = 'Cesium World Terrain could not load. Check the Cesium ion token. Using a smooth ellipsoid.'
      }
    } else {
      viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider()
    }

    let render: RenderMode = settings.preferredRender
    if (render === 'photorealistic') {
      if (!settings.googleKey) {
        render = 'satellite'
        message = 'Photorealistic 3D Tiles need a Google Maps Platform key. Showing satellite imagery.'
      } else {
        try {
          const tileset = await Cesium.createGooglePhotorealistic3DTileset(
            { key: settings.googleKey },
            { maximumScreenSpaceError: settings.highQuality ? 12 : 24, showCreditsOnScreen: true },
          )
          if (token !== this.renderToken) return this.status(render, terrain)
          this.tileset = tileset
          scene.primitives.add(tileset)
          scene.globe.show = false
        } catch (error) {
          render = 'satellite'
          message = `Google Photorealistic 3D Tiles failed to load (${(error as Error)?.message ?? 'unknown error'}). Showing satellite imagery.`
        }
      }
    }

    if (render === 'satellite') {
      let provider: Cesium.ImageryProvider
      if (settings.ionToken) {
        try {
          provider = await Cesium.createWorldImageryAsync()
        } catch {
          provider = this.esriImagery()
        }
      } else {
        provider = this.esriImagery()
      }
      if (token !== this.renderToken) return this.status(render, terrain)
      const layer = viewer.imageryLayers.addImageryProvider(provider)
      this.overlayLayers.push(layer)
      this.watchImagery(provider, layer, token)
    }

    if (settings.showLabels && render !== 'photorealistic') {
      const labels = new Cesium.UrlTemplateImageryProvider({
        url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        maximumLevel: 13,
        credit: new Cesium.Credit('Labels © Esri'),
      })
      const labelLayer = viewer.imageryLayers.addImageryProvider(labels)
      labelLayer.alpha = 0.75
      this.overlayLayers.push(labelLayer)
    }

    await this.bordersLoaded
    this.setBordersVisible(settings.showBorders)
    this.setWilayaPointsVisible(settings.showWilayaPoints)
    return this.status(render, terrain, message)
  }

  private status(render: RenderMode, terrain: GlobeStatus['terrain'], message?: string): GlobeStatus {
    return { phase: 'ready', render, terrain, message }
  }

  private esriImagery() {
    return new Cesium.UrlTemplateImageryProvider({
      url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      maximumLevel: 19,
      credit: new Cesium.Credit('Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community'),
    })
  }

  /** Remove the online layer and keep the bundled Natural Earth base if tiles keep failing. */
  private watchImagery(provider: Cesium.ImageryProvider, layer: Cesium.ImageryLayer, token: number) {
    let errors = 0
    const remove = provider.errorEvent.addEventListener(() => {
      errors++
      if (errors === 25 && token === this.renderToken && this.viewer) {
        this.viewer.imageryLayers.remove(layer, true)
        this.overlayLayers = this.overlayLayers.filter((l) => l !== layer)
        this.onImageryFailure('Satellite imagery is unreachable. Showing the bundled Natural Earth imagery instead.')
        remove()
      }
    })
  }

  // ---------------- static layers ----------------

  private addLocations() {
    const viewer = this.viewer!
    const groups = new Map<string, string[]>()
    for (const l of LOCATIONS) {
      const key = `${l.coordinates.latitude.toFixed(3)},${l.coordinates.longitude.toFixed(3)}`
      groups.set(key, [...(groups.get(key) ?? []), l.id])
    }
    for (const l of LOCATIONS) {
      const key = `${l.coordinates.latitude.toFixed(3)},${l.coordinates.longitude.toFixed(3)}`
      const group = groups.get(key)!
      // Fan out records that share city level coordinates on screen only; the geographic position is unchanged.
      const index = group.indexOf(l.id)
      const angle = (index / group.length) * Math.PI * 2 - Math.PI / 2
      const radius = group.length > 1 ? 16 + group.length * 3 : 0
      const offset = new Cesium.Cartesian2(Math.cos(angle) * radius, Math.sin(angle) * radius)
      const meta = CATEGORY_META[l.category]
      const entity = viewer.entities.add({
        id: `loc:${l.id}`,
        position: Cesium.Cartesian3.fromDegrees(l.coordinates.longitude, l.coordinates.latitude),
        billboard: {
          image: markerIcon(l.category, meta.color),
          width: 30,
          height: 30,
          pixelOffset: offset,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          scaleByDistance: new Cesium.NearFarScalar(2.0e4, 1.25, 7.0e6, 0.5),
        },
      })
      this.addTextLabel(entity, () => t(l.name), { size: 13, bg: 'rgba(24,24,24,0.88)', offset: [offset.x + 20, offset.y], far: group.length > 1 ? 1.2e5 : 4.0e5 })
      this.locationEntities.set(l.id, entity)
    }
  }

  private textLabels: { entity: Cesium.Entity; text: () => string; style: TextStyle }[] = []

  /**
   * Text labels are drawn on a canvas and shown as billboards, because Cesium's own labels place
   * glyphs one by one and cannot shape Arabic. Child entities hide together with their parent.
   */
  private addTextLabel(parent: Cesium.Entity, text: () => string, style: TextStyle) {
    const image = textCanvas(text(), style)
    const entity = this.viewer!.entities.add({
      id: `lbl:${parent.id}`,
      parent,
      position: parent.position,
      billboard: {
        image: image.canvas,
        width: image.width,
        height: image.height,
        pixelOffset: new Cesium.Cartesian2(style.offset[0], style.offset[1]),
        horizontalOrigin: style.align === 'center' ? Cesium.HorizontalOrigin.CENTER : Cesium.HorizontalOrigin.LEFT,
        verticalOrigin: style.align === 'center' ? Cesium.VerticalOrigin.TOP : Cesium.VerticalOrigin.CENTER,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, style.far),
      },
    })
    this.textLabels.push({ entity, text, style })
  }

  /** Redraw every text label, for example after a language change or once web fonts load. */
  relabel() {
    for (const l of this.textLabels) {
      const image = textCanvas(l.text(), l.style)
      const b = l.entity.billboard!
      b.image = new Cesium.ConstantProperty(image.canvas)
      b.width = new Cesium.ConstantProperty(image.width)
      b.height = new Cesium.ConstantProperty(image.height)
    }
  }

  private customerEntities: Cesium.Entity[] = []

  /** Simulated ERP customers, drawn as hollow white diamonds at their city. */
  private addCustomers() {
    const viewer = this.viewer!
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 40
    const ctx = canvas.getContext('2d')!
    ctx.beginPath()
    ctx.moveTo(20, 6)
    ctx.lineTo(34, 20)
    ctx.lineTo(20, 34)
    ctx.lineTo(6, 20)
    ctx.closePath()
    ctx.fillStyle = 'rgba(16,18,20,0.9)'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#F2F3F5'
    ctx.stroke()
    for (const c of CUSTOMERS) {
      const [lon, lat] = nodePoint(c.node)
      const entity = viewer.entities.add({
          id: `cus:${c.id}`,
          position: Cesium.Cartesian3.fromDegrees(lon, lat),
          billboard: {
            image: canvas,
            width: 18,
            height: 18,
            pixelOffset: new Cesium.Cartesian2(-14, 10),
            heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            scaleByDistance: new Cesium.NearFarScalar(2.0e4, 1.2, 7.0e6, 0.55),
          },
        })
      this.customerEntities.push(entity)
      this.addTextLabel(entity, () => `${t(c.name)} · ${t('simulated customer')}`, { size: 12, color: '#D9DCE1', bg: 'rgba(24,24,24,0.82)', offset: [-2, 10], far: 1.5e5 })
    }
  }

  setCustomersVisible(show: boolean) {
    for (const e of this.customerEntities) e.show = show
  }

  /** Pause Cesium rendering while a full screen workspace covers the globe. Vehicles keep moving in the engine. */
  private renderingWanted = true
  setRendering(on: boolean) {
    this.renderingWanted = on
    if (this.viewer && !this.viewer.isDestroyed()) this.viewer.useDefaultRenderLoop = on
  }

  private addWilayaPoints() {
    const viewer = this.viewer!
    for (const w of WILAYAS) {
      const entity = viewer.entities.add({
        id: `wil:${w.code}`,
        position: Cesium.Cartesian3.fromDegrees(w.longitude, w.latitude),
        billboard: {
          image: dotIcon('#D9DCE1', 3.5),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 9.0e6),
        },
      })
      this.addTextLabel(entity, () => `${w.code}  ${getLang() === 'ar' ? w.nameAr : w.name}`, { size: 12, color: '#C9CDD3', outline: true, offset: [0, 16], align: 'center', far: 2.6e6 })
      this.wilayaPoints.set(w.code, entity)
    }
  }

  private async loadBorders() {
    const viewer = this.viewer!
    try {
      const [adm1, adm0] = await Promise.all([
        fetch(`${BASE}data/adm1.geojson`).then((r) => r.json()),
        fetch(`${BASE}data/adm0.geojson`).then((r) => r.json()),
      ])
      // A newer viewer may exist (React StrictMode remount); this load belongs to the old one.
      if (this.viewer !== viewer || viewer.isDestroyed()) return
      for (const feature of adm1.features) {
        const code = Number(String(feature.properties.shapeISO).replace('DZ-', ''))
        const rings = outerRings(feature.geometry)
        this.wilayaRings.set(code, rings)
        for (const ring of rings) {
          this.borderEntities.push(
            viewer.entities.add({
              id: `border:${code}:${this.borderEntities.length}`,
              polyline: {
                positions: Cesium.Cartesian3.fromDegreesArray(ring.flat()),
                width: 1.2,
                material: Cesium.Color.WHITE.withAlpha(0.26),
                clampToGround: true,
              },
            }),
          )
        }
      }
      for (const feature of adm0.features) {
        for (const ring of outerRings(feature.geometry)) {
          this.nationalBorder.push(
            viewer.entities.add({
              id: `national:${this.nationalBorder.length}`,
              polyline: {
                positions: Cesium.Cartesian3.fromDegreesArray(ring.flat()),
                width: 2.5,
                material: GREEN.withAlpha(0.85),
                clampToGround: true,
              },
            }),
          )
        }
      }
    } catch {
      if (this.viewer !== viewer || viewer.isDestroyed()) return
      this.onImageryFailure('Wilaya boundaries could not be loaded. Capitals remain selectable.')
    }
  }

  private addSelectionRing() {
    const start = performance.now()
    this.selectionRing = this.viewer!.entities.add({
      id: 'selection-ring',
      show: false,
      position: Cesium.Cartesian3.fromDegrees(0, 0),
      billboard: {
        image: ringIcon('#46B565'),
        width: 64,
        height: 64,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scale: new Cesium.CallbackProperty(() => 0.85 + 0.15 * Math.sin((performance.now() - start) / 260), false),
      },
    })
  }

  setBordersVisible(show: boolean) {
    for (const e of this.borderEntities) e.show = show
  }

  setWilayaPointsVisible(show: boolean) {
    for (const e of this.wilayaPoints.values()) e.show = show
  }

  setLocationFilter(hidden: Category[], wilaya: number | null, search: string) {
    const q = search.trim().toLowerCase()
    for (const l of LOCATIONS) {
      const entity = this.locationEntities.get(l.id)
      if (!entity) continue
      const matchesSearch = !q || `${l.name} ${l.kind} ${l.operator}`.toLowerCase().includes(q)
      entity.show = !hidden.includes(l.category) && (wilaya === null || l.wilayaCode === wilaya) && matchesSearch
    }
  }

  // ---------------- selection ----------------

  showSelection(selection: Selection) {
    const viewer = this.viewer
    if (!viewer || !this.selectionRing) return
    for (const e of this.highlight) viewer.entities.remove(e)
    this.highlight = []
    this.selectedVehicle = selection?.type === 'vehicle' ? selection.id : null
    this.refreshRouteSelection()
    if (!selection || selection.type === 'vehicle') {
      this.selectionRing.show = false
      return
    }
    if (selection.type === 'customer') {
      const c = CUSTOMER_BY_ID[selection.id]
      const [lon, lat] = nodePoint(c.node)
      this.selectionRing.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.fromDegrees(lon, lat))
      this.selectionRing.show = true
      return
    }
    if (selection.type === 'location') {
      const l = LOCATION_BY_ID[selection.id]
      this.selectionRing.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.fromDegrees(l.coordinates.longitude, l.coordinates.latitude))
      this.selectionRing.show = true
      return
    }
    const w = WILAYA_BY_CODE[selection.code]
    this.selectionRing.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.fromDegrees(w.longitude, w.latitude))
    this.selectionRing.show = true
    const rings = this.wilayaRings.get(w.parentCode ?? w.code) ?? []
    const isParent = Boolean(w.parentCode)
    for (const ring of rings) {
      const positions = Cesium.Cartesian3.fromDegreesArray(ring.flat())
      this.highlight.push(
        viewer.entities.add({
          polygon: {
            hierarchy: new Cesium.PolygonHierarchy(positions),
            material: (isParent ? Cesium.Color.WHITE : GREEN).withAlpha(isParent ? 0.06 : 0.16),
            classificationType: Cesium.ClassificationType.BOTH,
          },
        }),
        viewer.entities.add({
          polyline: {
            positions,
            width: 3,
            clampToGround: true,
            material: isParent
              ? new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.WHITE.withAlpha(0.7), dashLength: 18 })
              : GREEN,
          },
        }),
      )
    }
  }

  arrivalBurst(locationId: string) {
    const viewer = this.viewer
    const l = LOCATION_BY_ID[locationId]
    if (!viewer || !l) return
    const start = performance.now()
    const burst = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(l.coordinates.longitude, l.coordinates.latitude),
      billboard: {
        image: ringIcon('#7BE09A'),
        width: 128,
        height: 128,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scale: new Cesium.CallbackProperty(() => 0.3 + ((performance.now() - start) / 1800) * 1.4, false),
        color: new Cesium.CallbackProperty(() => Cesium.Color.WHITE.withAlpha(Math.max(0, 1 - (performance.now() - start) / 1800)), false),
      },
    })
    setTimeout(() => this.viewer?.entities.remove(burst), 1900)
  }

  // ---------------- simulation layers ----------------

  /** Add, keep or remove globe entities so they match the engine's vehicles (scenario, manual and TMS). */
  rebuildSimulation() {
    const viewer = this.viewer
    if (!viewer) return
    const current = new Map(engine.getVehicles().map((v) => [v.id, v]))
    const trackedId = viewer.trackedEntity ? String(viewer.trackedEntity.id).replace('veh:', '') : null
    for (const [id, ref] of this.vehicleRefs) {
      if (current.get(id) !== ref) this.removeVehicleEntities(id)
    }
    for (const v of current.values()) {
      if (this.vehicleRefs.get(v.id) === v) continue
      this.addVehicleEntities(v)
    }
    if (trackedId) {
      const entity = this.vehicles.get(trackedId)
      viewer.trackedEntity = entity
    }
    this.updateRouteStyles(true)
  }

  private vehicleRefs = new Map<string, unknown>()

  private removeVehicleEntities(id: string) {
    const viewer = this.viewer!
    for (const r of this.routes.filter((x) => x.vehicleId === id)) {
      viewer.entities.remove(r.entity)
      for (const a of r.arrows) viewer.entities.remove(a)
      for (const p of r.pulses) viewer.entities.remove(p)
    }
    this.routes = this.routes.filter((x) => x.vehicleId !== id)
    const e = this.vehicles.get(id)
    if (e) viewer.entities.remove(e)
    this.vehicles.delete(id)
    this.vehicleRefs.delete(id)
  }

  private addVehicleEntities(v: ReturnType<typeof engine.getVehicles>[number]) {
    const viewer = this.viewer!
    const isOps = v.origin_kind === 'ops'
      v.legs.forEach((leg, legIndex) => {
        const entity = viewer.entities.add({
          id: `route:${v.id}:${legIndex}:${Date.now()}`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(leg.route.coords.flat()),
            width: 3,
            material: Cesium.Color.WHITE.withAlpha(0.5),
            clampToGround: leg.mode === 'road',
          },
        })
        // Direction chevrons roughly every 30 km
        const arrows: Cesium.Entity[] = []
        const step = Math.max(12_000, leg.line.length / 14)
        for (let d = step / 2; d < leg.line.length; d += step) {
          const [lon, lat] = leg.line.at(d)
          const heading = leg.line.headingAt(d, 1500)
          arrows.push(
            viewer.entities.add({
              position: Cesium.Cartesian3.fromDegrees(lon, lat),
              billboard: {
                image: chevronIcon('#FFFFFF'),
                width: 16,
                height: 16,
                rotation: -Cesium.Math.toRadians(heading),
                alignedAxis: Cesium.Cartesian3.UNIT_Z,
                heightReference: leg.mode === 'road' ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
                distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 2.2e6),
                color: Cesium.Color.WHITE.withAlpha(0.7),
              },
            }),
          )
        }
        // Flow pulses travel from the vehicle towards the destination on the active leg
        const pulses: Cesium.Entity[] = []
        const record: RouteRecord = { vehicleId: v.id, legIndex, entity, arrows, pulses, status: 'init', selected: false }
        for (let j = 0; j < 3; j++) {
          pulses.push(
            viewer.entities.add({
              show: false,
              position: new Cesium.CallbackPositionProperty(() => {
                const progress = engine.getLegProgress(v.id, legIndex)
                const startDistance = progress * leg.line.length
                const span = leg.line.length - startDistance
                const t = ((performance.now() / 2600 + j / 3) % 1) * span
                const [lon, lat] = leg.line.at(startDistance + t)
                return Cesium.Cartesian3.fromDegrees(lon, lat, 30)
              }, false),
              point: {
                pixelSize: 6,
                color: Cesium.Color.fromCssColorString('#B9F5C9'),
                outlineColor: GREEN.withAlpha(0.6),
                outlineWidth: 3,
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
              },
            }),
          )
        }
        this.routes.push(record)
      })

      const vehicleId = v.id
      const pose = () => engine.getVehiclePose(vehicleId)
      const entity = viewer.entities.add({
        id: `veh:${vehicleId}`,
        position: new Cesium.CallbackPositionProperty(() => {
          const p = pose()
          return Cesium.Cartesian3.fromDegrees(p?.position[0] ?? 0, p?.position[1] ?? 0)
        }, false),
        orientation: new Cesium.CallbackProperty(() => {
          const p = pose()
          if (!p) return Cesium.Quaternion.IDENTITY
          const position = Cesium.Cartesian3.fromDegrees(p.position[0], p.position[1])
          // The glTF truck faces +X; Cesium heading 0 points east, so offset compass bearing by 90 degrees.
          return Cesium.Transforms.headingPitchRollQuaternion(position, new Cesium.HeadingPitchRoll(Cesium.Math.toRadians(p.heading - 90), 0, 0))
        }, false),
        model: {
          uri: `${BASE}models/${v.livery === 'numilog' ? 'truck-numilog' : v.livery === 'partner' ? 'truck-partner' : 'truck-cevital'}.glb`,
          // Dynamic image based lighting compiles a heavy shader that fails on some software GPUs.
          environmentMapOptions: { enabled: false },
          minimumPixelSize: 54,
          maximumScale: 6000,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          // Liveries (Cevital, NUMILOG, neutral partner) are baked into the textures; no tint.
          silhouetteColor: GREEN,
          silhouetteSize: new Cesium.CallbackProperty(() => (this.selectedVehicle === vehicleId ? 2.5 : 1), false),
          show: new Cesium.CallbackProperty(() => pose()?.mode !== 'sea', false),
        },
        billboard: {
          image: vesselIcon('#4C8DFF'),
          width: 36,
          height: 36,
          alignedAxis: Cesium.Cartesian3.UNIT_Z,
          rotation: new Cesium.CallbackProperty(() => -Cesium.Math.toRadians(pose()?.heading ?? 0), false),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          show: new Cesium.CallbackProperty(() => pose()?.mode === 'sea', false),
        },
        label: {
          text: vehicleId,
          font: '600 12px "Geist Mono", ui-monospace, monospace',
          fillColor: Cesium.Color.WHITE,
          showBackground: true,
          backgroundColor: (isOps ? Cesium.Color.fromCssColorString(v.livery === 'partner' ? '#5C636E' : v.livery === 'numilog' ? '#293D94' : '#1D4F9C') : GREEN).withAlpha(0.9),
          backgroundPadding: new Cesium.Cartesian2(6, 3),
          pixelOffset: new Cesium.Cartesian2(0, -44),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3.0e6),
        },
        viewFrom: new Cesium.Cartesian3(-1800, -3200, 2400),
      })
      this.vehicles.set(vehicleId, entity)
    this.vehicleRefs.set(v.id, v)
  }

  /** Restyle route legs when their status changes. Cheap to call on every snapshot. */
  updateRouteStyles(force = false) {
    for (const r of this.routes) {
      const vehicle = engine.getVehicles().find((v) => v.id === r.vehicleId)
      if (!vehicle) continue
      const status = vehicle.legs[r.legIndex].status
      const selected = this.selectedVehicle === r.vehicleId
      if (!force && status === r.status && selected === r.selected) continue
      r.status = status
      r.selected = selected
      const polyline = r.entity.polyline!
      if (status === 'active') {
        polyline.material = new Cesium.PolylineGlowMaterialProperty({ color: GREEN, glowPower: 0.25, taperPower: 1 })
        polyline.width = new Cesium.ConstantProperty(selected ? 14 : 11)
      } else if (status === 'completed') {
        polyline.material = new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString('#2F8F5B').withAlpha(0.9))
        polyline.width = new Cesium.ConstantProperty(selected ? 5 : 3.5)
      } else {
        polyline.material = new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.WHITE.withAlpha(selected ? 0.85 : 0.5), gapColor: Cesium.Color.TRANSPARENT, dashLength: 16 })
        polyline.width = new Cesium.ConstantProperty(selected ? 3.5 : 2.5)
      }
      for (const a of r.arrows) a.show = status !== 'completed'
      for (const p of r.pulses) p.show = status === 'active'
    }
  }

  private refreshRouteSelection() {
    this.updateRouteStyles(false)
  }

  track(vehicleId: string | null) {
    const viewer = this.viewer
    if (!viewer) return
    const entity = vehicleId ? this.vehicles.get(vehicleId) : undefined
    if (entity) {
      if (viewer.trackedEntity !== entity) viewer.trackedEntity = entity
    } else if (viewer.trackedEntity) {
      viewer.trackedEntity = undefined
    }
  }

  // ---------------- camera ----------------

  flyToPoint(longitude: number, latitude: number, range = 55_000, duration = 2.2) {
    const viewer = this.viewer
    if (!viewer) return
    viewer.trackedEntity = undefined
    viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(longitude, latitude), 10), {
      offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-48), range),
      duration,
      easingFunction: Cesium.EasingFunction.QUARTIC_IN_OUT,
    })
  }

  flyToLocation(id: string) {
    const l = LOCATION_BY_ID[id]
    if (l) this.flyToPoint(l.coordinates.longitude, l.coordinates.latitude, l.precision === 'city' ? 70_000 : 40_000)
  }

  flyToWilaya(code: number) {
    const viewer = this.viewer
    const w = WILAYA_BY_CODE[code]
    if (!viewer || !w) return
    viewer.trackedEntity = undefined
    const rings = w.parentCode ? null : this.wilayaRings.get(code)
    if (rings?.length) {
      const all = rings.flat()
      const lons = all.map((p) => p[0])
      const lats = all.map((p) => p[1])
      const pad = 0.25
      viewer.camera.flyTo({
        destination: Cesium.Rectangle.fromDegrees(Math.min(...lons) - pad, Math.min(...lats) - pad * 2, Math.max(...lons) + pad, Math.max(...lats) + pad),
        duration: 2.2,
        easingFunction: Cesium.EasingFunction.QUARTIC_IN_OUT,
      })
    } else {
      this.flyToPoint(w.longitude, w.latitude, 420_000)
    }
  }

  flyAlgeria(duration = 3) {
    const viewer = this.viewer
    if (!viewer) return
    viewer.trackedEntity = undefined
    viewer.camera.flyTo({ destination: Cesium.Rectangle.fromDegrees(-9.5, 18.2, 12.8, 38.2), duration, easingFunction: Cesium.EasingFunction.QUARTIC_IN_OUT })
  }

  flyNorth(duration = 2.5) {
    const viewer = this.viewer
    if (!viewer) return
    viewer.trackedEntity = undefined
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(3.0, 31.4, 640_000),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(-50), roll: 0 },
      duration,
      easingFunction: Cesium.EasingFunction.QUARTIC_IN_OUT,
    })
  }

  flyMediterranean(duration = 2.5) {
    const viewer = this.viewer
    if (!viewer) return
    viewer.trackedEntity = undefined
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(3.0, 30.6, 1_350_000),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(-52), roll: 0 },
      duration,
      easingFunction: Cesium.EasingFunction.QUARTIC_IN_OUT,
    })
  }

  flySpace(duration = 2.5) {
    const viewer = this.viewer
    if (!viewer) return
    viewer.trackedEntity = undefined
    viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(2.5, 24, 22_000_000), duration })
  }

  /** Opening sequence: Earth from space, then a long descent onto Algeria. */
  introFlight() {
    const viewer = this.viewer
    if (!viewer) return
    viewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(-35, 12, 30_000_000) })
    viewer.camera.flyTo({
      destination: Cesium.Rectangle.fromDegrees(-9.5, 18.2, 12.8, 38.2),
      duration: 5.5,
      easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
    })
  }

  zoom(factor: number) {
    const camera = this.viewer?.camera
    if (!camera) return
    const height = camera.positionCartographic.height
    if (factor > 0) camera.zoomIn(height * 0.4)
    else camera.zoomOut(height * 0.6)
  }

  private spinHandle = 0
  /** Slow rotation used behind the intro screen. */
  spin(on: boolean) {
    cancelAnimationFrame(this.spinHandle)
    this.spinHandle = 0
    if (!on || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let last = performance.now()
    const frame = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      this.viewer?.camera.rotate(Cesium.Cartesian3.UNIT_Z, -0.05 * dt)
      this.spinHandle = requestAnimationFrame(frame)
    }
    this.spinHandle = requestAnimationFrame(frame)
  }

  // ---------------- input ----------------

  private bindInput() {
    const viewer = this.viewer!
    this.handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)
    const idOf = (picked: unknown): string | null => {
      const entity = (picked as { id?: unknown })?.id
      if (entity instanceof Cesium.Entity) {
        const id = String(entity.id)
        const clean = id.startsWith('lbl:') ? id.slice(4) : id
        if (clean.startsWith('loc:') || clean.startsWith('wil:') || clean.startsWith('veh:') || clean.startsWith('cus:')) return clean
      }
      return null
    }
    this.handler.setInputAction((e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      this.onPick(idOf(viewer.scene.pick(e.position)))
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)
    let pending = false
    let last: Cesium.Cartesian2 | null = null
    this.handler.setInputAction((e: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
      last = e.endPosition
      if (pending) return
      pending = true
      requestAnimationFrame(() => {
        pending = false
        if (!last || !this.viewer) return
        const id = idOf(viewer.scene.pick(last))
        viewer.scene.canvas.style.cursor = id ? 'pointer' : ''
        this.onHover(id, last.x, last.y)
      })
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE)
  }
}

interface TextStyle {
  size: number
  color?: string
  bg?: string
  outline?: boolean
  offset: [number, number]
  align?: 'left' | 'center'
  far: number
}

function textCanvas(text: string, style: TextStyle) {
  const scale = 2
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = `500 ${style.size * scale}px Geist, 'IBM Plex Sans Arabic', system-ui, sans-serif`
  ctx.font = font
  const padX = (style.bg ? 8 : 4) * scale
  const padY = (style.bg ? 4 : 2) * scale
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2
  const h = Math.ceil(style.size * 1.55 * scale) + padY * 2
  canvas.width = w
  canvas.height = h
  ctx.font = font
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (style.bg) {
    ctx.fillStyle = style.bg
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, 6 * scale)
    ctx.fill()
  }
  if (style.outline) {
    ctx.lineWidth = 3 * scale
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.lineJoin = 'round'
    ctx.strokeText(text, w / 2, h / 2)
  }
  ctx.fillStyle = style.color ?? '#FFFFFF'
  ctx.fillText(text, w / 2, h / 2)
  return { canvas, width: w / scale, height: h / scale }
}

function outerRings(geometry: { type: string; coordinates: number[][][] | number[][][][] }): Ring[] {
  if (geometry.type === 'Polygon') return [(geometry.coordinates as number[][][])[0] as Ring]
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates as number[][][][]).map((p) => p[0] as Ring)
  return []
}

export const globe = new GlobeController()
if (import.meta.env.DEV) (window as unknown as { __globe: GlobeController }).__globe = globe
export type { Category }
