export const config = { runtime: 'edge' }

const MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.5-flash']

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } })
  }
  const key = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY
  if (!key) {
    return new Response(JSON.stringify({ error: 'Missing GEMINI_API_KEY environment variable' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const body = await req.json()
    let lastStatus = 500
    let lastData = JSON.stringify({ error: 'No Gemini model available' })
    for (const model of MODELS) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      })
      lastStatus = res.status
      lastData = await res.text()
      if (res.ok || ![404, 429, 500, 503].includes(res.status)) {
        return new Response(lastData, { status: lastStatus, headers: { 'Content-Type': 'application/json' } })
      }
    }
    return new Response(lastData, { status: lastStatus, headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
}
