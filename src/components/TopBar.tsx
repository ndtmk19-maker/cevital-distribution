import {
  ArrowsIn,
  ArrowsOut,
  BookOpenText,
  ChartBar,
  ChartLineUp,
  Database,
  GearSix,
  MapTrifold,
  Presentation,
  Boat,
  GlobeHemisphereWest,
  Stamp,
  Sparkle,
  TreeStructure,
  SquaresFour,
  Truck,
  Warehouse,
} from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { useApp, type Workspace } from '../store'
import { BrandMark, IconButton, LangToggle, cx } from './ui'

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen?.().catch(() => useApp.getState().toast('Fullscreen was blocked by the browser.', 'warning'))
}

export function useFullscreen() {
  const [full, setFull] = useState(Boolean(document.fullscreenElement))
  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  return full
}

export const MODULES: { id: Workspace; label: string; short: string; icon: ReactNode; hint: string }[] = [
  { id: 'overview', label: 'Overview', short: 'Overview', icon: <SquaresFour size={16} />, hint: 'Control center' },
  { id: 'erp', label: 'ERP Management', short: 'ERP', icon: <Database size={16} />, hint: 'Orders, products, stock' },
  { id: 'wms', label: 'Warehouse (WMS)', short: 'WMS', icon: <Warehouse size={16} />, hint: '3D warehouse twin' },
  { id: 'tms', label: 'Transport (TMS)', short: 'TMS', icon: <Truck size={16} />, hint: 'Fleet and shipments' },
  { id: 'maritime', label: 'Maritime', short: 'Maritime', icon: <Boat size={16} />, hint: 'Vessels and port' },
  { id: 'customs', label: 'Customs (ALCES simulation)', short: 'ALCES', icon: <Stamp size={16} />, hint: 'Declarations, clearance, release' },
  { id: 'numilog', label: 'NUMILOG operations', short: 'NUMILOG', icon: <GlobeHemisphereWest size={16} />, hint: 'Logistics operator overview' },
  { id: 'analytics', label: 'Analytics (Power BI-inspired)', short: 'BI', icon: <ChartLineUp size={16} />, hint: 'Interactive reports' },
  { id: 'network', label: 'Distribution network', short: 'Network', icon: <MapTrifold size={16} />, hint: 'Sourced sites and scenarios' },
  { id: 'ai', label: 'AI Assistant', short: 'AI', icon: <Sparkle size={16} />, hint: '3D assistant and live insights' },
]

export function TopBar() {
  const workspace = useApp((s) => s.workspace)
  const set = useApp((s) => s.set)
  const full = useFullscreen()
  return (
    <header className="glass pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl px-2.5 py-2 md:h-14 md:flex-nowrap md:gap-3 md:px-3 md:py-0">
      <div className="flex shrink-0 items-center gap-3 pe-1">
        <BrandMark size={36} />
        <div className="hidden leading-tight md:block">
          <div className="text-sm font-semibold text-fg">Cevital Logistics Ecosystem</div>
          <div className="text-xs text-faint">Digital twin · educational simulation</div>
        </div>
      </div>
      <nav aria-label="Modules" className="scroll-thin order-last flex w-full min-w-0 items-center gap-1 overflow-x-auto border-t border-white/5 pt-1.5 md:order-none md:w-auto md:flex-1 md:border-t-0 md:pt-0">
        {MODULES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => set({ workspace: m.id })}
            aria-current={workspace === m.id ? 'page' : undefined}
            title={`${m.label}: ${m.hint}`}
            className={cx(
              'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] sm:gap-2 sm:px-3 sm:text-sm',
              workspace === m.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5 hover:text-fg',
            )}
          >
            {m.icon}
            <span>{m.short}</span>
          </button>
        ))}
      </nav>
      <div className="ms-auto flex shrink-0 items-center gap-1 md:ms-0">
        <LangToggle className="me-1" />
        <IconButton label="Trace a shipment" onClick={() => set({ trace: '' })}>
          <TreeStructure size={18} />
        </IconButton>
        <IconButton label="Sourced statistics" className="max-sm:!hidden" onClick={() => set({ modal: 'stats' })}>
          <ChartBar size={18} />
        </IconButton>
        <IconButton label="Sources and data health" className="max-sm:!hidden" onClick={() => set({ modal: 'sources' })}>
          <BookOpenText size={18} />
        </IconButton>
        <IconButton label="Presentation mode (P)" onClick={() => set({ presentation: true })}>
          <Presentation size={18} />
        </IconButton>
        <IconButton label={full ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={toggleFullscreen}>
          {full ? <ArrowsIn size={18} /> : <ArrowsOut size={18} />}
        </IconButton>
        <IconButton label="Settings" onClick={() => set({ modal: 'settings' })}>
          <GearSix size={18} />
        </IconButton>
      </div>
    </header>
  )
}
