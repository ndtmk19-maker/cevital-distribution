/** Verification vocabulary shared by every record in the application. */
export type Verification = 'official' | 'historical' | 'unverified' | 'unavailable' | 'simulation'

export type Category = 'port' | 'factory' | 'platform' | 'warehouse' | 'store' | 'office'

/** How precise the published location is. Exact site addresses are rarely public. */
export type Precision = 'site' | 'locality' | 'city'

export type SourceType = 'official-company' | 'official-subsidiary' | 'government' | 'open-data' | 'routing-service' | 'vendor-documentation'

export interface Source {
  id: string
  title: string
  publisher: string
  url: string
  type: SourceType
  /** Publication date when the page states one, otherwise null (undated). */
  published: string | null
  /** Date the page was read for this project. */
  accessed: string
}

export interface Fact {
  label: string
  value: string
  unit?: string
  sourceId: string
  status: Verification
  note?: string
}

export interface LocationRecord {
  id: string
  name: string
  category: Category
  /** Short type label shown in lists, e.g. "NUMILOG platform". */
  kind: string
  operator: string
  relationship: string
  ownership: 'cevital-subsidiary' | 'third-party' | 'commercial-partner' | 'independent-distributor'
  coordinates: { latitude: number; longitude: number }
  precision: Precision
  coordinateSourceId: string
  wilayaCode: number
  description: string
  facts: Fact[]
  sourceIds: string[]
  verification: Verification
  verifiedOn: string
  /** Can a simulated truck start or stop here. Offices are excluded. */
  routable: boolean
}

export interface Wilaya {
  code: number
  name: string
  nameAr: string
  capital: string
  latitude: number
  longitude: number
  /** Wilaya created by the 2019 reform; its outline is not in the open boundary dataset. */
  createdIn2019?: boolean
  parentCode?: number
}

export interface Statistic {
  id: string
  label: string
  value: number | null
  display: string
  unit: string
  scope: string
  sourceId: string
  status: Verification
  asOf: string
  note?: string
  group: 'fleet' | 'storage' | 'network' | 'retail' | 'industry' | 'maritime' | 'group'
}
