import { CUSTOMER_BY_ID, PORTS, PRODUCT_BY_SKU, RAW_MATERIALS, SITE_BY_ID, VESSEL_BY_ID, type RawKey } from './catalog'
import {
  CIF_UPLIFT,
  COUNTRY_RISK,
  CUSTOMS_TIMING,
  DECLARANT,
  DOC_TYPES,
  FX_BY_CODE,
  IMPORTER,
  INSPECTORS,
  RAW_PRICE_USD,
  SUPPORTING_DOCS,
  TARIFF_BY_CODE,
  type DocType,
} from './customsData'
import {
  availableAt,
  createExportOrder,
  createImportOrder,
  createOrder,
  getModel,
  isPresentation,
  log,
  pad,
  rand,
  releaseBonded,
  scheduleVoyage,
  touch,
  type CustomsDoc,
  type DeclItem,
  type DeclStatus,
  type Declaration,
  type Manifest,
  type Order,
  type Voyage,
} from './model'
import { placeName } from './places'
import { engine } from '../sim/engine'

const removeVehicle = (id: string) => engine.removeVehicle(id)

/**
 * ALCES-inspired customs workflow, driven by the shared simulation clock.
 *
 * Sequence (terminology from the public ALCES portal): manifest lodged before arrival, arrival
 * registered, discharge authorised, detailed declaration lodged by the declarant, admissibility
 * check, risk assessment with a green, orange or red circuit, documentary control or physical
 * inspection, assessment of duties and taxes with a payment notice, payment receipt, release note
 * (bon à enlever), hand-over to the logistics operator, and clearance of the manifest line once the
 * goods are received. Timings, risk rules and rates are simulated.
 */

const m = () => getModel()
const year = '26'

function ev(d: { events: { at: number; code: string; text: string }[] }, code: string, text: string) {
  d.events.push({ at: m().clock, code, text })
}

function docRef(type: DocType) {
  return `${type}-${year}-${pad(++m().seq.doc, 5)}`
}

export function fxToDzd(value: number, currency: 'USD' | 'EUR') {
  return value * FX_BY_CODE[currency].sell
}

/** Simulated assessment: customs (CIF) value, customs duty, then VAT on value plus duty. */
export function assess(items: DeclItem[], flow: 'import' | 'export') {
  let customsValue = 0
  let dd = 0
  let tva = 0
  for (const it of items) {
    const cv = it.valueDzd * (flow === 'import' ? 1 + CIF_UPLIFT : 1)
    customsValue += cv
    if (flow === 'export') continue
    const line = TARIFF_BY_CODE[it.hs]
    const d = cv * (line?.dd ?? 0.3)
    dd += d
    tva += (cv + d) * (line?.tva ?? 0.19)
  }
  return { customsValue: Math.round(customsValue), dd: Math.round(dd), tva: Math.round(tva), total: Math.round(dd + tva) }
}

/** Simulated risk assessment. ALCES has a risk management module; its criteria are not public. */
function riskAssess(d: Declaration) {
  const factors: string[] = []
  let score = 8 + rand() * 34
  for (const it of d.items) {
    const s = TARIFF_BY_CODE[it.hs]?.sensitivity ?? 20
    score += s
    if (s >= 14) factors.push(`Tariff line ${it.hs} flagged for valuation checks`)
    const c = COUNTRY_RISK[it.origin] ?? 10
    score += c
    if (c >= 8) factors.push(`Origin ${it.origin} weighted ${c}`)
  }
  const missing = d.documents.filter((x) => DOC_TYPES[x.type].required && x.status !== 'submitted' && x.status !== 'validated').length
  if (missing) {
    score += 25
    factors.push(`${missing} supporting document(s) missing`)
  }
  if (d.flow === 'export') score -= 15
  if (d.source === 'user') factors.push('Declaration entered manually')
  score = Math.max(0, Math.min(100, Math.round(score)))
  d.risk = score
  d.circuit = score < 48 ? 'green' : score < 70 ? 'orange' : 'red'
  d.riskFactors = factors.length ? factors : ['No specific risk indicator']
}

function nextDue(d: Declaration, seconds: number) {
  d.nextAt = m().clock + seconds * (0.8 + rand() * 0.4)
}

function supportingDocs(submitted: boolean, at: number): CustomsDoc[] {
  return SUPPORTING_DOCS.map((type) => ({ type, ref: docRef(type), status: submitted ? 'submitted' : 'missing', at }))
}

function decId(office: string) {
  return `DED-${office}-${year}-${pad(++m().seq.dec, 5)}`
}

// ---------------------------------------------------------------- cargo (manifests)

function manifestFor(v: Voyage) {
  return m().manifests.find((x) => x.vesselId === v.vesselId && x.voyage === v.voyage)
}

function containerNo() {
  // ISO 6346 layout (owner code, category U, serial, check digit); fictional owner code.
  return `TFXU${pad(Math.floor(100_000 + rand() * 899_999), 6)}${Math.floor(rand() * 10)}`
}

/** Manifest lodged by the shipping agent when the vessel enters the Mediterranean leg. */
export function customsOnDeparture(v: Voyage, preCleared = false, force = false) {
  if (manifestFor(v)) return
  if (isPresentation() && !force) return
  const p = VESSEL_BY_ID[v.vesselId]
  const office = PORTS[v.port].officeCode
  const id = `MAN-${office}-${year}-${pad(++m().seq.man, 4)}`
  const containers = p.consignment ? p.consignment.map(() => containerNo()) : []
  const man: Manifest = {
    id,
    vesselId: v.vesselId,
    voyage: v.voyage,
    port: v.port,
    escale: `ESC-${office}-${year}-${pad(m().seq.man, 4)}`,
    lodgedAt: m().clock,
    status: 'lodged',
    lines: [
      p.cargo === 'CNT'
        ? {
            bl: `BL-${v.voyage}-01`,
            description: p.consignment!.flat().reduce<string[]>((acc, l) => (acc.includes(PRODUCT_BY_SKU[l.sku].name) ? acc : [...acc, PRODUCT_BY_SKU[l.sku].name]), []).join(', '),
            hs: PRODUCT_BY_SKU[p.consignment![0][0].sku].hs,
            qty: p.consignment!.flat().reduce((a, l) => a + l.pallets, 0),
            unit: 'pallets',
            consignee: IMPORTER.name,
            containers,
          }
        : { bl: `BL-${v.voyage}-01`, description: RAW_MATERIALS[p.cargo].name, hs: p.cargo === 'RAW-SUG' ? '17011400' : '15071000', qty: p.tonnes, unit: 't', consignee: IMPORTER.name, containers: [] },
    ],
    events: [],
  }
  ev(man, 'DEP', `Manifest lodged by the shipping agent before arrival (Dépôt de manifeste). Port call account ${man.escale}.`)
  m().manifests.unshift(man)
  v.manifestId = id
  log('CUS', `${id} manifest lodged for ${p.name} (${v.voyage}), arrival port ${placeName(v.port)}.`, { manifestId: id, vesselId: v.vesselId })
  if (preCleared) {
    man.status = 'discharging'
    man.arrivedAt = v.arrivedAt
    const d = autoDeclaration(v, man)
    if (d) {
      d.status = 'released'
      d.circuit = 'green'
      d.risk = 22
      d.riskFactors = ['No specific risk indicator']
      d.duties = assess(d.items, 'import')
      d.avis = `AVP-${year}-${pad(++m().seq.pay, 5)}`
      d.quittance = `QT-${year}-${pad(m().seq.pay, 5)}`
      d.bae = `BAE-${year}-${pad(m().seq.pay, 5)}`
      d.releasedAt = v.arrivedAt
      for (const doc of d.documents) doc.status = 'validated'
      d.documents.push({ type: 'BAE', ref: d.bae, status: 'validated', at: m().clock })
      ev(d, 'BAE', 'Cleared before the start of the simulation: release note issued.')
    }
  }
}

/** Constatation d'arrivée: arrival registered, declaration lodged by NUMILOG freight forwarding. */
export function customsOnArrival(v: Voyage, declare = true) {
  const man = manifestFor(v)
  if (!man) return
  if (man.arrivedAt) return
  man.status = 'arrived'
  man.arrivedAt = m().clock
  ev(man, 'ARR', `Arrival registered at ${placeName(v.port)} (Constatation d’arrivée).`)
  log('CUS', `${man.id}: arrival of ${VESSEL_BY_ID[v.vesselId].name} registered at ${placeName(v.port)}.`, { manifestId: man.id, vesselId: v.vesselId })
  if (declare) autoDeclaration(v, man)
}

export function customsOnBerth(v: Voyage) {
  const man = manifestFor(v)
  if (!man) return
  man.status = 'discharging'
  ev(man, 'DCH', 'Discharge authorised on arrival (Autoriser le déchargement à l’arrivée).')
}

/** Declaration for a manifest line, unless the user already lodged one. */
export function autoDeclaration(v: Voyage, man: Manifest, docsSubmitted = true) {
  const line = man.lines[0]
  if (line.declarationId) return m().declarations.find((d) => d.id === line.declarationId)
  const p = VESSEL_BY_ID[v.vesselId]
  let items: DeclItem[]
  if (p.cargo === 'CNT') {
    const totals = new Map<string, number>()
    for (const c of p.consignment!) for (const l of c) totals.set(l.sku, (totals.get(l.sku) ?? 0) + l.pallets)
    items = [...totals.entries()].map(([sku, pallets]) => {
      const prod = PRODUCT_BY_SKU[sku]
      const valueDzd = pallets * prod.casesPerPallet * prod.pricePerCase
      return { hs: prod.hs, description: prod.name, origin: p.origin, qty: pallets, unit: 'pallets', currency: 'EUR', valueFx: Math.round(valueDzd / FX_BY_CODE.EUR.sell), valueDzd, sku }
    })
  } else {
    const raw = p.cargo as RawKey
    const usd = p.tonnes * RAW_PRICE_USD[raw]
    items = [{ hs: line.hs, description: RAW_MATERIALS[raw].name, origin: p.origin, qty: p.tonnes, unit: 't', currency: 'USD', valueFx: usd, valueDzd: Math.round(fxToDzd(usd, 'USD')), raw }]
  }
  const d = newDeclaration({
    flow: 'import',
    port: v.port,
    transport: 'maritime',
    vesselId: v.vesselId,
    voyage: v.voyage,
    manifestId: man.id,
    bl: line.bl,
    containers: line.containers,
    items,
    destSite: 'cevital-complex',
    source: 'auto',
    docsSubmitted,
  })
  if (docsSubmitted) lodge(d)
  return d
}

// ---------------------------------------------------------------- declarations

export interface NewDeclaration {
  flow: 'import' | 'export'
  port: string
  transport: 'maritime' | 'road' | 'air'
  vesselId?: string
  voyage?: string
  manifestId?: string
  bl?: string
  containers?: string[]
  items: DeclItem[]
  destSite?: string
  originSite?: string
  country?: string
  source: 'auto' | 'user'
  docsSubmitted: boolean | DocType[]
  party?: string
}

export function newDeclaration(input: NewDeclaration): Declaration {
  const office = PORTS[input.port]?.officeCode ?? 'ALG'
  const now = m().clock
  const docs = supportingDocs(false, now)
  for (const doc of docs) if (input.docsSubmitted === true || (Array.isArray(input.docsSubmitted) && input.docsSubmitted.includes(doc.type))) doc.status = 'submitted'
  // Exports travel without a bill of lading at declaration time; the certificate of origin is optional.
  const documents = input.flow === 'export' ? docs.filter((x) => x.type === 'INV' || x.type === 'PKL' || x.type === 'COO') : docs
  if (input.manifestId) documents.push({ type: 'MAN', ref: input.manifestId, status: 'validated', at: now })
  const d: Declaration = {
    id: decId(office),
    flow: input.flow,
    regime: input.flow === 'import' ? '4000 · Mise à la consommation' : '1000 · Exportation définitive',
    office: PORTS[input.port]?.office ?? input.port,
    port: input.port,
    declarant: DECLARANT.name,
    party: input.party ?? IMPORTER.name,
    partyNif: IMPORTER.nif,
    transport: input.transport,
    vesselId: input.vesselId,
    voyage: input.voyage,
    manifestId: input.manifestId,
    bl: input.bl,
    containers: input.containers ?? [],
    dispatched: 0,
    items: input.items,
    destSite: input.destSite,
    originSite: input.originSite,
    country: input.country,
    documents,
    status: 'draft',
    circuit: null,
    risk: null,
    riskFactors: [],
    duties: null,
    createdAt: now,
    orderIds: [],
    events: [],
    source: input.source,
    sandbox: input.flow === 'import' && input.transport !== 'maritime',
  }
  d.documents.push({ type: 'DED', ref: d.id, status: 'submitted', at: now })
  ev(d, 'CRE', input.source === 'auto' ? `Detailed declaration prepared by ${DECLARANT.name} for ${d.party}.` : 'Detailed declaration entered (Établir la déclaration en détail).')
  m().declarations.unshift(d)
  if (input.manifestId) {
    const man = m().manifests.find((x) => x.id === input.manifestId)
    const line = man?.lines.find((l) => l.bl === input.bl)
    if (line) line.declarationId = d.id
  }
  return d
}

/** Submit (register) a declaration in the simulated ALCES. */
export function lodge(d: Declaration) {
  if (d.status !== 'draft') return
  d.status = 'lodged'
  d.lodgedAt = m().clock
  nextDue(d, CUSTOMS_TIMING.registration)
  ev(d, 'ENR', `Declaration registered at ${d.office}. Regime ${d.regime}.`)
  log('CUS', `${d.id} registered (${d.flow === 'import' ? 'import' : 'export'}, ${d.items.map((i) => i.description).join(', ')}).`, { declarationId: d.id, manifestId: d.manifestId, vesselId: d.vesselId })
  touch(true)
}

export function missingDocs(d: Declaration) {
  return d.documents.filter((x) => DOC_TYPES[x.type].required && (x.status === 'missing' || x.status === 'rejected'))
}

/** Next manual step label for the user interface, or null when nothing can be done now. */
export function nextStep(d: Declaration): string | null {
  switch (d.status) {
    case 'draft':
      return 'Register declaration'
    case 'lodged':
      return 'Run admissibility check'
    case 'checking':
      return missingDocs(d).length ? null : 'Run risk assessment'
    case 'risk':
      return d.circuit === 'green' ? 'Assess duties and taxes' : d.circuit === 'orange' ? 'Start documentary control' : 'Notify physical inspection'
    case 'control':
      return 'Record inspection result'
    case 'liquidated':
      return 'Pay duties and taxes'
    case 'paid':
      return 'Issue release note'
    case 'released':
      return d.flow === 'import' && !d.sandbox ? (releasable(d) ? 'Hand over to NUMILOG' : null) : d.flow === 'export' ? 'Create export order' : null
    default:
      return null
  }
}

/** Advance one workflow step. Used by the autopilot when a step is due, and by the ALCES screens. */
export function advance(id: string, opts: { result?: 'conform' | 'discrepancy' } = {}): boolean {
  const d = m().declarations.find((x) => x.id === id)
  if (!d) return false
  const before = d.status
  step(d, opts)
  if (d.status !== before || before === 'released') touch(true)
  return d.status !== before
}

function step(d: Declaration, opts: { result?: 'conform' | 'discrepancy' }) {
  switch (d.status) {
    case 'draft':
      return lodge(d)
    case 'lodged': {
      d.status = 'checking'
      const missing = missingDocs(d)
      ev(d, 'REC', missing.length ? `Admissibility check (Recevabilité): incomplete file, missing ${missing.map((x) => DOC_TYPES[x.type].en.toLowerCase()).join(', ')}.` : 'Admissibility check (Recevabilité): file complete, declared elements match the attached documents.')
      for (const doc of d.documents) if (doc.status === 'submitted' && DOC_TYPES[doc.type].required) doc.status = 'validated'
      if (missing.length) log('CUS', `${d.id}: file incomplete, waiting for supporting documents.`, { declarationId: d.id })
      return nextDue(d, CUSTOMS_TIMING.admissibility)
    }
    case 'checking': {
      if (missingDocs(d).length) return
      d.status = 'risk'
      riskAssess(d)
      const label = d.circuit === 'green' ? 'green circuit (Couloir vert)' : d.circuit === 'orange' ? 'orange circuit, documentary control' : 'red circuit, physical inspection'
      ev(d, 'RSK', `Risk assessment (Analyse du risque): score ${d.risk}, ${label}.`)
      log('CUS', `${d.id}: ${d.circuit} circuit assigned (risk score ${d.risk}).`, { declarationId: d.id })
      return nextDue(d, CUSTOMS_TIMING.risk)
    }
    case 'risk': {
      if (d.circuit === 'green') return liquidate(d)
      d.status = 'control'
      d.inspection = { agent: INSPECTORS[Math.floor(rand() * INSPECTORS.length)] }
      ev(d, d.circuit === 'red' ? 'VIS' : 'CTD', d.circuit === 'red' ? `Physical inspection notified (Notifier la visite physique). Assigned to ${d.inspection.agent}.` : `Documentary control assigned to ${d.inspection.agent} (Cotation à l’inspecteur).`)
      return nextDue(d, d.circuit === 'red' ? CUSTOMS_TIMING.physical : CUSTOMS_TIMING.documentary)
    }
    case 'control': {
      const result = opts.result ?? (rand() < 0.1 ? 'discrepancy' : 'conform')
      d.inspection = { ...(d.inspection ?? { agent: INSPECTORS[0] }), result, at: m().clock }
      if (result === 'discrepancy' && !d.events.some((e) => e.code === 'ECR')) {
        ev(d, 'ECR', 'Inspection result (Compte-rendu de visite): discrepancy on quantities, declaration amended by the declarant.')
        log('CUS', `${d.id}: inspection found a discrepancy, amended declaration under review.`, { declarationId: d.id })
        return nextDue(d, 3600)
      }
      ev(d, 'CRV', 'Inspection result (Compte-rendu de visite): goods conform to the declaration.')
      return liquidate(d)
    }
    case 'liquidated': {
      d.status = 'paid'
      d.quittance = `QT-${year}-${pad(++m().seq.pay, 5)}`
      ev(d, 'PAY', `Duties and taxes paid by the declarant, receipt ${d.quittance} (Quittance de paiement des droits et taxes).`)
      log('CUS', `${d.id}: duties and taxes paid, receipt ${d.quittance}.`, { declarationId: d.id })
      return nextDue(d, CUSTOMS_TIMING.release)
    }
    case 'paid': {
      d.status = 'released'
      d.releasedAt = m().clock
      d.bae = `BAE-${year}-${pad(++m().seq.pay, 5)}`
      d.documents.push({ type: 'BAE', ref: d.bae, status: 'validated', at: m().clock })
      ev(d, 'BAE', `Release note ${d.bae} issued (Bon à enlever). Goods may leave customs control.`)
      log('CUS', `${d.id}: release note ${d.bae} issued.`, { declarationId: d.id, vesselId: d.vesselId })
      d.nextAt = m().clock
      if (d.flow === 'import' && d.vesselId) {
        const v = m().voyages.find((x) => x.vesselId === d.vesselId && x.voyage === d.voyage)
        if (v) releaseBonded(v)
        if (!d.containers.length) closeIfDone(d)
      }
      return
    }
    case 'released':
      return handOver(d)
    default:
  }
}

function liquidate(d: Declaration) {
  d.status = 'liquidated'
  d.duties = assess(d.items, d.flow)
  d.avis = `AVP-${year}-${pad(++m().seq.pay, 5)}`
  d.documents.push({ type: 'BLQ', ref: `BLQ-${d.id.slice(4)}`, status: 'validated', at: m().clock })
  ev(d, 'LIQ', d.flow === 'import' ? `Duties and taxes assessed (Bulletin de liquidation). Payment notice ${d.avis}.` : `Export assessed, no duties due. Notice ${d.avis}.`)
  nextDue(d, CUSTOMS_TIMING.payment)
}

/** Containers whose discharge is done and that are not yet handed over. */
function releasable(d: Declaration) {
  if (!d.containers.length) return false
  const v = m().voyages.find((x) => x.vesselId === d.vesselId && x.voyage === d.voyage)
  const done = v ? v.cnDone : d.containers.length
  return done > d.dispatched
}

/** Hand-over to the logistics operator: one existing-TMS mission per discharged container. */
function handOver(d: Declaration) {
  if (d.flow === 'export') {
    if (d.orderIds.length) return
    const it = d.items[0]
    const o = createExportOrder({ declarationId: d.id, originSite: d.originSite!, port: d.port, lines: [{ sku: it.sku!, pallets: it.qty }] })
    d.orderIds.push(o.id)
    d.status = 'transferred'
    ev(d, 'TRF', `Export order ${o.id} created in ERP; NUMILOG to deliver the goods to ${placeName(d.port)}.`)
    return
  }
  if (d.sandbox || !releasable(d)) return
  const v = m().voyages.find((x) => x.vesselId === d.vesselId && x.voyage === d.voyage)
  const profile = VESSEL_BY_ID[d.vesselId!]
  const done = v ? v.cnDone : d.containers.length
  while (d.dispatched < done) {
    const i = d.dispatched
    const lines = profile.consignment ? profile.consignment[i] : [{ sku: d.items[0].sku!, pallets: d.items[0].qty }]
    const value = lines.reduce((a, l) => a + l.pallets * PRODUCT_BY_SKU[l.sku].casesPerPallet * PRODUCT_BY_SKU[l.sku].pricePerCase, 0)
    const o = createImportOrder({ declarationId: d.id, port: d.port, destSite: d.destSite ?? 'cevital-complex', lines, container: d.containers[i], valueDzd: value })
    d.orderIds.push(o.id)
    d.dispatched++
    ev(d, 'TRF', `Container ${d.containers[i]} handed over to NUMILOG: order ${o.id}, mission ${o.shipmentId}.`)
  }
  if (d.dispatched >= d.containers.length) d.status = 'transferred'
  const man = m().manifests.find((x) => x.id === d.manifestId)
  if (man && v && v.status === 'completed') man.status = 'discharged'
}

function closeIfDone(d: Declaration) {
  const man = m().manifests.find((x) => x.id === d.manifestId)
  if (d.containers.length) {
    const orders = m().orders.filter((o) => d.orderIds.includes(o.id))
    if (orders.length < d.containers.length) return
    const pending = orders.some((o) => o.status !== 'delivered' || m().tasks.some((t) => t.ref === o.id && t.kind === 'putaway' && t.status !== 'done'))
    if (pending) return
  } else {
    const v = m().voyages.find((x) => x.vesselId === d.vesselId && x.voyage === d.voyage)
    if (v && v.status !== 'completed') return
  }
  d.status = 'closed'
  d.closedAt = m().clock
  ev(d, 'APU', d.containers.length ? 'Goods received at destination warehouse; manifest line cleared (Apurement).' : 'Discharge complete and stock released; manifest line cleared (Apurement).')
  if (man) {
    man.status = 'apured'
    ev(man, 'APU', `Line ${d.bl} cleared by declaration ${d.id}.`)
  }
  log('CUS', `${d.id} closed: manifest ${d.manifestId ?? ''} line cleared.`, { declarationId: d.id, manifestId: d.manifestId })
}

/** WMS putaway complete for an import order. */
export function customsOnImportReceived(o: Order) {
  const d = m().declarations.find((x) => x.id === o.declarationId)
  if (!d) return
  ev(d, 'RCV', `${o.id} received at ${SITE_BY_ID[o.destNode]?.name ?? o.destNode}; WMS putaway complete.`)
  if (d.status === 'transferred') closeIfDone(d)
  scenarioCheck()
}

export function customsOnExportDelivered(o: Order) {
  const d = m().declarations.find((x) => x.id === o.declarationId)
  if (!d) return
  d.status = 'closed'
  d.closedAt = m().clock
  ev(d, 'EMB', `Goods delivered to ${placeName(d.port)} and loaded on board (simulated). Export cleared.`)
  log('CUS', `${d.id}: export goods loaded at ${placeName(d.port)}.`, { declarationId: d.id, orderId: o.id })
}

export function isVoyageReleased(v: Voyage) {
  const man = m().manifests.find((x) => x.vesselId === v.vesselId && x.voyage === v.voyage)
  const id = man?.lines[0].declarationId
  const d = id ? m().declarations.find((x) => x.id === id) : undefined
  return Boolean(d && ['released', 'transferred', 'closed'].includes(d.status))
}

/** Called on every simulation step. With autopilot off, users advance declarations from ALCES. */
export function runCustoms() {
  const model = m()
  const auto = model.settings.autopilot
  for (const d of model.declarations) {
    if (d.status === 'closed' || d.status === 'rejected' || d.status === 'draft') continue
    if (d.status === 'released' && d.flow === 'import' && !d.containers.length) {
      closeIfDone(d)
      continue
    }
    if (d.status === 'transferred') {
      if (d.flow === 'import' && d.dispatched < d.containers.length && auto) handOver(d)
      continue
    }
    if (!auto || model.clock < (d.nextAt ?? 0)) continue
    step(d, {})
  }
  if (model.scenario && !model.scenario.finishedAt) scenarioCheck()
}

// ---------------------------------------------------------------- user actions

export function submitDocument(declarationId: string, type: DocType) {
  const d = m().declarations.find((x) => x.id === declarationId)
  const doc = d?.documents.find((x) => x.type === type)
  if (!d || !doc) return
  doc.status = 'submitted'
  doc.at = m().clock
  ev(d, 'DOC', `${DOC_TYPES[type].en} ${doc.ref} attached (Dépôt de documents).`)
  touch(true)
}

export function reviewDocument(declarationId: string, type: DocType, ok: boolean) {
  const d = m().declarations.find((x) => x.id === declarationId)
  const doc = d?.documents.find((x) => x.type === type)
  if (!d || !doc || doc.status === 'missing') return
  doc.status = ok ? 'validated' : 'rejected'
  doc.at = m().clock
  ev(d, ok ? 'DVA' : 'DRJ', `${DOC_TYPES[type].en} ${doc.ref} ${ok ? 'validated' : 'rejected, a corrected copy is required'}.`)
  touch(true)
}

export function rejectDeclaration(id: string) {
  const d = m().declarations.find((x) => x.id === id)
  if (!d || ['released', 'transferred', 'closed'].includes(d.status)) return
  d.status = 'rejected'
  ev(d, 'REJ', 'Declaration withdrawn.')
  const man = m().manifests.find((x) => x.id === d.manifestId)
  const line = man?.lines.find((l) => l.declarationId === d.id)
  if (line) line.declarationId = undefined
  log('CUS', `${d.id} withdrawn.`, { declarationId: d.id })
  touch(true)
}

export interface DeclarationForm {
  flow: 'import' | 'export'
  manifestId: string
  bl: string
  sku: string
  hs: string
  description: string
  qty: number
  origin: string
  currency: 'USD' | 'EUR'
  value: number
  transport: 'maritime' | 'road' | 'air'
  port: string
  destSite: string
  originSite: string
  country: string
  docs: DocType[]
}

/** Field level validation for the declaration form. Returns messages keyed by field. */
export function validateForm(f: DeclarationForm): Record<string, string> {
  const e: Record<string, string> = {}
  if (!/^\d{8}$/.test(f.hs)) e.hs = 'Tariff code must have 8 digits.'
  else if (!TARIFF_BY_CODE[f.hs]) e.hs = 'Tariff code not found in the simulated tariff.'
  if (!f.description.trim()) e.description = 'Product description is required.'
  if (!(f.qty > 0)) e.qty = 'Quantity must be greater than zero.'
  if (!(f.value > 0)) e.value = 'Commercial value must be greater than zero.'
  if (!PORTS[f.port]) e.port = 'Choose a port with a customs office.'
  if (f.flow === 'import') {
    if (!f.origin) e.origin = 'Country of origin is required.'
    if (f.transport === 'maritime') {
      const man = m().manifests.find((x) => x.id === f.manifestId)
      const line = man?.lines.find((l) => l.bl === f.bl)
      if (!line) e.bl = 'Select a manifest line (bill of lading).'
      else if (line.declarationId) e.bl = `Line already declared by ${line.declarationId}.`
      else if (f.qty > line.qty) e.qty = `Manifest line carries ${line.qty} ${line.unit}.`
      if (!SITE_BY_ID[f.destSite]) e.destSite = 'Choose the destination warehouse.'
    }
  } else {
    if (!SITE_BY_ID[f.originSite]) e.originSite = 'Choose the shipping warehouse.'
    else if (!PRODUCT_BY_SKU[f.sku] || PRODUCT_BY_SKU[f.sku].input) e.sku = 'Choose a finished product.'
    else if (availableAt(f.originSite, f.sku) < f.qty) e.qty = `Only ${availableAt(f.originSite, f.sku)} pallets available at ${SITE_BY_ID[f.originSite].code}.`
    if (!f.country) e.country = 'Destination country is required.'
  }
  return e
}

export function createFromForm(f: DeclarationForm, submit: boolean): Declaration {
  const man = m().manifests.find((x) => x.id === f.manifestId)
  const line = man?.lines.find((l) => l.bl === f.bl)
  const maritimeImport = f.flow === 'import' && f.transport === 'maritime' && line
  const unit = maritimeImport ? line.unit : 'pallets'
  const raw = maritimeImport && unit === 't' ? (VESSEL_BY_ID[man!.vesselId].cargo as RawKey) : undefined
  const d = newDeclaration({
    flow: f.flow,
    port: f.port,
    transport: f.transport,
    vesselId: maritimeImport ? man!.vesselId : undefined,
    voyage: maritimeImport ? man!.voyage : undefined,
    manifestId: maritimeImport ? man!.id : undefined,
    bl: maritimeImport ? line.bl : undefined,
    containers: maritimeImport ? line.containers : [],
    items: [{ hs: f.hs, description: f.description.trim(), origin: f.flow === 'import' ? f.origin : 'DZ', qty: f.qty, unit, currency: f.currency, valueFx: f.value, valueDzd: Math.round(fxToDzd(f.value, f.currency)), sku: raw ? undefined : f.sku || undefined, raw }],
    destSite: f.flow === 'import' ? f.destSite : undefined,
    originSite: f.flow === 'export' ? f.originSite : undefined,
    country: f.flow === 'export' ? f.country : undefined,
    source: 'user',
    docsSubmitted: f.docs,
  })
  if (submit) lodge(d)
  else log('CUS', `${d.id} saved as draft.`, { declarationId: d.id })
  touch(true)
  return d
}

// ---------------------------------------------------------------- end-to-end scenario

/**
 * Start the guided scenario: a container feeder close to Algiers, customs clearance, NUMILOG
 * transport to the Béjaïa complex, WMS receipt, then a customer order distributed by NUMILOG.
 */
export function startEndToEnd(customerId = 'CUS-1013') {
  const model = m()
  if (model.scenario && !model.scenario.finishedAt) return model.scenario
  const vesselId = 'VSL-05'
  const busy = model.voyages.find((v) => v.vesselId === vesselId && ['anchored', 'discharging'].includes(v.status))
  if (busy) return null
  // Reuse a voyage already at sea (keeps its manifest); otherwise release the next one close to port.
  let v = model.voyages.find((x) => x.vesselId === vesselId && x.status === 'at-sea')
  if (v) {
    v.progress = Math.max(v.progress, v.distance * 0.965)
    removeVehicle(vesselId)
  } else {
    v = scheduleVoyage(vesselId, model.clock, 'at-sea', 0.965)
  }
  model.scenario = { id: `E2E-${year}-${pad(++model.seq.e2e, 3)}`, startedAt: model.clock, vesselId, voyage: v.voyage, customerId }
  log('MAR', `Scenario ${model.scenario.id}: ${VESSEL_BY_ID[vesselId].name} (${v.voyage}) approaching ${placeName(v.port)}.`, { vesselId })
  touch(true)
  return model.scenario
}

export function scenarioRecords() {
  const model = m()
  const sc = model.scenario
  if (!sc) return null
  const voyage = model.voyages.find((v) => v.vesselId === sc.vesselId && v.voyage === sc.voyage)
  const manifest = model.manifests.find((x) => x.vesselId === sc.vesselId && x.voyage === sc.voyage)
  const declaration = manifest?.lines[0].declarationId ? model.declarations.find((d) => d.id === manifest.lines[0].declarationId) : undefined
  const imports = declaration ? model.orders.filter((o) => declaration.orderIds.includes(o.id)) : []
  const shipments = model.shipments.filter((s) => imports.some((o) => o.shipmentId === s.id))
  const sales = sc.salesOrderId ? model.orders.find((o) => o.id === sc.salesOrderId) : undefined
  const salesShipment = sales?.shipmentId ? model.shipments.find((s) => s.id === sales.shipmentId) : undefined
  return { sc, voyage, manifest, declaration, imports, shipments, sales, salesShipment }
}

function scenarioCheck() {
  const r = scenarioRecords()
  if (!r) return
  const { sc, declaration, imports, sales } = r
  if (!sc.salesOrderId && declaration?.status === 'closed' && imports.length) {
    // Step 11 onwards: the existing ERP takes a customer order and NUMILOG distributes it.
    const customer = CUSTOMER_BY_ID[sc.customerId]
    const o = createOrder({ customerId: customer.id, lines: [{ sku: 'OIL-ELIO5', pallets: 6 }, { sku: 'WTR-LKH', pallets: 6 }], priority: 'urgent' })
    sc.salesOrderId = o.id
    log('ERP', `Scenario ${sc.id}: customer order ${o.id} for ${customer.name} registered after the imported inputs reached stock.`, { orderId: o.id })
  }
  if (sales?.status === 'delivered' && !sc.finishedAt) {
    sc.finishedAt = m().clock
    log('ERP', `Scenario ${sc.id} complete: ${sales.id} delivered to ${CUSTOMER_BY_ID[sc.customerId].city}.`, { orderId: sales.id })
  }
}

export const DECL_STATUS: Record<DeclStatus, { label: string; fr: string; color: string }> = {
  draft: { label: 'Draft', fr: 'Brouillon', color: '#8B9098' },
  lodged: { label: 'Registered', fr: 'Enregistrée', color: '#8FB3FF' },
  checking: { label: 'Admissibility check', fr: 'Recevabilité', color: '#6FA3E0' },
  risk: { label: 'Risk assessment', fr: 'Analyse du risque', color: '#A07CF2' },
  control: { label: 'Under control', fr: 'Contrôle / visite', color: '#E6A23C' },
  liquidated: { label: 'Duties assessed', fr: 'Liquidée', color: '#D8B04A' },
  paid: { label: 'Paid', fr: 'Quittancée', color: '#38C6D9' },
  released: { label: 'Released (BAE)', fr: 'Bon à enlever', color: '#46B565' },
  transferred: { label: 'Handed to operator', fr: 'Remise à l’opérateur', color: '#2F8F5B' },
  closed: { label: 'Cleared', fr: 'Apurée', color: '#7FA88C' },
  rejected: { label: 'Withdrawn', fr: 'Retirée', color: '#E07A5F' },
}

export const CIRCUIT: Record<'green' | 'orange' | 'red', { label: string; fr: string; color: string }> = {
  green: { label: 'Green', fr: 'Vert', color: '#2EA043' },
  orange: { label: 'Orange', fr: 'Orange', color: '#E8912D' },
  red: { label: 'Red', fr: 'Rouge', color: '#D64550' },
}

export const WORKFLOW: { status: DeclStatus[]; label: string; fr: string }[] = [
  { status: ['draft', 'lodged'], label: 'Registered', fr: 'Enregistrement' },
  { status: ['checking'], label: 'Admissibility', fr: 'Recevabilité' },
  { status: ['risk'], label: 'Risk and circuit', fr: 'Circuit de ciblage' },
  { status: ['control'], label: 'Control', fr: 'Contrôle' },
  { status: ['liquidated'], label: 'Assessment', fr: 'Liquidation' },
  { status: ['paid'], label: 'Payment', fr: 'Quittance' },
  { status: ['released'], label: 'Release', fr: 'Bon à enlever' },
  { status: ['transferred'], label: 'Hand-over', fr: 'Remise' },
  { status: ['closed'], label: 'Cleared', fr: 'Apurement' },
]
