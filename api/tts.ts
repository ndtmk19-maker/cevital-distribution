export const config = { runtime: 'edge' }

const DEFAULT_VOICE_ID = 'pNInz6obpgDQGcFmaJgB'

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } })
  }
  const key = process.env.ELEVENLABS_API_KEY || process.env.VITE_ELEVENLABS_API_KEY
  if (!key) {
    return new Response(JSON.stringify({ error: 'Missing ELEVENLABS_API_KEY environment variable' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const { text, voiceId } = (await req.json()) as { text?: string; voiceId?: string }
    if (!text?.trim()) {
      return new Response(JSON.stringify({ error: 'Missing text' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
    }
    const vid = voiceId?.trim() || process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}`, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: text.trim(),
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.65, similarity_boost: 0.85 },
      }),
    })
    if (!res.ok) {
      const errText = await res.text()
      return new Response(errText, { status: res.status, headers: { 'Content-Type': 'application/json' } })
    }
    const audio = await res.arrayBuffer()
    return new Response(audio, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
}
