import { Key, PaperPlaneTilt, Robot, Sparkle, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { useLang } from '../i18n'
import { SITES } from '../ops/catalog'
import { getModel, useModel } from '../ops/model'
import { erpKpis, siteKpis, tmsKpis } from '../ops/selectors'
import { formatClock } from '../sim/engine'
import { useApp } from '../store'
import { Button, IconButton } from '../components/ui'

interface Message {
  role: 'assistant' | 'user'
  text: string
}

const KEY_STORAGE = 'cevital-gemini-key'
const ELEVEN_STORAGE = 'cevital-elevenlabs-key'
const MODEL = 'gemini-3.5-flash'
const DEFAULT_VOICE_ID = 'pNInz6obpgDQGcFmaJgB'

const QUICK_PROMPTS = [
  { id: 'orders', label: 'Active orders' },
  { id: 'fleet', label: 'Fleet status' },
  { id: 'wms', label: 'Warehouse capacity' },
  { id: 'maritime', label: 'Maritime vessels' },
] as const

function buildSystemPrompt(lang: string): string {
  const m = getModel()
  const erp = erpKpis(m)
  const tms = tmsKpis(m)
  const sites = SITES.map((s) => {
    const k = siteKpis(m, s.id)
    return `${s.name} (${s.code}): ${Math.round(k.utilization * 100)}% full (${k.occupied}/${k.capacity} pallets, ${k.activeTasks} active tasks)`
  }).join('; ')
  const atSea = m.voyages.filter((v) => v.status === 'at-sea').length
  const discharging = m.voyages.filter((v) => v.status === 'discharging').length
  const activeDecls = m.declarations.filter((d) => !['released', 'transferred', 'closed', 'rejected', 'draft'].includes(d.status)).length

  const langRule =
    lang === 'ar'
      ? 'CRITICAL: Respond in clear, natural Modern Standard Arabic (العربية الفصحى الواضحة بدون تشكيل). Write numbers in clear Arabic words, avoid Latin acronyms like ERP/WMS/TMS inside Arabic sentences (use نظام التخطيط، المستودعات، النقل), and use plain text only (no Markdown like ** or *).'
      : lang === 'fr'
        ? 'CRITICAL: Respond in clear, friendly French using plain text only (no Markdown like ** or *), suitable for natural voice reading.'
        : 'CRITICAL: Respond in clear, friendly English using plain text only (no Markdown like ** or *), suitable for natural voice reading.'

  return [
    'You are the 3D AI Assistant inside the Cevital Distribution Simulator (an educational digital twin for Cevital, NUMILOG, and UNO logistics in Algeria).',
    langRule,
    'Keep answers concise (2 to 4 short sentences), helpful, and grounded in the live simulation metrics below.',
    `Live simulation clock: ${formatClock(m.clock)}`,
    `ERP: ${erp.active} active orders, ${erp.completed} delivered, ${erp.total} total, ${erp.inventoryPallets} pallets in stock.`,
    `TMS: ${tms.inTransit} trucks moving, ${tms.available} available, ${tms.pending} shipments pending (sample fleet ${tms.fleet}).`,
    `WMS sites: ${sites}`,
    `Maritime: ${atSea} vessels at sea, ${discharging} discharging at Béjaïa port.`,
    `Customs (ALCES): ${activeDecls} declarations in progress.`,
  ].join('\n')
}

export function AiWorkspace() {
  useModel()
  const lang = useLang((s) => s.lang)
  const set = useApp((s) => s.set)
  const host = useRef<HTMLDivElement>(null)
  const chatEnd = useRef<HTMLDivElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speakingRef = useRef(false)
  const reactionUntil = useRef<number>(performance.now() + 2200)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [voiceOn, setVoiceOn] = useState(true)
  const [showKey, setShowKey] = useState(false)
  const [customKey, setCustomKey] = useState(() => {
    try {
      return localStorage.getItem(KEY_STORAGE) ?? ''
    } catch {
      return ''
    }
  })
  const [elevenKey, setElevenKey] = useState(() => {
    try {
      return localStorage.getItem(ELEVEN_STORAGE) ?? ''
    } catch {
      return ''
    }
  })
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', text: 'Hello! How can I help you today?' },
  ])

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  useEffect(() => {
    return () => {
      audioRef.current?.pause()
      speakingRef.current = false
    }
  }, [])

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
        const greetPitch = reactRemaining > 0 ? Math.sin(reactRemaining * Math.PI * 3) * 0.14 * reactRemaining : 0
        const greetRoll = reactRemaining > 0 ? Math.sin(reactRemaining * Math.PI * 2) * 0.08 * reactRemaining : 0
        const greetBounce = reactRemaining > 0 ? Math.abs(Math.sin(reactRemaining * Math.PI * 2)) * 0.07 * reactRemaining : 0
        const talkBounce = speakingRef.current ? Math.abs(Math.sin(elapsed * 9)) * 0.025 : 0
        const talkPitch = speakingRef.current ? Math.sin(elapsed * 7) * 0.04 : 0

        modelGroup.position.y = Math.sin(elapsed * 1.8) * 0.04 + greetBounce + talkBounce
        modelGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.18
        modelGroup.rotation.x = Math.sin(elapsed * 1.2) * 0.03 + greetPitch + talkPitch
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

  const saveKey = (val: string) => {
    setCustomKey(val)
    try {
      if (val.trim()) localStorage.setItem(KEY_STORAGE, val.trim())
      else localStorage.removeItem(KEY_STORAGE)
    } catch {
      // ignore
    }
  }

  const saveElevenKey = (val: string) => {
    setElevenKey(val)
    try {
      if (val.trim()) localStorage.setItem(ELEVEN_STORAGE, val.trim())
      else localStorage.removeItem(ELEVEN_STORAGE)
    } catch {
      // ignore
    }
  }

  const speak = async (text: string) => {
    if (!voiceOn || !text.trim()) return
    audioRef.current?.pause()
    speakingRef.current = false

    const eKey = elevenKey.trim() || (import.meta.env.VITE_ELEVENLABS_API_KEY as string | undefined)?.trim() || ''
    const voiceId = (import.meta.env.VITE_ELEVENLABS_VOICE_ID as string | undefined)?.trim() || DEFAULT_VOICE_ID

    try {
      const res = eKey
        ? await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
            method: 'POST',
            headers: { 'xi-api-key': eKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
            body: JSON.stringify({
              text: text.trim(),
              model_id: 'eleven_multilingual_v2',
              voice_settings: { stability: 0.65, similarity_boost: 0.85 },
            }),
          })
        : await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text.trim(), voiceId }),
          })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        const detail = err?.detail?.message || err?.error || `TTS HTTP ${res.status}`
        useApp.getState().toast(`Voice error: ${detail}`, 'warning')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioRef.current = audio
      speakingRef.current = true
      audio.onended = () => {
        speakingRef.current = false
        URL.revokeObjectURL(url)
      }
      audio.onerror = () => {
        speakingRef.current = false
        URL.revokeObjectURL(url)
      }
      await audio.play().catch(() => {
        speakingRef.current = false
      })
    } catch {
      speakingRef.current = false
    }
  }

  const send = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    const nextHistory: Message[] = [...messages, { role: 'user', text: trimmed }]
    setMessages(nextHistory)
    setInput('')
    setBusy(true)
    reactionUntil.current = performance.now() + 1800

    const payload = {
      systemInstruction: { parts: [{ text: buildSystemPrompt(lang) }] },
      contents: nextHistory.slice(1).map((msg) => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.text }],
      })),
      generationConfig: { temperature: 0.7, maxOutputTokens: 1500, thinkingConfig: { thinkingBudget: 0 } },
    }

    try {
      const apiKey = customKey.trim() || (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() || ''
      const url = apiKey
        ? `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`
        : '/api/chat'

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data?.error?.message || data?.error || `HTTP ${res.status}`)
      }
      const reply =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text || '')
          .join('')
          .trim() || 'No response received.'
      reactionUntil.current = performance.now() + 1800
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }])
      void speak(reply)
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Gemini connection error: ${(err as Error).message}` },
      ])
    } finally {
      setBusy(false)
    }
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
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-semibold text-fg">AI Assistant</h1>
            <p className="text-xs text-faint">Gemini 3.5 Flash · Cevital live helper</p>
          </div>
          <IconButton
            label={voiceOn ? 'Mute voice' : 'Enable voice'}
            active={voiceOn}
            onClick={() => {
              if (voiceOn) {
                audioRef.current?.pause()
                speakingRef.current = false
              }
              setVoiceOn((v) => !v)
            }}
          >
            {voiceOn ? <SpeakerHigh size={16} /> : <SpeakerSlash size={16} />}
          </IconButton>
          <IconButton label="API Key" active={showKey} onClick={() => setShowKey((v) => !v)}>
            <Key size={16} />
          </IconButton>
        </div>

        {showKey && (
          <div className="space-y-2 border-b border-white/5 bg-white/[0.02] px-4 py-2.5">
            <div>
              <label className="mb-1 block text-xs text-muted">Gemini API Key (optional override)</label>
              <input
                type="password"
                value={customKey}
                onChange={(e) => saveKey(e.target.value)}
                placeholder="Paste Gemini API key…"
                className="h-8 w-full rounded-lg border border-white/10 bg-surface-2 px-2.5 text-xs text-fg placeholder:text-faint"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">ElevenLabs API Key (optional override)</label>
              <input
                type="password"
                value={elevenKey}
                onChange={(e) => saveElevenKey(e.target.value)}
                placeholder="Paste ElevenLabs API key…"
                className="h-8 w-full rounded-lg border border-white/10 bg-surface-2 px-2.5 text-xs text-fg placeholder:text-faint"
              />
            </div>
          </div>
        )}

        <div className="scroll-thin flex-1 space-y-2.5 overflow-y-auto p-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={
                msg.role === 'assistant'
                  ? 'whitespace-pre-wrap rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2 text-sm text-fg'
                  : 'ms-auto max-w-[85%] whitespace-pre-wrap rounded-xl bg-accent/20 px-3 py-2 text-sm text-fg'
              }
            >
              {msg.text}
            </div>
          ))}
          {busy && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2 text-xs text-muted">
              Thinking…
            </div>
          )}
          <div ref={chatEnd} />
        </div>

        <div className="space-y-2 border-t border-white/5 p-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.id}
                type="button"
                disabled={busy}
                onClick={(e) => send(e.currentTarget.textContent || q.label)}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-muted transition hover:border-accent/40 hover:text-fg disabled:opacity-50"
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
              disabled={busy}
              placeholder="Ask about orders, trucks, warehouses…"
              className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-2 px-3 text-sm text-fg placeholder:text-faint disabled:opacity-50"
            />
            <Button type="submit" size="sm" variant="primary" aria-label="Send" disabled={busy}>
              <PaperPlaneTilt size={16} />
            </Button>
          </form>
        </div>
      </aside>
    </div>
  )
}
