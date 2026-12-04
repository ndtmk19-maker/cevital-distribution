import { create } from 'zustand'
import type { Category } from './data/types'
import type { VehicleType } from './sim/vehicles'

export type Selection =
  | { type: 'location'; id: string }
  | { type: 'wilaya'; code: number }
  | { type: 'vehicle'; id: string }
  | { type: 'customer'; id: string }
  | null

export type Workspace = 'overview' | 'erp' | 'wms' | 'tms' | 'maritime' | 'customs' | 'numilog' | 'analytics' | 'network' | 'ai'

export type CustomsView = 'home' | 'manifests' | 'declarations' | 'new' | 'documents' | 'control' | 'payments' | 'release' | 'tariff'
export type BiPage = 'executive' | 'transport' | 'warehouse' | 'distribution' | 'maritime' | 'customs' | 'numilog' | 'wilaya'

/** Shared business context so ERP, WMS and TMS open on the same order, shipment, truck or site. */
export interface Context {
  orderId?: string
  shipmentId?: string
  truckId?: string
  site?: string
  sku?: string
  vesselId?: string
  customerId?: string
  binId?: string
  declarationId?: string
  manifestId?: string
}

export type SidebarSection = 'overview' | Category | 'wilayas' | 'routes' | 'history' | 'sources'

export type RenderMode = 'photorealistic' | 'satellite' | 'offline'

export interface Settings {
  googleKey: string
  ionToken: string
  preferredRender: RenderMode
  showLabels: boolean
  showBorders: boolean
  showWilayaPoints: boolean
  liveRouting: boolean
  highQuality: boolean
}

const SETTINGS_KEY = 'cevital-sim-settings-v1'

function envKey(name: string): string {
  const env = import.meta.env as Record<string, string | undefined>
  return env[name] ?? ''
}

function readSettings(): Settings {
  const defaults: Settings = {
    googleKey: envKey('VITE_GOOGLE_MAPS_API_KEY'),
    ionToken: envKey('VITE_CESIUM_ION_TOKEN'),
    preferredRender: 'satellite',
    showLabels: true,
    showBorders: true,
    showWilayaPoints: true,
    liveRouting: true,
    highQuality: true,
  }
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') as Partial<Settings>
    const merged = { ...defaults, ...saved }
    // Keys saved in the browser take priority; otherwise use build time variables.
    if (!merged.googleKey) merged.googleKey = defaults.googleKey
    if (!merged.ionToken) merged.ionToken = defaults.ionToken
    if (!saved.preferredRender && merged.googleKey) merged.preferredRender = 'photorealistic'
    return merged
  } catch {
    return defaults
  }
}

export interface GlobeStatus {
  phase: 'booting' | 'ready' | 'error'
  render: RenderMode
  terrain: 'world' | 'ellipsoid'
  message?: string
}

export interface Toast {
  id: number
  tone: 'info' | 'warning' | 'error'
  text: string
}

interface AppState {
  workspace: Workspace
  ctx: Context
  erpView: 'home' | 'orders' | 'products' | 'stock' | 'movements' | 'customers' | 'reports'
  wmsView: 'overview' | 'inbound' | 'outbound' | 'tasks' | 'bins' | 'stock' | 'resources'
  tmsView: 'shipments' | 'fleet' | 'planning' | 'history'
  /** TMS operator filter: all missions, NUMILOG own means, or partner carriers. */
  tmsCarrier: 'all' | 'NUMILOG' | 'PARTNER'
  customsView: CustomsView
  biPage: BiPage
  /** Filter handed to the BI report when another module opens it (for example a wilaya drill-through). */
  biFocus: { wilaya?: number; site?: string; carrier?: string } | null
  trace: string | null
  orderModal: boolean
  setCtx: (patch: Context, replace?: boolean) => void
  selection: Selection
  hovered: string | null
  section: SidebarSection
  sidebarOpen: boolean
  panelOpen: boolean
  search: string
  hiddenCategories: Category[]
  wilayaFilter: number | null
  presentation: boolean
  introDone: boolean
  tracking: boolean
  dockTab: 'automatic' | 'manual'
  manual: { from: string; to: string; vehicle: VehicleType; routeKey: string | null }
  modal: 'stats' | 'sources' | 'settings' | null
  settings: Settings
  globe: GlobeStatus
  toasts: Toast[]
  selectedScenario: string
  select: (selection: Selection) => void
  set: (patch: Partial<AppState>) => void
  setManual: (patch: Partial<AppState['manual']>) => void
  toggleCategory: (category: Category) => void
  updateSettings: (patch: Partial<Settings>) => void
  toast: (text: string, tone?: Toast['tone']) => void
  dismissToast: (id: number) => void
}

let toastId = 0

export const useApp = create<AppState>((set, get) => ({
  workspace: 'overview',
  ctx: { site: 'plat-bouira' },
  erpView: 'home',
  wmsView: 'overview',
  tmsView: 'shipments',
  tmsCarrier: 'all',
  customsView: 'home',
  biPage: 'executive',
  biFocus: null,
  trace: null,
  orderModal: false,
  setCtx: (patch, replace) => set({ ctx: replace ? patch : { ...get().ctx, ...patch } }),
  selection: null,
  hovered: null,
  section: 'overview',
  sidebarOpen: true,
  panelOpen: false,
  search: '',
  hiddenCategories: [],
  wilayaFilter: null,
  presentation: false,
  introDone: false,
  tracking: true,
  dockTab: 'automatic',
  manual: { from: 'cevital-complex', to: 'plat-hassi-ameur', vehicle: 'semi', routeKey: null },
  modal: null,
  settings: readSettings(),
  globe: { phase: 'booting', render: 'offline', terrain: 'ellipsoid' },
  toasts: [],
  selectedScenario: 'guided',
  select: (selection) => set({ selection, panelOpen: selection !== null }),
  set: (patch) => set(patch),
  setManual: (patch) => set({ manual: { ...get().manual, ...patch } }),
  toggleCategory: (category) => {
    const hidden = get().hiddenCategories
    set({ hiddenCategories: hidden.includes(category) ? hidden.filter((c) => c !== category) : [...hidden, category] })
  },
  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // ignore
    }
    set({ settings })
  },
  toast: (text, tone = 'info') => {
    const id = ++toastId
    set({ toasts: [...get().toasts, { id, tone, text }].slice(-4) })
    setTimeout(() => get().dismissToast(id), tone === 'error' ? 9000 : 5500)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))
