import { PaperPlaneTilt, Robot, Sparkle } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SITES } from '../ops/catalog'
import { useModel } from '../ops/model'
import { erpKpis, siteKpis, tmsKpis } from '../ops/selectors'
import { useApp } from '../store'
import { Button } from '../components/ui'

interface Message {
  role: 'assistant' | 'user'
  text: string
}

const QUICK_PROMPTS = [
  { id: 'orders', label: 'Active orders' },
  { id: 'fleet', label: 'Fleet status' },
  { id: 'wms', label: 'Warehouse capacity' },
  { id: 'maritime', label: 'Maritime vessels' },
] as const

export function AiWorkspace() {
  const m = useModel()
  const set = useApp((s) => s.set)
  const host = useRef<HTMLDivElement>(null)
  const reactionUntil = useRef<number>(performance.now() + 2200)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', text: 'Hello! How can I help you today?' },
  ])

  useEffect(() => {
    const container = host.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      const mobile = window.matchMedia('(max-width: 767px)').matches
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75))
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.15
    } catch {
      setError('WebGL is unavailable on this device.')
      setLoading(false)
      return
    }

    container.appendChild(renderer.domElement)
    const scene = new THREE.Scene()

    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
    camera.position.set(0, 1.3, 3.6)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.enablePan = false
    controls.minDistance = 1.4
    controls.maxDistance = 8

    // Studio lighting for the 3D assistant model
    scene.add(new THREE.HemisphereLight('#ffffff', '#1c2433', 1.4))
    const key = new THREE.DirectionalLight('#fff8ec', 2.2)
    key.position.set(3, 5, 4)
    scene.add(key)
    const rim = new THREE.DirectionalLight('#46b565', 1.1)
    rim.position.set(-3, 2, -3)
    scene.add(rim)
    const fill = new THREE.DirectionalLight('#8fb3ff', 0.8)
    fill.position.set(-2, 1, 3)
    scene.add(fill)

    const resize = () => {
      const w = container.clientWidth || 1
      const h = container.clientHeight || 1
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    let modelGroup: THREE.Object3D | null = null
    let mixer: THREE.AnimationMixer | null = null
    let disposed = false

    const loader = new GLTFLoader()
    loader.load(
      `${import.meta.env.BASE_URL}models/sid_colored.glb`,
      (gltf) => {
        if (disposed) return
        const root = gltf.scene
        const box = new THREE.Box3().setFromObject(root)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const maxDim = Math.max(size.x, size.y, size.z) || 1
        const scale = 2.1 / maxDim
        root.scale.setScalar(scale)
        root.position.set(-center.x * scale, -center.y * scale, -center.z * scale)

        const pivot = new THREE.Group()
        pivot.add(root)
        scene.add(pivot)
        modelGroup = pivot

        if (gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(root)
          mixer.clipAction(gltf.animations[0]).play()
        }

        controls.target.set(0, 0, 0)
        controls.update()
        reactionUntil.current = performance.now() + 2200
        setLoading(false)
      },
      undefined,
      () => {
        if (disposed) return
        setError('Could not load the 3D assistant model.')
        setLoading(false)
      },
    )

    const clock = new THREE.Clock()
    let raf = 0
    const animate = () => {
      raf = requestAnimationFrame(animate)
      const dt = clock.getDelta()
      const elapsed = clock.elapsedTime
      if (mixer) mixer.update(dt)
      if (modelGroup) {
        const now = performance.now()
        const reactRemaining = Math.max(0, (reactionUntil.current - now) / 2200)
        // Friendly welcoming nod/tilt on load and whenever a message is sent
        const greetPitch = reactRemaining > 0 ? Math.sin(reactRemaining * Math.PI * 3) * 0.14 * reactRemaining : 0
        const greetRoll = reactRemaining > 0 ? Math.sin(reactRemaining * Math.PI * 2) * 0.08 * reactRemaining : 0
        const greetBounce = reactRemaining > 0 ? Math.abs(Math.sin(reactRemaining * Math.PI * 2)) * 0.07 * reactRemaining : 0

        modelGroup.position.y = Math.sin(elapsed * 1.8) * 0.04 + greetBounce
        modelGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.18
        modelGroup.rotation.x = Math.sin(elapsed * 1.2) * 0.03 + greetPitch
        modelGroup.rotation.z = greetRoll
        const breath = 1 + Math.sin(elapsed * 2.2) * 0.012
        modelGroup.scale.set(breath, 1 + (1 - breath) * 0.5, breath)
      }
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  const answerFor = (query: string): string => {
    const q = query.toLowerCase()
    const erp = erpKpis(m)
    const tms = tmsKpis(m)
    const sites = SITES.map((s) => siteKpis(m, s.id))
    const util = Math.round((sites.reduce((a, s) => a + s.stored + s.reserved + s.incoming, 0) / sites.reduce((a, s) => a + s.capacity, 0)) * 100)
    const atSea = m.voyages.filter((v) => v.status === 'at-sea').length

    if (q.includes('order') || q.includes('طلب') || q.includes('command')) {
      return `ERP currently tracks ${erp.active} active orders and ${erp.completed} delivered orders out of ${erp.total} total.`
    }
    if (q.includes('fleet') || q.includes('truck') || q.includes('شاحن') || q.includes('نقل') || q.includes('camion')) {
      return `TMS has ${tms.inTransit} trucks currently moving on Algerian roads, ${tms.available} available, and ${tms.pending} shipments pending.`
    }
    if (q.includes('warehouse') || q.includes('wms') || q.includes('مستودع') || q.includes('entrep')) {
      return `Across ${SITES.length} Cevital & NUMILOG warehouses, overall storage utilisation is ${util}% with ${erp.inventoryPallets} pallets in stock.`
    }
    if (q.includes('maritime') || q.includes('vessel') || q.includes('ship') || q.includes('سفن') || q.includes('ميناء') || q.includes('navire')) {
      return `There are currently ${atSea} vessels at sea heading to or operating near Béjaïa port.`
    }
    return `Live summary: ${erp.active} active orders, ${tms.inTransit} trucks in transit, ${util}% warehouse utilisation, and ${atSea} vessels at sea.`
  }

  const send = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    reactionUntil.current = performance.now() + 1800
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }, { role: 'assistant', text: answerFor(trimmed) }])
    setInput('')
  }

  return (
    <div className="pointer-events-auto scroll-thin grid h-full min-h-0 gap-3 overflow-y-auto rounded-2xl border border-white/5 bg-surface-1 p-3 lg:grid-cols-[minmax(0,1fr)_26rem] lg:overflow-hidden lg:p-4">
      <div className="relative flex min-h-[22rem] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/5 bg-[radial-gradient(circle_at_50%_40%,rgba(70,181,101,0.14),rgba(10,12,16,0.95)_70%)] lg:min-h-0">
        <div ref={host} className="absolute inset-0" aria-label="3D AI Assistant" role="img" />

        {/* Speech bubble */}
        <div className="glass pointer-events-none relative z-10 mt-auto mb-4 mx-4 max-w-md rounded-2xl border border-accent/30 px-4 py-3 text-center shadow-xl">
          <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
            <Sparkle size={14} weight="fill" /> AI Assistant
          </div>
          <p className="text-base font-semibold text-fg md:text-lg">Hello! How can I help you today?</p>
        </div>

        {loading && !error && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-black/50">
            <div className="glass rounded-xl px-4 py-2 text-sm text-muted">Loading 3D assistant…</div>
          </div>
        )}
        {error && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center p-6 text-center text-sm text-muted">
            {error}
          </div>
        )}
      </div>

      <aside className="glass flex min-h-[20rem] flex-col overflow-hidden rounded-2xl lg:min-h-0" aria-label="Assistant chat">
        <div className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Robot size={18} />
          </span>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-fg">AI Assistant</h1>
            <p className="text-xs text-faint">Cevital Logistics live helper</p>
          </div>
        </div>

        <div className="scroll-thin flex-1 space-y-2.5 overflow-y-auto p-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={
                msg.role === 'assistant'
                  ? 'rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2 text-sm text-fg'
                  : 'ms-auto max-w-[85%] rounded-xl bg-accent/20 px-3 py-2 text-sm text-fg'
              }
            >
              {msg.text}
            </div>
          ))}
        </div>

        <div className="space-y-2 border-t border-white/5 p-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => send(q.label)}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-muted transition hover:border-accent/40 hover:text-fg"
              >
                {q.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => set({ workspace: 'erp' })}>ERP</Button>
            <Button size="sm" variant="ghost" onClick={() => set({ workspace: 'wms' })}>WMS</Button>
            <Button size="sm" variant="ghost" onClick={() => set({ workspace: 'tms' })}>TMS</Button>
            <Button size="sm" variant="ghost" onClick={() => set({ workspace: 'maritime' })}>Maritime</Button>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              send(input)
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about orders, trucks, warehouses…"
              className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-2 px-3 text-sm text-fg placeholder:text-faint"
            />
            <Button type="submit" size="sm" variant="primary" aria-label="Send">
              <PaperPlaneTilt size={16} />
            </Button>
          </form>
        </div>
      </aside>
    </div>
  )
}
