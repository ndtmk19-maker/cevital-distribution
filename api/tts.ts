export const config = { runtime: 'edge' }

const TTS_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview']
const DEFAULT_VOICE = 'Charon'

function pcm16ToWav(pcm: Uint8Array, sampleRate = 24000): Uint8Array {
  const header = new ArrayBuffer(44)
  const view = new DataView(header)
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + pcm.byteLength, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeStr(36, 'data')
  view.setUint32(40, pcm.byteLength, true)

  const wav = new Uint8Array(44 + pcm.byteLength)
  wav.set(new Uint8Array(header), 0)
  wav.set(pcm, 44)
  return wav
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } })
  }
  const key = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY
  if (!key) {
    return new Response(JSON.stringify({ error: 'Missing GEMINI_API_KEY environment variable' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const { text, lang } = (await req.json()) as { text?: string; lang?: string }
    if (!text?.trim()) {
      return new Response(JSON.stringify({ error: 'Missing text' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
    }
    const stylePrefix =
      lang === 'ar'
        ? 'Say cheerfully and clearly in Arabic: '
        : lang === 'fr'
          ? 'Say cheerfully and clearly in French: '
          : 'Say cheerfully and clearly: '

    const body = JSON.stringify({
      contents: [{ parts: [{ text: `${stylePrefix}${text.trim()}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: DEFAULT_VOICE } } },
      },
    })

    let lastStatus = 500
    let lastErr = JSON.stringify({ error: 'Gemini TTS unavailable' })

    for (const model of TTS_MODELS) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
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
          const rateMatch = /rate=(\d+)/.exec(inline.mimeType || '')
          const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000
          const pcm = base64ToBytes(inline.data)
          const wav = pcm16ToWav(pcm, sampleRate)
          return new Response(wav.buffer as ArrayBuffer, {
            status: 200,
            headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
          })
        }
      }
      lastStatus = res.status
      lastErr = await res.text()
      if (![404, 429, 500, 503].includes(res.status)) break
    }

    return new Response(lastErr, { status: lastStatus, headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
}
