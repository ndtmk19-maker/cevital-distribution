import type { VehicleType } from '../sim/vehicles'
import type { LonLat } from '../sim/geo'

/**
 * Operational master data for the simulated ERP, WMS and TMS.
 * Brand names are products Cevital publicly markets; pack sizes, prices, stock and
 * every operational number here are simulation values, not Cevital data.
 */
export interface Product {
  sku: string
  name: string
  brand: string
  category: 'Sugar' | 'Oils' | 'Margarine' | 'Beverages' | 'Packaging'
  pack: string
  casesPerPallet: number
  tonnesPerPallet: number
  temp: 'ambient' | 'chilled'
  pricePerCase: number
  /** Simulated production rate at the Béjaïa complex, pallets per hour. */
  ratePerHour: number
  raw: 'RAW-SUG' | 'RAW-OIL' | null
  color: string
  /** Imported production input (packaging). Received and stored in WMS, never sold. */
  input?: true
  /** Customs tariff code (SH, 8 digits) used by the ALCES simulation. */
  hs: string
}

export const PRODUCTS: Product[] = [
  { sku: 'SUG-1KG', name: 'White sugar 1 kg', brand: 'Cevital', category: 'Sugar', pack: '10 × 1 kg bale', casesPerPallet: 100, tonnesPerPallet: 1.0, temp: 'ambient', pricePerCase: 1050, ratePerHour: 1.6, raw: 'RAW-SUG', color: '#E8E4D8', hs: '17019900' },
  { sku: 'SUG-50KG', name: 'White sugar 50 kg sack', brand: 'Cevital', category: 'Sugar', pack: '1 × 50 kg sack', casesPerPallet: 20, tonnesPerPallet: 1.0, temp: 'ambient', pricePerCase: 4950, ratePerHour: 0.9, raw: 'RAW-SUG', color: '#CFC7B0', hs: '17019900' },
  { sku: 'OIL-ELIO5', name: 'Elio vegetable oil 5 L', brand: 'Elio', category: 'Oils', pack: '4 × 5 L', casesPerPallet: 48, tonnesPerPallet: 0.9, temp: 'ambient', pricePerCase: 2780, ratePerHour: 1.3, raw: 'RAW-OIL', color: '#E9B949', hs: '15079000' },
  { sku: 'OIL-ELIO2', name: 'Elio vegetable oil 2 L', brand: 'Elio', category: 'Oils', pack: '6 × 2 L', casesPerPallet: 75, tonnesPerPallet: 0.85, temp: 'ambient', pricePerCase: 1620, ratePerHour: 1.0, raw: 'RAW-OIL', color: '#F2CB6B', hs: '15079000' },
  { sku: 'OIL-FLR1', name: 'Fleurial sunflower oil 1 L', brand: 'Fleurial', category: 'Oils', pack: '12 × 1 L', casesPerPallet: 70, tonnesPerPallet: 0.8, temp: 'ambient', pricePerCase: 2140, ratePerHour: 0.8, raw: 'RAW-OIL', color: '#D99A2B', hs: '15121900' },
  { sku: 'MRG-MAT', name: 'Matina margarine 500 g', brand: 'Matina', category: 'Margarine', pack: '20 × 500 g', casesPerPallet: 90, tonnesPerPallet: 0.9, temp: 'chilled', pricePerCase: 3380, ratePerHour: 0.6, raw: 'RAW-OIL', color: '#7FB8E6', hs: '15171000' },
  { sku: 'MRG-PAR', name: 'La Parisienne margarine 250 g', brand: 'La Parisienne', category: 'Margarine', pack: '40 × 250 g', casesPerPallet: 80, tonnesPerPallet: 0.8, temp: 'chilled', pricePerCase: 3560, ratePerHour: 0.5, raw: 'RAW-OIL', color: '#A9CFF0', hs: '15171000' },
  { sku: 'WTR-LKH', name: 'Lalla Khedidja mineral water 1.5 L', brand: 'Lalla Khedidja', category: 'Beverages', pack: '6 × 1.5 L', casesPerPallet: 84, tonnesPerPallet: 0.76, temp: 'ambient', pricePerCase: 270, ratePerHour: 1.0, raw: null, color: '#6FD0C4', hs: '22011000' },
  { sku: 'JUC-TCH', name: 'Tchina orange drink 1 L', brand: 'Tchina', category: 'Beverages', pack: '6 × 1 L', casesPerPallet: 90, tonnesPerPallet: 0.55, temp: 'ambient', pricePerCase: 790, ratePerHour: 0.8, raw: null, color: '#F08A4B', hs: '22029900' },
  // Imported packaging inputs consumed by the bottling lines (simulation; Cevital's suppliers are not published)
  { sku: 'PKG-PET', name: 'PET preforms (imported input)', brand: 'Input', category: 'Packaging', pack: 'Octabin of preforms', casesPerPallet: 1, tonnesPerPallet: 0.6, temp: 'ambient', pricePerCase: 160_000, ratePerHour: 0, raw: null, color: '#9CC7D9', input: true, hs: '39233000' },
  { sku: 'PKG-FLM', name: 'Stretch and shrink film (imported input)', brand: 'Input', category: 'Packaging', pack: '24 rolls', casesPerPallet: 24, tonnesPerPallet: 0.5, temp: 'ambient', pricePerCase: 3_200, ratePerHour: 0, raw: null, color: '#C9CED6', input: true, hs: '39201000' },
]

/** Finished goods that customers can order. */
export const SALES_PRODUCTS = PRODUCTS.filter((p) => !p.input)

export const PRODUCT_BY_SKU: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.sku, p]))

export const RAW_MATERIALS = {
  'RAW-SUG': { name: 'Raw cane sugar (bulk)', capacity: 140_000 },
  'RAW-OIL': { name: 'Crude vegetable oil (bulk)', capacity: 60_000 },
} as const
export type RawKey = keyof typeof RAW_MATERIALS

export interface Site {
  /** Same id as the mapped location, so WMS, TMS and the globe share it. */
  id: string
  code: string
  name: string
  kind: 'production' | 'platform' | 'regional'
  ambientRacks: number
  coldRacks: number
  bays: number
  levels: number
  forklifts: number
  docks: number
  /** Real published reference, shown next to the scaled model. */
  officialRef: { text: string; sourceId: string } | null
  /** Who owns the facility, as far as public sources say. */
  owner: string
  /** Who runs warehouse operations. Ownership and operation are kept separate on purpose. */
  operator: OperatorId
  operatorBasis: 'official' | 'simulation'
}

export const SITES: Site[] = [
  { id: 'cevital-complex', code: 'BJA', name: 'Béjaïa complex, finished goods store', kind: 'production', ambientRacks: 8, coldRacks: 2, bays: 12, levels: 4, forklifts: 4, docks: 6, officialRef: { text: 'Complex inside the port of Béjaïa; warehouse size not published', sourceId: 'cevital-agro' }, owner: 'Cevital Agro-Industrie', operator: 'CEVITAL', operatorBasis: 'simulation' },
  { id: 'plat-bouira', code: 'BOU', name: 'NUMILOG Bouira platform', kind: 'platform', ambientRacks: 6, coldRacks: 2, bays: 10, levels: 4, forklifts: 3, docks: 4, officialRef: { text: '62,793 storage locations in 15 cells', sourceId: 'numilog-bouira' }, owner: 'NUMILOG (owned platform)', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'plat-setif', code: 'SET', name: 'NUMILOG Sétif platform', kind: 'platform', ambientRacks: 6, coldRacks: 0, bays: 10, levels: 4, forklifts: 3, docks: 4, officialRef: { text: 'Capacity not published; no cold zone modelled', sourceId: 'numilog-network' }, owner: 'Not published', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'plat-el-khroub', code: 'KHR', name: 'NUMILOG El Khroub platform', kind: 'platform', ambientRacks: 6, coldRacks: 0, bays: 10, levels: 4, forklifts: 3, docks: 4, officialRef: { text: 'Capacity not published; no cold zone modelled', sourceId: 'numilog-network' }, owner: 'Not published', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'plat-hassi-ameur', code: 'HAM', name: 'NUMILOG Hassi Ameur platform', kind: 'platform', ambientRacks: 6, coldRacks: 2, bays: 10, levels: 4, forklifts: 3, docks: 4, officialRef: { text: 'More than 17,000 m², 1,000 negative and 3,500 positive cold locations', sourceId: 'numilog-hassi-ameur' }, owner: 'NUMILOG (owned platform)', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'clr-alger', code: 'ALG', name: 'NUMILOG CLR Alger', kind: 'regional', ambientRacks: 4, coldRacks: 1, bays: 8, levels: 3, forklifts: 2, docks: 2, officialRef: { text: '1,000 storage units, 80 cold room units', sourceId: 'numilog-clr' }, owner: 'Not published', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'clr-annaba', code: 'ANN', name: 'NUMILOG CLR Annaba', kind: 'regional', ambientRacks: 4, coldRacks: 1, bays: 8, levels: 3, forklifts: 2, docks: 2, officialRef: { text: '800 storage units, 42 cold room units', sourceId: 'numilog-clr' }, owner: 'Not published', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'clr-mascara', code: 'MSC', name: 'NUMILOG CLR Mascara', kind: 'regional', ambientRacks: 4, coldRacks: 1, bays: 8, levels: 3, forklifts: 2, docks: 2, officialRef: { text: '900 storage units, 20 cold room units', sourceId: 'numilog-clr' }, owner: 'Not published', operator: 'NUMILOG', operatorBasis: 'official' },
  { id: 'clr-batna', code: 'BAT', name: 'NUMILOG CLR Batna', kind: 'regional', ambientRacks: 4, coldRacks: 1, bays: 8, levels: 3, forklifts: 2, docks: 2, officialRef: { text: '450 storage units, 24 cold room units', sourceId: 'numilog-clr' }, owner: 'Not published', operator: 'NUMILOG', operatorBasis: 'official' },
]
export const SITE_BY_ID: Record<string, Site> = Object.fromEntries(SITES.map((s) => [s.id, s]))

// ---------------------------------------------------------------- logistics operators

export type OperatorId = 'NUMILOG' | 'PARTNER' | 'CEVITAL'

export const OPERATORS: Record<OperatorId, { id: OperatorId; name: string; short: string; role: string; color: string; basis: 'official' | 'simulation'; sourceId: string }> = {
  NUMILOG: { id: 'NUMILOG', name: 'NUMILOG SPA', short: 'NUMILOG', role: 'Logistics subsidiary created by Cevital Group in 2007: transport, warehousing, cold chain and freight forwarding.', color: '#293D94', basis: 'official', sourceId: 'numilog-about' },
  PARTNER: { id: 'PARTNER', name: 'Partner carriers', short: 'Partner', role: 'Subcontracted carriers. NUMILOG lists partners next to its own means; the carriers shown here are fictional.', color: '#8B9098', basis: 'simulation', sourceId: 'numilog-transport' },
  CEVITAL: { id: 'CEVITAL', name: 'Cevital Agro-Industrie', short: 'Cevital', role: 'Producer. Assumed to run the finished goods store at its own Béjaïa complex.', color: '#E8B800', basis: 'simulation', sourceId: 'cevital-agro' },
}

/** Ports with a customs office in the simulation. Same ids as the mapped locations. */
export const PORTS: Record<string, { id: string; code: string; name: string; office: string; officeCode: string }> = {
  'port-bejaia': { id: 'port-bejaia', code: 'BJA-P', name: 'Port of Béjaïa', office: 'Bureau des douanes de Béjaïa port', officeCode: 'BJA' },
  'port-alger': { id: 'port-alger', code: 'ALG-P', name: 'Port of Algiers', office: 'Bureau des douanes d’Alger port', officeCode: 'ALG' },
}

export interface Customer {
  id: string
  name: string
  channel: 'Wholesaler' | 'Retail chain' | 'Company retail (UNO)'
  city: string
  /** Routing node, placed on the wilaya capital. */
  node: string
  wilayaCode: number
}

const c = (id: string, name: string, channel: Customer['channel'], code: number, city: string): Customer => ({ id, name, channel, city, node: `city-${code}`, wilayaCode: code })

/** Fictional customers except UNO Sétif, whose store is documented; all orders are simulated. */
export const CUSTOMERS: Customer[] = [
  c('CUS-1001', 'UNO hypermarket Sétif', 'Company retail (UNO)', 19, 'Sétif'),
  c('CUS-1002', 'Mitidja Alimentation SARL', 'Wholesaler', 9, 'Blida'),
  c('CUS-1003', 'Casbah Négoce EURL', 'Wholesaler', 16, 'Alger'),
  c('CUS-1004', 'Boumerdès Frais Distribution', 'Wholesaler', 35, 'Boumerdès'),
  c('CUS-1005', 'Djurdjura Gros Alimentaire', 'Wholesaler', 15, 'Tizi Ouzou'),
  c('CUS-1006', 'Hodna Distribution', 'Wholesaler', 28, "M'Sila"),
  c('CUS-1007', 'Bibans Négoce', 'Wholesaler', 34, 'Bordj Bou Arréridj'),
  c('CUS-1008', 'Rhumel Gros', 'Wholesaler', 25, 'Constantine'),
  c('CUS-1009', 'Seybouse Distribution', 'Wholesaler', 23, 'Annaba'),
  c('CUS-1010', 'Côte Est Négoce Skikda', 'Retail chain', 21, 'Skikda'),
  c('CUS-1011', 'Aurès Grossiste', 'Wholesaler', 5, 'Batna'),
  c('CUS-1012', 'Ziban Distribution', 'Wholesaler', 7, 'Biskra'),
  c('CUS-1013', 'Oran Ouest Alimentation', 'Retail chain', 31, 'Oran'),
  c('CUS-1014', 'Tafna Distribution', 'Wholesaler', 13, 'Tlemcen'),
  c('CUS-1015', 'Chélif Gros', 'Wholesaler', 2, 'Chlef'),
  c('CUS-1016', 'Dahra Distribution', 'Wholesaler', 27, 'Mostaganem'),
  c('CUS-1017', 'Steppe Alimentation', 'Wholesaler', 17, 'Djelfa'),
  c('CUS-1018', "M'zab Négoce", 'Wholesaler', 47, 'Ghardaïa'),
  c('CUS-1019', 'Oasis Distribution', 'Wholesaler', 30, 'Ouargla'),
  c('CUS-1020', 'Soummam Gros', 'Wholesaler', 6, 'Béjaïa'),
  c('CUS-1021', 'Corniche Jijelienne', 'Retail chain', 18, 'Jijel'),
  c('CUS-1022', 'Mekerra Distribution', 'Wholesaler', 22, 'Sidi Bel Abbès'),
]
export const CUSTOMER_BY_ID: Record<string, Customer> = Object.fromEntries(CUSTOMERS.map((x) => [x.id, x]))

export const TRUCK_CAPACITY: Record<Exclude<VehicleType, 'vessel'>, number> = { semi: 26, reefer: 18, rigid: 12 }
/** Simulated diesel consumption, litres per 100 km, and pump price (DZD per litre, assumption). */
export const FUEL_L_PER_100: Record<Exclude<VehicleType, 'vessel'>, number> = { semi: 33, reefer: 36, rigid: 25 }
export const DIESEL_DZD = 29
/** Simulated handling cost charged per warehouse move (pick or putaway), DZD. */
export const HANDLING_DZD = 450

/** Simulated freight rates, DZD per km, plus a fixed stop charge. */
export const FREIGHT_RATE: Record<Exclude<VehicleType, 'vessel'>, number> = { semi: 185, reefer: 232, rigid: 141 }
export const FREIGHT_FIXED = 6400

/** Trucks per site run by partner carriers instead of NUMILOG's own means: [semi, reefer, rigid]. */
export const PARTNER_PLAN: Record<string, [number, number, number]> = {
  'cevital-complex': [2, 0, 0],
  'plat-setif': [0, 0, 1],
  'plat-hassi-ameur': [0, 0, 1],
}

/** Fictional driver names (initial only). Driver identities are never public. */
export const DRIVERS = ['Karim B.', 'Yacine M.', 'Sofiane H.', 'Rachid A.', 'Mourad K.', 'Nabil S.', 'Hamza T.', 'Walid D.', 'Samir R.', 'Djamel L.', 'Farid Z.', 'Amine C.', 'Lyes O.', 'Bilal N.', 'Mehdi F.', 'Redouane G.', 'Hocine I.', 'Tarek E.', 'Nassim Y.', 'Salim P.', 'Kamel V.', 'Riad U.', 'Fodil J.', 'Massinissa Q.', 'Abdelkader W.', 'Noureddine X.', 'Mustapha H.', 'Aziz B.', 'Idir M.', 'Larbi S.', 'Omar K.', 'Smail A.', 'Ali T.', 'Brahim D.', 'Youcef R.', 'Toufik L.']

/** Fleet plan per site: [semi, reefer, rigid]. A 32 truck sample, not NUMILOG's fleet of 800. */
export const FLEET_PLAN: Record<string, [number, number, number]> = {
  'cevital-complex': [6, 2, 0],
  'plat-bouira': [2, 1, 1],
  'plat-setif': [2, 0, 2],
  'plat-el-khroub': [2, 0, 2],
  'plat-hassi-ameur': [2, 1, 1],
  'clr-alger': [1, 1, 0],
  'clr-annaba': [1, 1, 0],
  'clr-mascara': [1, 0, 1],
  'clr-batna': [1, 0, 1],
}

export interface SeaLane {
  id: string
  port: string
  origin: string
  gateway: string
  waypoints: LonLat[]
}

const BEJAIA: LonLat = [5.089, 36.7535]
const ALGIERS: LonLat = [3.061, 36.7637]
export const SEA_LANES: SeaLane[] = [
  { id: 'west', port: 'port-bejaia', origin: 'Atlantic via Strait of Gibraltar', gateway: 'Gibraltar', waypoints: [[-5.6, 35.95], [-3.5, 36.15], [-1.0, 36.6], [1.5, 37.0], [3.5, 37.2], [4.8, 37.1], [5.13, 36.775], BEJAIA] },
  { id: 'east', port: 'port-bejaia', origin: 'Eastern Mediterranean via Sicily channel', gateway: 'Sicily channel', waypoints: [[11.6, 37.35], [9.8, 37.65], [8.0, 37.45], [6.5, 37.2], [5.5, 36.95], [5.13, 36.775], BEJAIA] },
  { id: 'west-alg', port: 'port-alger', origin: 'Atlantic via Strait of Gibraltar', gateway: 'Gibraltar', waypoints: [[-5.6, 35.95], [-3.5, 36.15], [-1.0, 36.6], [1.0, 36.95], [2.4, 37.0], [3.05, 36.86], ALGIERS] },
  { id: 'east-alg', port: 'port-alger', origin: 'Eastern Mediterranean via Sicily channel', gateway: 'Sicily channel', waypoints: [[11.6, 37.35], [9.8, 37.65], [8.0, 37.45], [6.0, 37.25], [4.2, 37.05], [3.15, 36.86], ALGIERS] },
]

export interface VesselProfile {
  id: string
  name: string
  kind: 'Bulk carrier' | 'Product tanker' | 'Container feeder'
  cargo: RawKey | 'CNT'
  tonnes: number
  originPort: string
  /** Country of origin declared to customs (ISO alpha-2). */
  origin: string
  lane: SeaLane['id']
  /** Container moves on board (container feeders only). */
  teu?: number
  /** Cevital consignment carried by a container feeder: one entry per 40 ft container. */
  consignment?: { sku: string; pallets: number }[][]
}

/** Fictional vessels chartered in the simulation. Nolis does charter more than 100 vessels a year (official). */
export const VESSELS: VesselProfile[] = [
  { id: 'VSL-01', name: 'MV Soummam Trader', kind: 'Bulk carrier', cargo: 'RAW-SUG', tonnes: 32_000, originPort: 'Santos, Brazil', origin: 'BR', lane: 'west' },
  { id: 'VSL-02', name: 'MT Gouraya Spirit', kind: 'Product tanker', cargo: 'RAW-OIL', tonnes: 18_500, originPort: 'Constanța, Romania', origin: 'RO', lane: 'east' },
  { id: 'VSL-03', name: 'MV Babors Carrier', kind: 'Bulk carrier', cargo: 'RAW-SUG', tonnes: 28_000, originPort: 'Paranaguá, Brazil', origin: 'BR', lane: 'west' },
  { id: 'VSL-04', name: 'MT Hoggar Star', kind: 'Product tanker', cargo: 'RAW-OIL', tonnes: 16_000, originPort: 'Rosario, Argentina', origin: 'AR', lane: 'west' },
  { id: 'VSL-05', name: 'MV Tafna Express', kind: 'Container feeder', cargo: 'CNT', tonnes: 9_800, originPort: 'Valencia, Spain', origin: 'ES', lane: 'west-alg', teu: 420, consignment: [[{ sku: 'PKG-PET', pallets: 24 }], [{ sku: 'PKG-FLM', pallets: 12 }, { sku: 'PKG-PET', pallets: 12 }]] },
  // Used only by the guided presentation: one Cevital container, small stow so discharge is quick.
  { id: 'VSL-07', name: 'MV Hodna Link', kind: 'Container feeder', cargo: 'CNT', tonnes: 4_200, originPort: 'Valencia, Spain', origin: 'ES', lane: 'west-alg', teu: 90, consignment: [[{ sku: 'PKG-PET', pallets: 24 }]] },
  { id: 'VSL-06', name: 'MV Kabylie Bridge', kind: 'Container feeder', cargo: 'CNT', tonnes: 8_600, originPort: 'Genoa, Italy', origin: 'IT', lane: 'east', teu: 360, consignment: [[{ sku: 'PKG-PET', pallets: 24 }], [{ sku: 'PKG-FLM', pallets: 24 }]] },
]
export const VESSEL_BY_ID: Record<string, VesselProfile> = Object.fromEntries(VESSELS.map((v) => [v.id, v]))

export function cargoName(p: VesselProfile) {
  return p.cargo === 'CNT' ? `Containers (${p.consignment!.length} × 40 ft for Cevital)` : RAW_MATERIALS[p.cargo].name
}

/** Container moves per hour at the container terminals (simulation assumption). */
export const CONTAINER_MOVES_PER_HOUR = 70

/** Official Cevital figure used by the discharge model. */
export const DISCHARGE_TONNES_PER_HOUR = 2000

export const DZD = (n: number) => `${Math.round(n).toLocaleString('fr-DZ').replace(/\u202f|\u00a0/g, ' ')} DA`
