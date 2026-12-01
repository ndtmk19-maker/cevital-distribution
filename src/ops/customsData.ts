/**
 * Reference data for the ALCES-inspired customs simulation.
 *
 * Verified (public ALCES external portal, alces.douane.gov.dz, read on the access date below):
 * module structure (cargo, clearance, collection, risk management, AEO), French terminology
 * (Déclaration en détail, Manifeste, Compte d'escale, Circuit de ciblage vert, orange, rouge,
 * Visite physique, Avis de paiement, Quittance, Bon à enlever, Apurement) and the exchange rates shown
 * on the portal home page. Everything else here (duty rates per line, risk scoring, timings,
 * office codes, reference formats) is simulation.
 */

export const ALCES_ACCESSED = '2026-12-01'

export interface TariffLine {
  code: string
  label: string
  chapter: string
  /** Simulated customs duty rate, using the Algerian tariff bands 0, 5, 15 and 30 percent. */
  dd: number
  /** Simulated VAT rate, using the 9 and 19 percent rates. */
  tva: number
  sensitivity: number
}

export const TARIFF: TariffLine[] = [
  { code: '17011400', label: 'Other raw cane sugar, not containing added flavouring', chapter: '17 · Sugars', dd: 0.05, tva: 0.09, sensitivity: 10 },
  { code: '15071000', label: 'Crude soya-bean oil, whether or not degummed', chapter: '15 · Fats and oils', dd: 0.05, tva: 0.09, sensitivity: 10 },
  { code: '39233000', label: 'Carboys, bottles, flasks and similar articles of plastics (incl. preforms)', chapter: '39 · Plastics', dd: 0.15, tva: 0.19, sensitivity: 18 },
  { code: '39201000', label: 'Plates, sheets, film of polymers of ethylene, non cellular', chapter: '39 · Plastics', dd: 0.15, tva: 0.19, sensitivity: 14 },
  { code: '17019900', label: 'Other cane or beet sugar, refined, in solid form', chapter: '17 · Sugars', dd: 0.3, tva: 0.09, sensitivity: 8 },
  { code: '15079000', label: 'Soya-bean oil and its fractions, refined', chapter: '15 · Fats and oils', dd: 0.3, tva: 0.09, sensitivity: 8 },
  { code: '15121900', label: 'Sunflower-seed oil and its fractions, refined', chapter: '15 · Fats and oils', dd: 0.3, tva: 0.09, sensitivity: 8 },
  { code: '15171000', label: 'Margarine, excluding liquid margarine', chapter: '15 · Fats and oils', dd: 0.3, tva: 0.19, sensitivity: 8 },
  { code: '22011000', label: 'Mineral waters and aerated waters, not sweetened', chapter: '22 · Beverages', dd: 0.3, tva: 0.19, sensitivity: 6 },
  { code: '22029900', label: 'Other non-alcoholic beverages', chapter: '22 · Beverages', dd: 0.3, tva: 0.19, sensitivity: 6 },
]
export const TARIFF_BY_CODE: Record<string, TariffLine> = Object.fromEntries(TARIFF.map((t) => [t.code, t]))

/** Rates displayed on the ALCES portal home page ("Taux de change", Commerce extérieur), DZD per unit. */
export const FX: { code: 'EUR' | 'USD' | 'AED' | 'GBP' | 'CNY'; name: string; buy: number; sell: number }[] = [
  { code: 'EUR', name: 'Euro', buy: 150.3344, sell: 150.3783 },
  { code: 'USD', name: 'US dollar', buy: 137.0414, sell: 137.0564 },
  { code: 'AED', name: 'UAE dirham', buy: 37.3095, sell: 37.3186 },
  { code: 'GBP', name: 'Pound sterling', buy: 179.868, sell: 179.9349 },
  { code: 'CNY', name: 'Chinese yuan', buy: 20.5935, sell: 20.5982 },
]
export const FX_BY_CODE = Object.fromEntries(FX.map((f) => [f.code, f])) as Record<(typeof FX)[number]['code'], (typeof FX)[number]>

/** Simulated world prices used to value bulk cargo, USD per tonne. */
export const RAW_PRICE_USD: Record<'RAW-SUG' | 'RAW-OIL', number> = { 'RAW-SUG': 455, 'RAW-OIL': 1_010 }

/** Freight and insurance added to the invoice value to reach the customs (CIF) value. Simulation. */
export const CIF_UPLIFT = 0.06

export type DocType = 'INV' | 'PKL' | 'BL' | 'COO' | 'MAN' | 'DED' | 'BLQ' | 'BAE'

export const DOC_TYPES: Record<DocType, { fr: string; en: string; required: boolean }> = {
  INV: { fr: 'Facture commerciale', en: 'Commercial invoice', required: true },
  PKL: { fr: 'Liste de colisage', en: 'Packing list', required: true },
  BL: { fr: 'Connaissement', en: 'Bill of lading', required: true },
  COO: { fr: 'Certificat d’origine', en: 'Certificate of origin', required: true },
  MAN: { fr: 'Manifeste', en: 'Cargo manifest', required: false },
  DED: { fr: 'Déclaration en détail', en: 'Customs declaration', required: false },
  BLQ: { fr: 'Bulletin de liquidation douanier', en: 'Customs assessment notice', required: false },
  BAE: { fr: 'Bon à enlever', en: 'Release note', required: false },
}
export const SUPPORTING_DOCS: DocType[] = ['INV', 'PKL', 'BL', 'COO']

/** Simulated country risk weights for the risk assessment. Not ALCES criteria, which are not public. */
export const COUNTRY_RISK: Record<string, number> = { BR: 6, AR: 8, RO: 5, ES: 3, IT: 3, FR: 3, TR: 9, CN: 12, AE: 10 }
export const COUNTRIES: Record<string, string> = { BR: 'Brazil', AR: 'Argentina', RO: 'Romania', ES: 'Spain', IT: 'Italy', FR: 'France', TR: 'Türkiye', CN: 'China', AE: 'United Arab Emirates', TN: 'Tunisia', LY: 'Libya', MR: 'Mauritania', SN: 'Senegal' }

/** Parties. NIF numbers are fictional. */
export const IMPORTER = { name: 'Cevital Agro-Industrie SPA', nif: '000006019999931' }
export const DECLARANT = { name: 'NUMILOG · Freight forwarding', role: 'Customs formalities agent (simulated mandate)' }

export const INSPECTORS = ['Inspecteur S. Benali', 'Inspectrice A. Ouali', 'Inspecteur M. Hadj', 'Inspectrice N. Kaci', 'Inspecteur R. Mansouri']

/** Workflow timings in simulated seconds. */
export const CUSTOMS_TIMING = {
  registration: 20 * 60,
  admissibility: 40 * 60,
  risk: 15 * 60,
  documentary: 2 * 3600,
  physical: 4 * 3600,
  payment: 60 * 60,
  release: 20 * 60,
}
