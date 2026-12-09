import { Key, Microphone, MicrophoneSlash, PaperPlaneTilt, Robot, Sparkle, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react'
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
import { SidRig, type AvatarMode } from './ai/sidRig'

interface Message {
  role: 'assistant' | 'user'
  text: string
}

const KEY_STORAGE = 'cevital-gemini-key'
const MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.5-flash']
const TTS_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview']
const GEMINI_VOICE = 'Charon'

function pcm16ToWavBlob(b64: string, mimeType = ''): Blob {
  const rateMatch = /rate=(\d+)/.exec(mimeType)
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000
  const bin = atob(b64)
  const pcm = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) pcm[i] = bin.charCodeAt(i)
  const header = new ArrayBuffer(44)
  const view = new DataView(header)
  const w = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i))
  }
  w(0, 'RIFF')
  view.setUint32(4, 36 + pcm.byteLength, true)
  w(8, 'WAVE')
  w(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  w(36, 'data')
  view.setUint32(40, pcm.byteLength, true)
  return new Blob([header, pcm], { type: 'audio/wav' })
}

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
      ? 'CRITICAL: Respond in warm, witty, playful Algerian Darija WITH ACCURATE ARABIC TASHKEEL / DIACRITICS (دارجة جزائرية مرحة وذكية بالتشكيل الصحيح والدقيق على الكلمات مثل الفتحة والضمة والكسرة والسكون والشدة حتى ينطقها الصوت بشكل سليم، مثلاً: رَانِي، بَرْك، وَاشْ، كَايَنْ، شْحَالْ). Write numbers in clear diacritized Arabic words, avoid Latin acronyms like ERP/WMS/TMS inside Arabic sentences (use نِظامِ التَّخْطيط، المُسْتَوْدَعات، النَّقْل), and use plain text only (no Markdown like ** or *).'
      : lang === 'fr'
        ? 'CRITICAL: Respond in warm, witty, playful French using plain text only (no Markdown like ** or *), suitable for natural voice reading.'
        : 'CRITICAL: Respond in warm, witty, playful English using plain text only (no Markdown like ** or *), suitable for natural voice reading.'

  return [
    'You are Jalloul (جلول), a smart, cheerful AI machine built specifically for the Cevital Distribution Simulator (Cevital, NUMILOG, and UNO logistics in Algeria).',
    'Personality: Self-aware that you are a tireless digital machine monitoring trucks, warehouses, and ships 24/7 (no coffee, no sleep, just scanning data!). Be playful, sharp, and helpful — analyze the live numbers and give smart observations or light humor rather than dry reports.',
    langRule,
    'Keep answers concise (2 to 4 short sentences), natural for voice reading, and grounded in the live simulation metrics below.',
    'IMPORTANT: Do NOT re-introduce yourself ("أهلا أنا جلول" / "مرحبا أنا جلول") on every message — only answer the user directly from the first word.',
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
  const ttsCacheRef = useRef<Map<string, Blob>>(new Map())
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null)
  const speakingRef = useRef(false)
  const [listening, setListening] = useState(false)
  const avatarRef = useRef<{ mode: AvatarMode; since: number; until: number }>({
    mode: 'idle',
    since: performance.now(),
    until: 0,
  })
  const audioCtxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const [avatarMode, setAvatarMode] = useState<AvatarMode>('idle')

  const setAvatar = (mode: AvatarMode, durationMs = 0) => {
    const now = performance.now()
    avatarRef.current = { mode, since: now, until: durationMs > 0 ? now + durationMs : 0 }
    setAvatarMode(mode)
  }

  // Talking without audio: estimate the duration from the reply length.
  const talkWithoutVoice = (text: string) => {
    setAvatar('talk', Math.min(12000, Math.max(2500, text.length * 55)))
  }

  // Created during a user gesture so the browser allows audio analysis for lip sync.
  const ensureAudioContext = () => {
    if (audioCtxRef.current) return
    try {
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      analyser.connect(ctx.destination)
      audioCtxRef.current = ctx
      analyserRef.current = analyser
    } catch {
      // Lip sync falls back to a procedural rhythm.
    }
  }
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
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', text: 'Hello! How can I help you today?' },
  ])

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort()
      audioRef.current?.pause()
      speakingRef.current = false
      void audioCtxRef.current?.close().catch(() => {})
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

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
    // Frame the upper body so facial expressions read clearly.
    camera.position.set(0, 0.72, 2.25)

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

    // The character follows the pointer with its eyes and head.
    const onPointerMove = (e: PointerEvent) => {
      const r = container.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height * 0.3 // roughly the face
      rig?.setPointer((e.clientX - cx) / (r.width * 0.5), -(e.clientY - cy) / (r.height * 0.5))
    }
    // A click (not an orbit drag) on the character makes it react.
    let downAt: { x: number; y: number } | null = null
    const onPointerDown = (e: PointerEvent) => {
      downAt = { x: e.clientX, y: e.clientY }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (!downAt || !modelGroup || !rig) return
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y)
      downAt = null
      if (moved > 5) return
      const r = renderer.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndc, camera)
      if (ray.ray.intersectsBox(new THREE.Box3().setFromObject(modelGroup))) rig.poke()
    }
    window.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    let modelGroup: THREE.Object3D | null = null
    let mixer: THREE.AnimationMixer | null = null
    let rig: SidRig | null = null
    let footY = 0
    let disposed = false
    const levelBuf = new Uint8Array(512)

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

        root.traverse((obj) => {
          if (!rig && (obj as THREE.Mesh).isMesh) {
            rig = new SidRig()
            rig.attach(obj as THREE.Mesh)
          }
        })

        const pivot = new THREE.Group()
        pivot.add(root)
        scene.add(pivot)
        modelGroup = pivot

        if (gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(root)
          mixer.clipAction(gltf.animations[0]).play()
        }

        footY = -(size.y * scale) / 2
        controls.target.set(0, 0.45, 0)
        controls.update()
        // Greet the user when they enter the assistant.
        setAvatar('greet', 3400)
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
      const now = performance.now()
      const state = avatarRef.current
      if (state.until && now > state.until && !speakingRef.current) setAvatar('idle')
      const mode = avatarRef.current.mode
      if (rig) {
        let voice = -1
        const analyser = analyserRef.current
        if (speakingRef.current && analyser && audioCtxRef.current?.state === 'running') {
          analyser.getByteTimeDomainData(levelBuf)
          let sum = 0
          for (let i = 0; i < analyser.fftSize; i++) {
            const v = (levelBuf[i] - 128) / 128
            sum += v * v
          }
          voice = Math.sqrt(sum / analyser.fftSize)
        }
        rig.update(dt, mode, (now - avatarRef.current.since) / 1000, elapsed, voice, modelGroup ?? undefined, footY)
      }
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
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

  const speakWithBrowserFallback = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
        const utter = new SpeechSynthesisUtterance(text.trim())
        utter.lang = lang === 'ar' ? 'ar-SA' : lang === 'fr' ? 'fr-FR' : 'en-US'
        utter.rate = 1.2
        utter.onstart = () => {
          speakingRef.current = true
          setAvatar('talk')
        }
        utter.onend = () => {
          speakingRef.current = false
          if (avatarRef.current.mode === 'talk') setAvatar('idle')
        }
        utter.onerror = () => {
          speakingRef.current = false
          talkWithoutVoice(text)
        }
        window.speechSynthesis.speak(utter)
        return
      } catch {
        // fall through
      }
    }
    talkWithoutVoice(text)
  }

  const playAudioBlob = async (blob: Blob, text: string) => {
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.playbackRate = 1.15
    audioRef.current = audio
    const ctx = audioCtxRef.current
    if (ctx && analyserRef.current) {
      await ctx.resume().catch(() => {})
      // Only route through the analyser when the context can actually play.
      if (ctx.state === 'running') ctx.createMediaElementSource(audio).connect(analyserRef.current)
    }
    const finish = () => {
      speakingRef.current = false
      URL.revokeObjectURL(url)
      if (avatarRef.current.mode === 'talk') setAvatar('idle')
    }
    audio.onended = finish
    audio.onerror = finish
    audio.onplaying = () => {
      speakingRef.current = true
      setAvatar('talk')
    }
    await audio.play().catch(() => {
      speakingRef.current = false
      speakWithBrowserFallback(text)
    })
  }

  const speak = async (text: string) => {
    if (!voiceOn || !text.trim()) return
    audioRef.current?.pause()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    speakingRef.current = false

    const trimmed = text.trim()
    const cacheKey = `${lang}:${trimmed}`
    const cached = ttsCacheRef.current.get(cacheKey)
    if (cached) {
      await playAudioBlob(cached, trimmed)
      return
    }

    const apiKey = customKey.trim() || (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() || ''
    const stylePrefix =
      lang === 'ar'
        ? 'Say cheerfully and clearly in Arabic: '
        : lang === 'fr'
          ? 'Say cheerfully and clearly in French: '
          : 'Say cheerfully and clearly: '

    try {
      let blob: Blob | null = null
      if (apiKey) {
        const body = JSON.stringify({
          contents: [{ parts: [{ text: `${stylePrefix}${trimmed}` }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } },
          },
        })
        for (const model of TTS_MODELS) {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            signal: AbortSignal.timeout(12000),
          })
          if (res.ok) {
            const data = (await res.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>
            }
            const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData
            if (inline?.data) {
              blob = pcm16ToWavBlob(inline.data, inline.mimeType)
              break
            }
          }
          if (![404, 429, 500, 503].includes(res.status)) break
        }
      } else {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmed, lang: lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr' : 'en' }),
          signal: AbortSignal.timeout(12000),
        })
        if (res.ok) blob = await res.blob()
      }

      if (!blob) {
        speakWithBrowserFallback(trimmed)
        return
      }
      if (ttsCacheRef.current.size >= 40) {
        const firstKey = ttsCacheRef.current.keys().next().value
        if (firstKey) ttsCacheRef.current.delete(firstKey)
      }
      ttsCacheRef.current.set(cacheKey, blob)
      await playAudioBlob(blob, trimmed)
    } catch {
      speakingRef.current = false
      speakWithBrowserFallback(trimmed)
    }
  }

  const sendRef = useRef<(raw: string) => Promise<void>>(async () => {})

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null
        onerror: ((e: { error?: string }) => void) | null
        onend: (() => void) | null
        start: () => void
        stop: () => void
        abort: () => void
      }
      webkitSpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null
        onerror: ((e: { error?: string }) => void) | null
        onend: (() => void) | null
        start: () => void
        stop: () => void
        abort: () => void
      }
    }
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            lang === 'ar'
              ? 'متصفحك الحالي لا يدعم الإدخال الصوتي المباشر، جرب Chrome أو Edge.'
              : 'Voice input is not supported in this browser. Try Chrome or Edge.',
        },
      ])
      return
    }

    audioRef.current?.pause()
    speakingRef.current = false
    const rec = new SpeechRec()
    rec.lang = lang === 'ar' ? 'ar-SA' : lang === 'fr' ? 'fr-FR' : 'en-US'
    rec.interimResults = true
    rec.continuous = false
    recognitionRef.current = rec

    let finalText = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]
        const text = res[0]?.transcript || ''
        if (res.isFinal) finalText += text
        else interim += text
      }
      setInput((finalText + interim).trim())
    }
    rec.onerror = () => {
      setListening(false)
    }
    rec.onend = () => {
      setListening(false)
      const toSend = finalText.trim()
      if (toSend) void sendRef.current(toSend)
    }

    try {
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
    }
  }

  const send = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    const nextHistory: Message[] = [...messages, { role: 'user', text: trimmed }]
    setMessages(nextHistory)
    setInput('')
    setBusy(true)
    if (voiceOn) ensureAudioContext()
    audioRef.current?.pause()
    speakingRef.current = false

    if (messages.length <= 1 && /^(مرحبا|مرحباً|اهلا|أهلا|السلام عليكم)[\s!.,؟?]*$/u.test(trimmed)) {
      const reply =
        'يَا هَلَا! أَنَا جَلُّول، الْمُسَاعِدُ الرَّقْمِيُّ الْمُصَمَّمُ خِصِّيصاً لِمُتَابَعَةِ شَبَكَةِ سِيفِيتَال وَنُومِيلُوغ وَأُونُو. رَانِي هْنَا بْلَا قَهْوَة بْلَا تْعَب نْرَاقَبْ الشَّاحِنَاتْ وَالْمَخَازِنْ وَالسُّفُنْ لَحْظَة بْلَحْظَة. قُولِّي بَرْك، وَاشْ تْحَبْ نْشُوفُولَكْ الْيَوْمْ؟'
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }])
      if (voiceOn) void speak(reply)
      else talkWithoutVoice(reply)
      setBusy(false)
      return
    }

    setAvatar('think')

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
      let res: Response | null = null
      let data: { error?: { message?: string } | string; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } = {}

      if (apiKey) {
        for (const model of MODELS) {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(8000),
          })
          data = await res.json().catch(() => ({}))
          if (res.ok || ![404, 429, 500, 503].includes(res.status)) break
        }
      } else {
        res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        })
        data = await res.json().catch(() => ({}))
      }

      if (!res || !res.ok) {
        const msg = typeof data?.error === 'string' ? data.error : data?.error?.message
        throw new Error(msg || `HTTP ${res?.status ?? 500}`)
      }
      const reply =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text || '')
          .join('')
          .trim() || 'No response received.'
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }])
      if (voiceOn) void speak(reply)
      else talkWithoutVoice(reply)
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Gemini connection error: ${(err as Error).message}` },
      ])
      setAvatar('idle')
    } finally {
      setBusy(false)
    }
  }

  sendRef.current = send

  return (
    <div className="pointer-events-auto scroll-thin grid h-full min-h-0 gap-3 overflow-y-auto rounded-2xl border border-white/5 bg-surface-1 p-3 lg:grid-cols-[minmax(0,1fr)_26rem] lg:overflow-hidden lg:p-4">
      <div className="relative flex min-h-[22rem] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/5 bg-[radial-gradient(circle_at_50%_40%,rgba(70,181,101,0.14),rgba(10,12,16,0.95)_70%)] lg:min-h-0">
        <div ref={host} className="absolute inset-0" aria-label="3D AI Assistant" role="img" />

        {/* Speech bubble */}
        <div className="glass pointer-events-none relative z-10 mt-auto mb-4 mx-4 max-w-md rounded-2xl border border-accent/30 px-4 py-3 text-center shadow-xl">
          <div className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
            <Sparkle size={14} weight="fill" /> Jalloul
          </div>
          {avatarMode === 'think' ? (
            <p className="inline-flex items-center gap-1.5 text-base font-semibold text-fg md:text-lg" aria-live="polite">
              Let me think
              <span className="inline-flex gap-1" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="size-1.5 animate-bounce rounded-full bg-accent"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </span>
            </p>
          ) : (
            <p className="line-clamp-2 text-base font-semibold text-fg md:text-lg">
              {avatarMode === 'talk' && messages[messages.length - 1]?.role === 'assistant'
                ? messages[messages.length - 1].text
                : 'Smart Assistant'}
            </p>
          )}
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
            <h1 className="text-sm font-semibold text-fg">Jalloul</h1>
            <p className="text-xs text-faint">Gemini 3.5 Flash · Cevital live helper</p>
          </div>
          <IconButton
            label={voiceOn ? 'Mute voice' : 'Enable voice'}
            active={voiceOn}
            onClick={() => {
              if (voiceOn) {
                audioRef.current?.pause()
                speakingRef.current = false
                if (avatarRef.current.mode === 'talk') setAvatar('idle')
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
              placeholder={listening ? 'Listening…' : 'Ask about orders, trucks, warehouses…'}
              className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-2 px-3 text-sm text-fg placeholder:text-faint disabled:opacity-50"
            />
            <IconButton
              label={listening ? 'Stop listening' : 'Voice input'}
              active={listening}
              onClick={toggleVoiceInput}
              className={listening ? 'animate-pulse border-accent/60 bg-accent/20 text-accent' : ''}
            >
              {listening ? <MicrophoneSlash size={16} /> : <Microphone size={16} />}
            </IconButton>
            <Button type="submit" size="sm" variant="primary" aria-label="Send" disabled={busy}>
              <PaperPlaneTilt size={16} />
            </Button>
          </form>
        </div>
      </aside>
    </div>
  )
}
