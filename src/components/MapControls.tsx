import { Crosshair, GlobeHemisphereEast, MapTrifold, Minus, Mountains, Plus } from '@phosphor-icons/react'
import { globe } from '../globe/controller'
import { useApp } from '../store'
import { IconButton } from './ui'

export function MapControls() {
  const tracking = useApp((s) => s.tracking)
  const set = useApp((s) => s.set)
  return (
    <div className="glass pointer-events-auto flex flex-col gap-1 rounded-2xl p-1" role="toolbar" aria-label="Camera controls">
      <IconButton label="Zoom in" onClick={() => globe.zoom(1)}>
        <Plus size={18} />
      </IconButton>
      <IconButton label="Zoom out" onClick={() => globe.zoom(-1)}>
        <Minus size={18} />
      </IconButton>
      <div className="mx-2 h-px bg-white/10" />
      <IconButton label="Reset camera to Algeria (H)" onClick={() => globe.flyAlgeria(2)}>
        <MapTrifold size={18} />
      </IconButton>
      <IconButton label="Northern network, tilted view" onClick={() => globe.flyNorth(2)}>
        <Mountains size={18} />
      </IconButton>
      <IconButton label="Global view" onClick={() => globe.flySpace(2.5)}>
        <GlobeHemisphereEast size={18} />
      </IconButton>
      <div className="mx-2 h-px bg-white/10" />
      <IconButton label={tracking ? 'Camera tracking on (T)' : 'Camera tracking off (T)'} active={tracking} onClick={() => set({ tracking: !tracking })}>
        <Crosshair size={18} />
      </IconButton>
    </div>
  )
}
