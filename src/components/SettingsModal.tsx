import { Eye, EyeSlash } from '@phosphor-icons/react'
import { useState } from 'react'
import { useApp, type RenderMode } from '../store'
import { Modal } from './Modal'
import { Button, SectionLabel, Toggle, cx } from './ui'

const MODES: { id: RenderMode; title: string; body: string }[] = [
  { id: 'photorealistic', title: 'Photorealistic 3D Tiles', body: 'Google’s 3D mesh. Detail in Algeria varies; many cities are flat imagery only.' },
  { id: 'satellite', title: 'Satellite and terrain', body: 'Esri World Imagery, or Bing through Cesium ion, with Cesium World Terrain when a token is set.' },
  { id: 'offline', title: 'Offline', body: 'Bundled Natural Earth imagery. Works without any network access.' },
]

function KeyField({ label, value, onChange, placeholder, error }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; error?: string }) {
  const [shown, setShown] = useState(false)
  return (
    <label className="block space-y-1">
      <span className="text-sm text-fg">{label}</span>
      <span className="relative block">
        <input
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          className={cx('h-9 w-full rounded-lg border bg-surface-2 pe-10 ps-3 font-mono text-sm text-fg placeholder:text-faint', error ? 'border-unverified/60' : 'border-white/10')}
        />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide key' : 'Show key'} className="absolute top-1/2 end-2 -translate-y-1/2 rounded p-1 text-faint hover:text-fg">
          {shown ? <EyeSlash size={16} /> : <Eye size={16} />}
        </button>
      </span>
      {error && <span className="block text-xs text-unverified">{error}</span>}
    </label>
  )
}

export function SettingsModal() {
  const settings = useApp((s) => s.settings)
  const update = useApp((s) => s.updateSettings)
  const status = useApp((s) => s.globe)
  const toast = useApp((s) => s.toast)
  const [googleKey, setGoogleKey] = useState(settings.googleKey)
  const [ionToken, setIonToken] = useState(settings.ionToken)
  const [render, setRender] = useState<RenderMode>(settings.preferredRender)
  const googleError = googleKey && !googleKey.startsWith('AIza') ? 'Google Maps Platform keys usually start with “AIza”. Check that you copied the whole key.' : undefined
  const needsKey = render === 'photorealistic' && !googleKey

  const apply = () => {
    update({ googleKey, ionToken, preferredRender: render })
    toast('Settings saved. Reloading the globe layers.')
  }

  return (
    <Modal title="Settings" subtitle="Keys stay in this browser (localStorage). Build time variables VITE_GOOGLE_MAPS_API_KEY and VITE_CESIUM_ION_TOKEN are also read.">
      <div className="space-y-6">
        <section className="space-y-3">
          <SectionLabel>Globe rendering</SectionLabel>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Rendering mode">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={render === m.id}
                onClick={() => setRender(m.id)}
                className={cx(
                  'rounded-xl border p-3 text-start transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]',
                  render === m.id ? 'border-accent/60 bg-accent/10' : 'border-white/10 hover:bg-white/5',
                )}
              >
                <div className="text-sm font-medium text-fg">{m.title}</div>
                <div className="mt-1 text-xs text-muted">{m.body}</div>
              </button>
            ))}
          </div>
          <p className="text-xs text-faint">
            Now showing: {status.render === 'photorealistic' ? 'Photorealistic 3D Tiles' : status.render === 'satellite' ? 'Satellite imagery' : 'Offline imagery'} with {status.terrain === 'world' ? 'Cesium World Terrain' : 'smooth ellipsoid terrain'}.
          </p>
        </section>

        <section className="space-y-3">
          <SectionLabel>External services</SectionLabel>
          <KeyField label="Google Maps Platform API key" value={googleKey} onChange={setGoogleKey} placeholder="AIza…" error={googleError} />
          <p className="text-xs text-muted">
            Enable the Map Tiles API in the{' '}
            <a className="underline" href="https://developers.google.com/maps/documentation/tile/3d-tiles" target="_blank" rel="noreferrer">
              Google Cloud console
            </a>{' '}
            and restrict the key to this site’s domain. Google attribution is displayed on screen as required.
          </p>
          <KeyField label="Cesium ion access token (optional)" value={ionToken} onChange={setIonToken} placeholder="eyJhbGciOi…" />
          <p className="text-xs text-muted">
            Adds Cesium World Terrain and Bing imagery. Create a free token at{' '}
            <a className="underline" href="https://ion.cesium.com/tokens" target="_blank" rel="noreferrer">
              ion.cesium.com
            </a>
            .
          </p>
          {needsKey && <p className="text-xs text-historical">Photorealistic mode needs a Google key. Without one the globe falls back to satellite imagery.</p>}
        </section>

        <section className="space-y-1">
          <SectionLabel>Layers and performance</SectionLabel>
          <Toggle label="Place labels" hint="Esri reference labels over imagery" checked={settings.showLabels} onChange={(v) => update({ showLabels: v })} />
          <Toggle label="Wilaya boundaries" checked={settings.showBorders} onChange={(v) => update({ showBorders: v })} />
          <Toggle label="Wilaya capitals" checked={settings.showWilayaPoints} onChange={(v) => update({ showWilayaPoints: v })} />
          <Toggle label="Live road routing" hint="Ask the public OSRM server for alternatives in manual mode" checked={settings.liveRouting} onChange={(v) => update({ liveRouting: v })} />
          <Toggle label="High quality rendering" hint="Turn off on slower laptops or projector PCs" checked={settings.highQuality} onChange={(v) => update({ highQuality: v })} />
        </section>

        <section className="space-y-2">
          <SectionLabel>Keyboard</SectionLabel>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
            {[
              ['Space', 'Start, pause or continue'],
              ['N or →', 'Next stage in presentation'],
              ['/', 'Search sites'],
              ['Esc', 'Close panel or dialog'],
              ['P', 'Presentation mode'],
              ['F', 'Fullscreen'],
              ['H', 'Algeria overview'],
              ['T', 'Toggle camera tracking'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center gap-2">
                <kbd className="min-w-12 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-center font-mono text-xs text-fg">{k}</kbd>
                <span className="text-muted">{v}</span>
              </div>
            ))}
          </dl>
        </section>

        <div className="flex justify-end gap-2 border-t border-white/5 pt-4">
          <Button variant="ghost" onClick={() => useApp.getState().set({ modal: null })}>
            Close
          </Button>
          <Button variant="primary" onClick={apply} disabled={Boolean(googleError) && render === 'photorealistic'}>
            Apply rendering
          </Button>
        </div>
      </div>
    </Modal>
  )
}
