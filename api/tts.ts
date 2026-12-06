export const config = { runtime: 'edge' }

const DEFAULT_VOICE_ID = 'pNInz6obpgDQGcFmaJgB'

function getElevenLabsKeys(): string[] {
  const raw = [
    process.env.ELEVENLABS_API_KEYS || '',
    process.env.ELEVENLABS_API_KEY || '',
    process.env.VITE_ELEVENLABS_API_KEY || '',
  ].join(',')
  const seen = new Set<string>()
  const keys: string[] = []
  for (const part of raw.split(/[\s,;]+/)) {
    const k = part.trim()
    if (k && !seen.has(k)) {
      seen.add(k)
      keys.push(k)
    }
  }
  return keys
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } })
  }
  const keys = getElevenLabsKeys()
  if (keys.length === 0) {
    return new Response(JSON.stringify({ error: 'Missing ELEVENLABS_API_KEY or ELEVENLABS_API_KEYS environment variable' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const { text, voiceId, lang } = (await req.json()) as { text?: string; voiceId?: string; lang?: string }
    if (!text?.trim()) {
      return new Response(JSON.stringify({ error: 'Missing text' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
    }
    const vid = voiceId?.trim() || process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID
    const payload = JSON.stringify({
      text: text.trim(),
      model_id: 'eleven_flash_v2_5',
      ...(lang ? { language_code: lang } : {}),
      voice_settings: { stability: 0.6, similarity_boost: 0.85, speed: 1.18 },
    })

    let lastStatus = 500
    let lastErr = JSON.stringify({ error: 'All ElevenLabs keys failed' })

    for (const key of keys) {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}`, {
        method: 'POST',
        headers: {
          'xi-api-key': key,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: payload,
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) {
        const audio = await res.arrayBuffer()
        return new Response(audio, {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' },
        })
      }
      lastStatus = res.status
      lastErr = await res.text()
      // Rotate to next key on quota/auth/rate-limit errors
      if (![401, 402, 403, 429].includes(res.status)) {
        break
      }
    }

    return new Response(lastErr, { status: lastStatus, headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
}
