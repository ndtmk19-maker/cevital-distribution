import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PRODUCT_BY_SKU, RAW_MATERIALS, SITE_BY_ID, type Site } from '../../ops/catalog'
import { getModel, type Bin } from '../../ops/model'
import { t } from '../../i18n'
import { AISLE, BAY_W, FRONT, LEVEL_H, RACK_D, siteBins, siteSize, type BinGeom } from '../../ops/layout'

export type ColorMode = 'product' | 'status' | 'age'

const STATUS_COLOR = { stored: new THREE.Color('#46B565'), reserved: new THREE.Color('#E6B33C'), incoming: new THREE.Color('#4C8DFF') }

function labelSprite(source: string, opts: { size?: number; color?: string; bg?: string } = {}) {
  const text = t(source)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = `600 ${48}px Geist, 'IBM Plex Sans Arabic', system-ui, sans-serif`
  ctx.font = font
  const w = Math.ceil(ctx.measureText(text).width) + 40
  canvas.width = w
  canvas.height = 80
  ctx.font = font
  if (opts.bg) {
    ctx.fillStyle = opts.bg
    ctx.beginPath()
    ctx.roundRect(0, 0, w, 80, 16)
    ctx.fill()
  }
  ctx.fillStyle = opts.color ?? '#F2F3F5'
  ctx.textBaseline = 'middle'
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'
  ctx.fillText(text, w / 2, 42)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  const size = opts.size ?? 1
  sprite.scale.set((w / 80) * size, size, 1)
  return sprite
}

function floorLabel(source: string, x: number, z: number, size = 1.4, color = '#C9CDD3') {
  const text = t(source)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = "700 64px Geist, 'IBM Plex Sans Arabic', system-ui, sans-serif"
  ctx.font = font
  const w = Math.ceil(ctx.measureText(text).width) + 20
  canvas.width = w
  canvas.height = 90
  ctx.font = font
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'
  ctx.fillText(text, w / 2, 48)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry((w / 90) * size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, depthWrite: false }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, 0.02, z)
  return mesh
}

interface Forklift {
  group: THREE.Group
  load: THREE.Mesh
  forks: THREE.Group
}

/** Imperative three.js scene for one site; reads the shared operational model every frame. */
export class TwinScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private raf = 0
  private content = new THREE.Group()
  private site: Site | null = null
  private geoms: BinGeom[] = []
  private geomIndex = new Map<string, number>()
  private loads!: THREE.InstancedMesh
  private bases!: THREE.InstancedMesh
  private ghosts!: THREE.InstancedMesh
  private pickMesh!: THREE.InstancedMesh
  private staged!: THREE.InstancedMesh
  private forklifts: Forklift[] = []
  private trucks: THREE.Group[] = []
  private silos: THREE.Mesh[] = []
  private selection: THREE.LineSegments
  private hover: THREE.LineSegments
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private lastVersion = -1
  private camTarget: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null
  private size = { width: 60, length: 60 }
  private areas = { receiving: new THREE.Vector3(), dispatch: new THREE.Vector3(), packing: new THREE.Vector3() }
  colorMode: ColorMode = 'product'
  selectedBin: string | null = null
  onSelect: (binId: string | null) => void = () => {}
  onHover: (binId: string | null, x: number, y: number) => void = () => {}
  versionSource: () => number = () => 0

  private logoTex: THREE.Texture | null = null
  private logoTexture() {
    if (!this.logoTex) {
      this.logoTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}brand/cevital-oval.png`)
      this.logoTex.colorSpace = THREE.SRGBColorSpace
      this.logoTex.anisotropy = 4
    }
    return this.logoTex
  }

  private numilogTex: THREE.Texture | null = null

  /** NUMILOG wordmark drawn on a canvas: white letter-spaced type with the tagline, colours from numilog.dz. */
  private numilogTexture() {
    if (!this.numilogTex) {
      const c = document.createElement('canvas')
      c.width = 1024
      c.height = 256
      const x = c.getContext('2d')!
      x.fillStyle = '#293D94'
      x.fillRect(0, 0, c.width, c.height)
      x.strokeStyle = '#FFFFFF'
      x.lineWidth = 12
      x.beginPath()
      x.arc(150, 110, 62, 0, Math.PI * 2)
      x.moveTo(88, 110)
      x.lineTo(212, 110)
      x.moveTo(150, 48)
      x.ellipse(150, 110, 30, 62, 0, -Math.PI / 2, Math.PI / 2, true)
      x.stroke()
      x.fillStyle = '#FFFFFF'
      x.font = '700 112px Geist, Arial, sans-serif'
      x.textBaseline = 'middle'
      ;(x as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '14px'
      x.fillText('NUMILOG', 250, 108)
      x.fillStyle = '#00A9D3'
      x.font = '600 34px Geist, Arial, sans-serif'
      ;(x as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '9px'
      x.fillText('LE PARTENAIRE DURABLE', 256, 196)
      this.numilogTex = new THREE.CanvasTexture(c)
      this.numilogTex.colorSpace = THREE.SRGBColorSpace
      this.numilogTex.anisotropy = 4
    }
    return this.numilogTex
  }

  private numilogTruck(truck: THREE.Group) {
    const navy = new THREE.MeshStandardMaterial({ color: '#293D94', roughness: 0.55 })
    const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.9, 12), new THREE.MeshStandardMaterial({ color: '#25336F', roughness: 0.7 }))
    trailer.position.set(0, 2.1, -6.5)
    trailer.castShadow = true
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.14, 12), new THREE.MeshStandardMaterial({ color: '#00A9D3' }))
    band.position.set(0, 0.85, -6.5)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.7, 2.4), navy)
    cabin.position.set(0, 1.95, -13.8)
    cabin.castShadow = true
    const visor = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.5, 0.2), new THREE.MeshStandardMaterial({ color: '#0E1013', metalness: 0.4 }))
    visor.position.set(0, 2.6, -15.0)
    truck.add(trailer, band, cabin, visor)
    for (const side of [1, -1]) {
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshStandardMaterial({ map: this.numilogTexture(), roughness: 0.6 }))
      mark.position.set(side * 1.27, 2.2, -6.5)
      mark.rotation.y = side * (Math.PI / 2)
      truck.add(mark)
    }
  }

  constructor(private container: HTMLElement) {
    const mobile = window.matchMedia('(max-width: 767px)').matches
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.25 : 1.75))
    this.renderer.shadowMap.enabled = !mobile
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    container.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color('#0E1013')
    this.scene.fog = new THREE.Fog('#0E1013', 90, 220)
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 600)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI * 0.47
    this.controls.minDistance = 6
    this.controls.maxDistance = 160
    this.controls.addEventListener('start', () => (this.camTarget = null))

    this.scene.add(new THREE.HemisphereLight('#DDE6F0', '#2A2620', 0.9))
    const sun = new THREE.DirectionalLight('#FFF4E2', 1.6)
    sun.position.set(-40, 70, -30)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -70
    sun.shadow.camera.right = 70
    sun.shadow.camera.top = 70
    sun.shadow.camera.bottom = -70
    sun.shadow.bias = -0.0004
    this.scene.add(sun)
    this.scene.add(sun.target)
    this.scene.add(this.content)

    const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.3, 1.5, 1.5))
    this.selection = new THREE.LineSegments(box, new THREE.LineBasicMaterial({ color: '#7BE09A', linewidth: 2 }))
    this.selection.visible = false
    this.hover = new THREE.LineSegments(box, new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.6 }))
    this.hover.visible = false
    this.scene.add(this.selection, this.hover)

    const el = this.renderer.domElement
    el.addEventListener('pointermove', this.handleMove)
    el.addEventListener('click', this.handleClick)
    new ResizeObserver(() => this.resize()).observe(container)
    this.resize()
    this.loop()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.renderer.domElement.removeEventListener('pointermove', this.handleMove)
    this.renderer.domElement.removeEventListener('click', this.handleClick)
    this.controls.dispose()
    this.clearContent()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private resize() {
    const w = this.container.clientWidth || 1
    const h = this.container.clientHeight || 1
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private clearContent() {
    this.content.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose?.()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat?.dispose?.()
    })
    this.content.clear()
    this.forklifts = []
    this.trucks = []
    this.silos = []
  }

  setSite(id: string) {
    const site = SITE_BY_ID[id]
    if (!site || this.site?.id === id) return
    this.site = site
    this.clearContent()
    this.geoms = siteBins(site)
    this.geomIndex = new Map(this.geoms.map((g, i) => [g.id, i]))
    this.size = siteSize(site)
    this.build(site)
    this.lastVersion = -1
    this.preset('overview', true)
  }

  private build(site: Site) {
    const { width, length } = this.size
    const W = width + 8
    const cx = width / 2 - 3
    const g = this.content
    // Floor and yard
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(W + 80, length + 80), new THREE.MeshStandardMaterial({ color: '#1A1C1F', roughness: 1 }))
    yard.rotation.x = -Math.PI / 2
    yard.position.set(cx, -0.02, length / 2 - 12)
    yard.receiveShadow = true
    g.add(yard)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, length), new THREE.MeshStandardMaterial({ color: '#3A3D42', roughness: 0.85, metalness: 0.05 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(cx, 0, length / 2)
    floor.receiveShadow = true
    g.add(floor)
    const grid = new THREE.GridHelper(Math.max(W, length), Math.round(Math.max(W, length) / 2.8), '#4A4E54', '#43474C')
    grid.position.set(cx, 0.005, length / 2)
    ;(grid.material as THREE.Material).transparent = true
    ;(grid.material as THREE.Material).opacity = 0.35
    g.add(grid)

    // Walls (low, translucent so the interior stays visible) and dock doors on the front wall
    const wallMat = new THREE.MeshStandardMaterial({ color: '#5A6068', transparent: true, opacity: 0.18, roughness: 0.9 })
    const wallH = 8
    const addWall = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat)
      m.position.set(x, wallH / 2, z)
      g.add(m)
    }
    addWall(W, 0.3, cx, length)
    addWall(0.3, length, cx - W / 2, length / 2)
    addWall(0.3, length, cx + W / 2, length / 2)
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, wallH, length)), new THREE.LineBasicMaterial({ color: '#6B7280', transparent: true, opacity: 0.5 }))
    frame.position.set(cx, wallH / 2, length / 2)
    g.add(frame)

    const doorMat = new THREE.MeshStandardMaterial({ color: '#2B2F35', roughness: 0.6 })
    const stripe = new THREE.MeshStandardMaterial({ color: '#E6B33C', roughness: 0.6 })
    const docks = site.docks
    for (let i = 0; i < docks * 2; i++) {
      const recv = i < docks
      const x = recv ? cx - W / 2 + 4 + i * 4.2 : cx + W / 2 - 4 - (i - docks) * 4.2
      const door = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 0.2), doorMat)
      door.position.set(x, 1.8, 0)
      g.add(door)
      const s = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.25), stripe)
      s.position.set(x, 3.7, 0)
      g.add(s)
    }
    // Zone markings
    const zone = (x: number, z: number, w: number, d: number, color: string) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false }))
      m.rotation.x = -Math.PI / 2
      m.position.set(x, 0.01, z)
      g.add(m)
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, d)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 }))
      edge.rotation.x = -Math.PI / 2
      edge.position.set(x, 0.015, z)
      g.add(edge)
    }
    const recvX = cx - W / 4
    const dispX = cx + W / 4
    zone(recvX, 6, W / 2 - 6, 9, '#4C8DFF')
    zone(dispX, 6, W / 2 - 6, 9, '#46B565')
    zone(cx, 12.5, 8, 3, '#C59CF5')
    g.add(floorLabel('RECEIVING', recvX - W / 4 + 6, 2.2, 1.1, '#9CC0FF'))
    g.add(floorLabel('DISPATCH', dispX - W / 4 + 6, 2.2, 1.1, '#9BE0B0'))
    g.add(floorLabel('PACKING', cx - 2.5, 12.5, 0.9, '#D9C2F8'))
    this.areas.receiving.set(recvX, 0, 6)
    this.areas.dispatch.set(dispX, 0, 6)
    this.areas.packing.set(cx, 0, 12.5)

    // Racks
    const uprightMat = new THREE.MeshStandardMaterial({ color: '#2F5FB3', roughness: 0.5, metalness: 0.4 })
    const beamMat = new THREE.MeshStandardMaterial({ color: '#E8792B', roughness: 0.5, metalness: 0.3 })
    const racks = site.ambientRacks + site.coldRacks
    const h = site.levels * LEVEL_H + 0.3
    const uprightGeo = new THREE.BoxGeometry(0.1, h, 0.1)
    const beamGeo = new THREE.BoxGeometry(0.08, 0.12, BAY_W)
    const uprights = new THREE.InstancedMesh(uprightGeo, uprightMat, racks * (site.bays + 1) * 2)
    const beams = new THREE.InstancedMesh(beamGeo, beamMat, racks * site.bays * site.levels * 2)
    uprights.castShadow = true
    beams.castShadow = true
    const mtx = new THREE.Matrix4()
    let ui = 0
    let bi = 0
    for (let r = 0; r < racks; r++) {
      const first = this.geoms.find((x) => x.rack === r)!
      const x0 = first.x - RACK_D / 2
      for (let b = 0; b <= site.bays; b++) {
        for (const dx of [0, RACK_D]) {
          mtx.makeTranslation(x0 + dx, h / 2, FRONT + b * BAY_W)
          uprights.setMatrixAt(ui++, mtx)
        }
      }
      for (let b = 0; b < site.bays; b++) {
        for (let l = 0; l < site.levels; l++) {
          for (const dx of [0, RACK_D]) {
            mtx.makeTranslation(x0 + dx, l * LEVEL_H + 0.08, FRONT + b * BAY_W + BAY_W / 2)
            beams.setMatrixAt(bi++, mtx)
          }
        }
      }
      const label = labelSprite(first.id.split('-')[1], { size: 0.8, bg: 'rgba(24,24,24,0.85)' })
      label.position.set(first.x, h + 0.7, FRONT - 0.6)
      g.add(label)
    }
    g.add(uprights, beams)

    // Cold room enclosure
    if (site.coldRacks) {
      const cold = this.geoms.filter((x) => x.zone === 'C')
      const minX = Math.min(...cold.map((c) => c.x)) - RACK_D / 2 - 2.2
      const maxX = Math.max(...cold.map((c) => c.x)) + RACK_D / 2 + 2.2
      const len = site.bays * BAY_W + 2
      const coldBox = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, h + 1, len), new THREE.MeshStandardMaterial({ color: '#7FB8E6', transparent: true, opacity: 0.08, depthWrite: false }))
      coldBox.position.set((minX + maxX) / 2, (h + 1) / 2, FRONT + len / 2 - 1)
      g.add(coldBox)
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(coldBox.geometry), new THREE.LineBasicMaterial({ color: '#7FB8E6', transparent: true, opacity: 0.6 }))
      edges.position.copy(coldBox.position)
      g.add(edges)
      const lab = labelSprite('COLD ROOM 0 to 4 °C', { size: 0.9, color: '#BFE0FA', bg: 'rgba(20,40,60,0.85)' })
      lab.position.set((minX + maxX) / 2, h + 1.8, FRONT + 1)
      g.add(lab)
    }

    // Pallets: wood bases and loads per bin, plus incoming ghosts and invisible pick volumes
    const n = this.geoms.length
    this.bases = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.14, 1.2), new THREE.MeshStandardMaterial({ color: '#9C7A4E', roughness: 0.9 }), n)
    this.loads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.98, 1.1, 1.18), new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 }), n)
    this.ghosts = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 1.2, 1.2), new THREE.MeshBasicMaterial({ color: '#4C8DFF', transparent: true, opacity: 0.22, depthWrite: false }), n)
    this.pickMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, LEVEL_H * 0.95, BAY_W * 0.95), new THREE.MeshBasicMaterial({ visible: false }), n)
    this.loads.castShadow = true
    this.loads.receiveShadow = true
    this.bases.castShadow = true
    for (let i = 0; i < n; i++) {
      const gm = this.geoms[i]
      mtx.makeTranslation(gm.x, gm.y + LEVEL_H * 0.45, gm.z)
      this.pickMesh.setMatrixAt(i, mtx)
      this.loads.setColorAt(i, new THREE.Color('#888'))
    }
    g.add(this.bases, this.loads, this.ghosts, this.pickMesh)
    this.staged = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 1.25, 1.2), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 80)
    this.staged.castShadow = true
    this.staged.count = 0
    g.add(this.staged)

    // Forklifts
    for (let i = 0; i < site.forklifts; i++) {
      const group = new THREE.Group()
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.8), new THREE.MeshStandardMaterial({ color: '#F2B705', roughness: 0.5 }))
      body.position.y = 0.7
      body.castShadow = true
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.9), new THREE.MeshStandardMaterial({ color: '#1F2328', roughness: 0.4, transparent: true, opacity: 0.85 }))
      cab.position.set(0, 1.75, 0.2)
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.12), new THREE.MeshStandardMaterial({ color: '#2B2F35', metalness: 0.5 }))
      mast.position.set(0, 1.3, -1.0)
      const forks = new THREE.Group()
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 1.1), new THREE.MeshStandardMaterial({ color: '#9AA0A6', metalness: 0.7 }))
      const f1 = fork.clone()
      f1.position.set(-0.3, 0, -1.6)
      const f2 = fork.clone()
      f2.position.set(0.3, 0, -1.6)
      const load = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.1, 1.18), new THREE.MeshStandardMaterial({ color: '#E8E4D8', roughness: 0.55 }))
      load.position.set(0, 0.62, -1.65)
      forks.add(f1, f2, load)
      forks.position.y = 0.15
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshBasicMaterial({ color: '#FF9A3C' }))
      beacon.position.set(0, 2.4, 0.4)
      const tag = labelSprite(`FL-${i + 1}`, { size: 0.55, bg: 'rgba(24,24,24,0.85)' })
      tag.position.set(0, 3.0, 0)
      group.add(body, cab, mast, forks, beacon, tag)
      group.position.set(cx - 6 + i * 2.6, 0, 14.5)
      g.add(group)
      this.forklifts.push({ group, load, forks })
    }

    // Trucks waiting at the dispatch doors: NUMILOG livery where NUMILOG runs the site, Cevital's at the complex
    const numilog = site.operator === 'NUMILOG'
    for (let i = 0; i < site.docks; i++) {
      const truck = new THREE.Group()
      if (numilog) {
        this.numilogTruck(truck)
        truck.position.set(cx + W / 2 - 4 - i * 4.2, 0, -0.3)
        truck.visible = false
        g.add(truck)
        this.trucks.push(truck)
        continue
      }
      const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.9, 12), new THREE.MeshStandardMaterial({ color: '#E9ECEF', roughness: 0.6 }))
      trailer.position.set(0, 2.1, -6.5)
      trailer.castShadow = true
      // Cevital livery: yellow and blue stripes with the logo on both sides of the trailer
      const yellow = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.12, 12), new THREE.MeshStandardMaterial({ color: '#FFD200' }))
      yellow.position.set(0, 1.0, -6.5)
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.32, 12), new THREE.MeshStandardMaterial({ color: '#1D4F9C' }))
      stripe.position.set(0, 0.78, -6.5)
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: '#1D4F9C', roughness: 0.5 }))
      cabin.position.set(0, 1.9, -13.8)
      cabin.castShadow = true
      truck.add(trailer, yellow, stripe, cabin)
      for (const side of [1, -1]) {
        const logo = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ map: this.logoTexture(), transparent: true, roughness: 0.6 }))
        logo.position.set(side * 1.27, 2.4, -6.5)
        logo.rotation.y = side * (Math.PI / 2)
        truck.add(logo)
      }
      truck.position.set(cx + W / 2 - 4 - i * 4.2, 0, -0.3)
      truck.visible = false
      g.add(truck)
      this.trucks.push(truck)
    }

    // Raw material silos at the Béjaïa complex
    if (site.kind === 'production') {
      ;(['RAW-SUG', 'RAW-OIL'] as const).forEach((key, i) => {
        const x = cx - W / 2 - 9
        const z = 10 + i * 12
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 18, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#B8BEC6', transparent: true, opacity: 0.25, side: THREE.DoubleSide }))
        shell.position.set(x, 9, z)
        const fill = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 1, 32), new THREE.MeshStandardMaterial({ color: key === 'RAW-SUG' ? '#E8E4D8' : '#D99A2B', roughness: 0.7 }))
        fill.position.set(x, 0.5, z)
        fill.castShadow = true
        this.silos.push(fill)
        const lab = labelSprite(key === 'RAW-SUG' ? 'Raw sugar silo' : 'Crude oil tank', { size: 0.8, bg: 'rgba(24,24,24,0.85)' })
        lab.position.set(x, 19.5, z)
        g.add(shell, fill, lab)
      })
    }
  }

  private colorFor(bin: Bin, clock: number) {
    if (this.colorMode === 'status') return STATUS_COLOR[bin.state === 'free' ? 'stored' : bin.state]
    if (this.colorMode === 'age') {
      const days = Math.max(0, (clock - bin.receivedAt) / 86400)
      return new THREE.Color().setHSL(0.33 - Math.min(1, days / 2) * 0.33, 0.55, 0.55)
    }
    const c = new THREE.Color(PRODUCT_BY_SKU[bin.sku!]?.color ?? '#888')
    if (bin.state === 'reserved') c.lerp(new THREE.Color('#E6B33C'), 0.45)
    return c
  }

  /** Update pallets from the model when it changed. */
  private syncBins() {
    const m = getModel()
    if (!m || !this.site) return
    const version = this.versionSource()
    if (version === this.lastVersion) return
    this.lastVersion = version
    const mtx = new THREE.Matrix4()
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
    for (const bin of m.bins) {
      if (bin.site !== this.site.id) continue
      const i = this.geomIndex.get(bin.id)
      if (i === undefined) continue
      const g = this.geoms[i]
      const occupied = bin.state === 'stored' || bin.state === 'reserved'
      if (occupied) {
        mtx.makeTranslation(g.x, g.y + 0.07, g.z)
        this.bases.setMatrixAt(i, mtx)
        mtx.makeTranslation(g.x, g.y + 0.69, g.z)
        this.loads.setMatrixAt(i, mtx)
        this.loads.setColorAt(i, this.colorFor(bin, m.clock))
      } else {
        this.bases.setMatrixAt(i, hidden)
        this.loads.setMatrixAt(i, hidden)
      }
      if (bin.state === 'incoming') {
        mtx.makeTranslation(g.x, g.y + 0.7, g.z)
        this.ghosts.setMatrixAt(i, mtx)
      } else this.ghosts.setMatrixAt(i, hidden)
    }
    this.bases.instanceMatrix.needsUpdate = true
    this.loads.instanceMatrix.needsUpdate = true
    if (this.loads.instanceColor) this.loads.instanceColor.needsUpdate = true
    this.ghosts.instanceMatrix.needsUpdate = true

    // Staging areas: receiving on the left, dispatch on the right
    let k = 0
    const color = new THREE.Color()
    for (const area of ['receiving', 'dispatch'] as const) {
      const stagedHere = m.staged.filter((s) => s.site === this.site!.id && s.area === area)
      let slot = 0
      for (const s of stagedHere) {
        for (let p = 0; p < s.pallets && k < 80; p++, slot++, k++) {
          const base = this.areas[area]
          const col = slot % 8
          const row = Math.floor(slot / 8)
          mtx.makeTranslation(base.x - 8 + col * 2.2, 0.62, base.z - 3 + row * 1.9)
          this.staged.setMatrixAt(k, mtx)
          color.set(PRODUCT_BY_SKU[s.sku]?.color ?? '#999')
          this.staged.setColorAt(k, color)
        }
      }
    }
    this.staged.count = k
    this.staged.instanceMatrix.needsUpdate = true
    if (this.staged.instanceColor) this.staged.instanceColor.needsUpdate = true

    // Trucks loading at dispatch doors
    const loading = m.shipments.filter((s) => s.origin === this.site!.id && s.status === 'loading')
    this.trucks.forEach((t, i) => (t.visible = i < loading.length))

    // Silo levels
    if (this.silos.length) {
      ;(['RAW-SUG', 'RAW-OIL'] as const).forEach((key, i) => {
        const level = Math.max(0.02, m.raw[key] / RAW_MATERIALS[key].capacity)
        const fill = this.silos[i]
        fill.scale.y = level * 17.6
        fill.position.y = (level * 17.6) / 2
      })
    }
  }

  /** Forklift motion follows the progress of active warehouse tasks. */
  private animateForklifts() {
    const m = getModel()
    if (!m || !this.site) return
    const tasks = m.tasks.filter((t) => t.site === this.site!.id && t.status === 'active')
    this.forklifts.forEach((f, i) => {
      const task = tasks.find((t) => t.resource === i)
      if (!task) {
        // Park
        const park = new THREE.Vector3(this.areas.packing.x - 6 + i * 2.6, 0, 15)
        f.group.position.lerp(park, 0.05)
        f.load.visible = false
        f.forks.position.y += (0.15 - f.forks.position.y) * 0.1
        return
      }
      const gi = this.geomIndex.get(task.binId)
      if (gi === undefined) return
      const bin = this.geoms[gi]
      const left = bin.rack % 2 === 0
      const aisleX = left ? bin.x - RACK_D / 2 - AISLE / 2 : bin.x + RACK_D / 2 + AISLE / 2
      const stageP = task.kind === 'putaway' ? this.areas.receiving : this.areas.dispatch
      const path = [new THREE.Vector3(stageP.x, 0, stageP.z + 1), new THREE.Vector3(stageP.x, 0, FRONT - 1.5), new THREE.Vector3(aisleX, 0, FRONT - 1.5), new THREE.Vector3(aisleX, 0, bin.z)]
      if (task.kind === 'pick') path.reverse()
      // 0..0.8 travel, 0.8..1 lift into or out of the bin
      const p = Math.min(1, task.progress)
      const travel = task.kind === 'pick' ? Math.max(0, (p - 0.2) / 0.8) : Math.min(1, p / 0.8)
      const pos = along(path, travel)
      const next = along(path, Math.min(1, travel + 0.02))
      f.group.position.copy(pos)
      if (next.distanceToSquared(pos) > 1e-6) f.group.lookAt(new THREE.Vector3(2 * pos.x - next.x, 0, 2 * pos.z - next.z))
      const atBin = task.kind === 'pick' ? p < 0.2 : p > 0.8
      const liftY = atBin ? bin.y + 0.1 : 0.15
      f.forks.position.y += (liftY - f.forks.position.y) * 0.15
      ;(f.load.material as THREE.MeshStandardMaterial).color.set(PRODUCT_BY_SKU[task.sku]?.color ?? '#ccc')
      f.load.visible = task.kind === 'putaway' ? p < 0.95 : p > 0.15
    })
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    this.syncBins()
    this.animateForklifts()
    if (this.camTarget) {
      this.camera.position.lerp(this.camTarget.pos, 0.06)
      this.controls.target.lerp(this.camTarget.look, 0.06)
      if (this.camera.position.distanceTo(this.camTarget.pos) < 0.2) this.camTarget = null
    }
    const sel = this.selectedBin ? this.geomIndex.get(this.selectedBin) : undefined
    this.selection.visible = sel !== undefined
    if (sel !== undefined) {
      const g = this.geoms[sel]
      this.selection.position.set(g.x, g.y + 0.7, g.z)
    }
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  /** Force pallets to be re-coloured on the next frame. */
  refresh() {
    this.lastVersion = -1
  }

  preset(name: 'overview' | 'docks' | 'cold' | 'aisle', instant = false) {
    const { width, length } = this.size
    const cx = width / 2 - 3
    let pos = new THREE.Vector3(cx - width * 0.55, Math.max(width, length) * 0.75, -length * 0.35)
    let look = new THREE.Vector3(cx, 0, length * 0.5)
    if (name === 'docks') {
      pos = new THREE.Vector3(cx, 14, -18)
      look = new THREE.Vector3(cx, 0, 8)
    } else if (name === 'cold') {
      const cold = this.geoms.filter((g) => g.zone === 'C')
      if (cold.length) {
        const x = cold.reduce((s, g) => s + g.x, 0) / cold.length
        pos = new THREE.Vector3(x + 14, 16, FRONT - 8)
        look = new THREE.Vector3(x, 2, FRONT + 10)
      }
    } else if (name === 'aisle') {
      pos = new THREE.Vector3(AISLE / 2 + RACK_D * 2, 4.5, FRONT - 6)
      look = new THREE.Vector3(AISLE / 2 + RACK_D * 2, 3, length)
    }
    if (instant) {
      this.camera.position.copy(pos)
      this.controls.target.copy(look)
      this.camTarget = null
    } else this.camTarget = { pos, look }
  }

  focusBin(id: string) {
    const i = this.geomIndex.get(id)
    if (i === undefined) return
    const g = this.geoms[i]
    const left = g.rack % 2 === 0
    this.camTarget = { pos: new THREE.Vector3(g.x + (left ? -7 : 7), g.y + 4, g.z - 6), look: new THREE.Vector3(g.x, g.y + 0.8, g.z) }
  }

  private pickAt(e: PointerEvent | MouseEvent): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hit = this.raycaster.intersectObject(this.pickMesh, false)[0]
    if (hit?.instanceId === undefined) return null
    return this.geoms[hit.instanceId]?.id ?? null
  }

  private moveQueued = false
  private handleMove = (e: PointerEvent) => {
    if (this.moveQueued) return
    this.moveQueued = true
    requestAnimationFrame(() => {
      this.moveQueued = false
      const id = this.pickAt(e)
      const i = id ? this.geomIndex.get(id) : undefined
      this.hover.visible = i !== undefined
      if (i !== undefined) {
        const g = this.geoms[i]
        this.hover.position.set(g.x, g.y + 0.7, g.z)
      }
      this.renderer.domElement.style.cursor = id ? 'pointer' : 'grab'
      const rect = this.renderer.domElement.getBoundingClientRect()
      this.onHover(id, e.clientX - rect.left, e.clientY - rect.top)
    })
  }

  private handleClick = (e: MouseEvent) => {
    this.onSelect(this.pickAt(e))
  }
}

function along(path: THREE.Vector3[], t: number) {
  const lengths: number[] = []
  let total = 0
  for (let i = 1; i < path.length; i++) {
    const d = path[i].distanceTo(path[i - 1])
    lengths.push(d)
    total += d
  }
  let target = t * total
  for (let i = 0; i < lengths.length; i++) {
    if (target <= lengths[i]) return path[i].clone().lerp(path[i + 1], lengths[i] ? target / lengths[i] : 0)
    target -= lengths[i]
  }
  return path[path.length - 1].clone()
}
