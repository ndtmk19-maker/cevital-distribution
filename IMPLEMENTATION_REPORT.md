# Cevital logistics digital twin: Power BI-inspired analytics, ALCES-inspired customs and NUMILOG integration

Educational project. Not affiliated with Cevital, NUMILOG, Microsoft or the Algerian customs administration (DGD).

## 1. Existing architecture (analysed before changes)

- React 19, Vite, Tailwind CSS 4, Zustand, CesiumJS (3D globe), Three.js (3D warehouse twin). No backend: state persists in `localStorage`.
- One shared operational model, `src/ops/model.ts`, driven by the simulation clock in `src/sim/engine.ts`. ERP (orders), WMS (bins, tasks), TMS (shipments, trucks) and maritime (voyages) all read and write it.
- English and Arabic (RTL) through a DOM translator (`src/i18n`).

No second ERP, WMS, TMS or database was created. Everything new extends that model.

## 2. Research and reverse engineering

| Target | Method | Findings |
| --- | --- | --- |
| ALCES external portal | REA (`rea-agents inspect-web-page` over Chrome DevTools) and same-origin fetches in headless Chromium | Module routes `car` (cargo), `clr` (clearance), `col` and `pay` (collection), `rsm` (risk), `aeo`, `inv`, `lim`, `sur`. Public French locale file (about 16,000 labels): Déclaration en détail, Dépôt de manifeste, Compte d’escale, Constatation d’arrivée, Autoriser le déchargement, Recevabilité, Analyse du risque, Circuit de ciblage (vert, orange, rouge), Visite physique, Compte-rendu de visite, Bulletin de liquidation, Avis de paiement, Quittance, Bon à enlever, Apurement. Exchange-rate panel. Partners shown: WTO, WCO, UNECE, CUPIA. Visual identity: navy header, blue sidebar, star section titles. |
| douane.gov.dz | Browser and HTTP | In maintenance or blocked when consulted; nothing taken from it. |
| numilog.dz | Screenshots, page text | Created 2007 by Cevital; external market since 2014; services including freight forwarding (customs declarations, HS classification, duty calculation); more than 45,000 m² refrigerated storage and 130 reefer trucks; tracking “TMS + SYNCRO”; Renault Trucks Algérie partner; navy #293D94 and cyan #00A9D3; navy truck livery. |
| Power BI documentation | Microsoft Learn (filters pane, drill, interactions, focus mode, matrix, drillthrough, export, bookmarks, themes) | Interaction patterns reproduced in an original implementation. |
| Geography | geoBoundaries ADM0/ADM1 already in the project | Simplified wilaya shapes for the report map (`src/data/mapPaths.ts`). |
| Academic dissertations | Not consulted | No Algerian thesis on Cevital or NUMILOG was retrieved during this work. |

All sources are listed in the Sources dialog (`src/data/sources.ts`).

## 3. Implemented functionality

### NUMILOG as logistics operator (no new system)
- **Operators** (`src/ops/catalog.ts`): NUMILOG, partner carriers, Cevital. Warehouse ownership is separate from warehouse operation: the Béjaïa complex is run by Cevital (an assumption); NUMILOG platforms and CLRs are run by NUMILOG (documented).
- **TMS**: every mission has a responsible operator (NUMILOG) and a carrier (NUMILOG own means or a partner). The assignment logic prefers NUMILOG trucks. The TMS filters by operator and shows the driver, plate, fuel and incidents. The delay injection records an incident.
- **ERP**: each order carries its logistics operator, plus a customs declaration and container where relevant.
- **WMS**: shows owner and operator per site; dock trucks at NUMILOG sites carry the NUMILOG livery.
- **Globe**: NUMILOG trucks use `truck-numilog.glb` and partner carriers use the neutral `truck-partner.glb`, both derived from the existing model texture.
- **NUMILOG workspace**: an operational overview built only from existing records, with links into WMS, TMS, ALCES and BI. It covers the documented platforms, 17 CLRs, transport agencies and the head office.

### ALCES-inspired customs (`src/ops/customs.ts`, `src/modules/customs/AlcesWorkspace.tsx`)
- **Cargo manifests**: lodged when a vessel enters the Mediterranean; arrival registered on arrival; discharge authorised at berth.
- **Detailed declarations**, import (regime 4000) and export (regime 1000), run through these stages:
  - registration
  - admissibility check (blocked if supporting documents are missing)
  - risk assessment, giving a green, orange or red circuit
  - documentary control or physical inspection, with a conform or discrepancy result
  - assessment of customs duty and VAT, with a payment notice
  - payment receipt
  - release note (bon à enlever)
  - hand-over to NUMILOG
  - clearance of the manifest line (apurement) once the WMS has received the goods
- **Screens**:
  - operations center
  - manifests
  - declaration tracking with a workflow stepper
  - declaration form with validation and a live duty estimate
  - document management with specimen previews, submit, validate and reject
  - risk and inspections
  - payments
  - release notes
  - tariff and exchange rates
- **Bulk cargo** discharged at Béjaïa stays bonded (not usable by production) until it is released.
- **Container feeders** (Algiers and Béjaïa) bring imported packaging inputs. After release, each container becomes an ERP import order and a TMS mission: a NUMILOG truck carries it, the WMS puts it away, and production consumes it.
- **Export**: on release, an ERP export order is created. The existing WMS picks the goods and the TMS delivers them to the port.

### Power BI-inspired analytics (`src/modules/bi/`)
- The previous Analytics page was replaced, not duplicated.
- **Pages**: Executive summary, Transport, Warehouse, Distribution, Maritime, Customs, NUMILOG, plus a hidden Wilaya details drill-through page.
- **Interactions**:
  - pages pane and page tabs
  - filters pane, with this-page and all-pages filters
  - date range and tile slicers
  - cross-filtering and highlighting between visuals
  - drill up, drill-down mode and next level (Region › Wilaya)
  - right-click drill-through and “Show on the 3D map”
  - tooltips and focus mode
  - per-visual export data and show as a table
  - matrix with expandable rows
  - filled and bubble map
  - KPI, gauge, funnel, scatter and timeline visuals
  - themes, personal bookmarks, reset to default
  - print or PDF, and CSV export
  - automatic page refresh
- **Data**: the semantic model is rebuilt from the operational model at most once a second, so deliveries, putaways, arrivals and releases update the figures. An hourly snapshot history feeds the trends.

### Traceability
- The trace dialog (top bar) follows any reference (order, shipment, declaration, manifest, bill of lading, container, truck, plate, voyage) across MAR, CUS, ERP, WMS and TMS.
- The end-to-end scenario panel runs the 16-stage scenario and derives each stage from the linked records.

### Languages
English, French and Arabic. French covers the shell, shared vocabulary and the new modules; some older detail strings stay in English when the interface is in French.

## 4. Verified and simulated

| Verified (sourced) | Simulated |
| --- | --- |
| NUMILOG facilities, history, services, cold-chain figures, colours, Renault partnership | Fleet per site, plates, drivers, partner carriers, fuel use |
| ALCES terminology, module structure, exchange rates shown on the portal | Duty and VAT per tariff line (within the Algerian bands), risk scores, timings, office codes, NIF, reference formats |
| Power BI interaction patterns | All figures, prices, costs, orders, vessels and consignments |
| Cevital 2,000 t/h unloading terminal at Béjaïa | Whether NUMILOG handles a given Cevital flow or acts as its declarant |

## 5. Components reused and modified

- **Reused:**
  - ERP allocation and picking, WMS tasks and putaway, TMS planning and assignment, maritime voyages
  - the 3D engine and globe, the warehouse twin
  - OSRM routing (already covers both ports)
- **Modified:**
  - `model.ts` (schema 5)
  - `catalog.ts`, `engine.ts`, `controller.ts`, `twinScene.ts`
  - the TMS, ERP, WMS, Maritime and Overview workspaces
  - store, navigation, i18n, top bar, `App.tsx`
- **Added:**
  - `customs.ts`, `customsData.ts`, `places.ts`, `trace.ts`
  - the ALCES, BI and NUMILOG modules
  - the scenario panel and the trace dialog

## 6. How the systems communicate

Everything runs on one clock and one model.

1. A voyage leaves: the manifest is lodged (CUS).
2. The vessel arrives: arrival is registered and a declaration is lodged.
3. The workflow advances, automatically with autopilot or manually from ALCES.
4. The release note is issued: bulk stock moves to ERP raw stock, or each container becomes an ERP import order and a TMS mission (NUMILOG, nearest truck, 3D truck on the globe).
5. On delivery, WMS putaway runs. When it completes, the manifest line is cleared.
6. The BI dataset rebuilds from the same model.

## 7. Tests performed

- TypeScript check and production build pass.
- **Live end-to-end scenario at 3,600× speed.** All 16 stages completed:
  - red-circuit inspection and release
  - two NUMILOG missions, WMS putaway, manifest cleared
  - customer order delivered by NUMILOG
- **Analytics:** cross-filter (East reduced coverage from 22 to 8 wilayas), drill-through to Batna, visual sizing.
- **ALCES** checked in French; **NUMILOG** checked in Arabic (RTL).
- No console errors were observed.

## 8. Limitations

- No connection to real ALCES, DGD, NUMILOG or Power BI systems.
- douane.gov.dz was unavailable, and the logged-in ALCES screens are not public. Workflow screens are reconstructions from public labels.
- French is partial for older modules.
- The schema change resets locally stored simulation data once.
- The bundle is large; code splitting is not done.

## Presentation Mode (isolated session)

- `src/ops/presentation.ts` directs 11 scenes (network, maritime, ALCES, NUMILOG inbound, production, ERP, WMS, TMS, GPS, distribution channel, Power BI) using the real operations of `src/ops/model.ts` and `src/ops/customs.ts`.
- `enterPresentation()` parks the real model (no persistence, no generator, autopilot, production or random events) and starts a clean session that keeps sites, products, ports, fleet and inventory. `exitPresentation()` restores the real model, vehicles and engine speed.
- Records are created only when their scene starts: vessel `VSL-07`, one manifest/declaration, one NUMILOG inbound mission, one production batch of 8 pallets, one sales order `SO-2600001` for `CUS-1008`, one outbound shipment.
- Each scene stores a snapshot; Previous / Go to / Restart replay from snapshots. Pause freezes both the director and the simulation clock.
- Verified: full automatic run of all 11 scenes; WMS stock 82 → 74 reserved → 74 after pick (no double deduction) → 8 staged; Previous/Restart/Pause; exit restores the real model with no data loss.
