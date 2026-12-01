# Cevital Distribution Simulator

An interactive 3D logistics command centre for a university presentation on Cevital Group's distribution channels in Algeria. It combines a CesiumJS globe, the publicly documented Cevital, NUMILOG and Numidis (UNO) network, 58 wilaya dashboards and an educational truck simulation on real Algerian roads.

> Educational simulation. Vehicles, cargo, speeds, timings and routes are simulated. The app is **not** connected to NUMILOG's GPS or fleet systems (`isRealFleetTracking: false` on every vehicle).

## Run locally

```bash
pnpm install
pnpm dev        # http://localhost:5173 (or $PORT)
pnpm build      # production build in dist/, Cesium assets copied to dist/cesium
pnpm preview
```

`dist/` is a static site; deploy it to any static host (Netlify, Vercel, GitHub Pages, S3). Set `FIGMA_PUBLIC_URL` or Vite `base` if it is served from a sub path.

## External services and keys

| Service | Needed for | How to configure |
|---|---|---|
| Google Maps Platform, Map Tiles API | Photorealistic 3D Tiles | `VITE_GOOGLE_MAPS_API_KEY` at build time, or paste the key in **Settings**. Restrict the key to your domain. |
| Cesium ion (optional) | Cesium World Terrain, Bing imagery | `VITE_CESIUM_ION_TOKEN`, or paste in **Settings**. |
| Esri World Imagery | Satellite imagery without any key | No key. Attribution shown on screen. |
| OSRM public demo | Live alternative routes in manual mode | No key. Can be disabled in Settings. |

Fallback chain, so the globe is never blank: Google 3D Tiles → satellite imagery (Bing via ion or Esri) → bundled Natural Earth imagery (offline). Terrain: Cesium World Terrain → smooth ellipsoid. Repeated tile errors switch to the offline layer automatically and show a notice. Google Photorealistic coverage in Algeria is mostly low detail; the app does not assume city level 3D meshes exist.

## Architecture

- **React 19 + Vite + Tailwind v4** for the interface; **zustand** stores (`src/store.ts` UI state, `useSim` simulation snapshot).
- **CesiumJS 1.147** (`src/globe/controller.ts`): viewer, imagery and terrain chain, markers, wilaya boundaries, route rendering, 3D truck (glTF), picking, camera flights and tracking. `src/globe/GlobeView.tsx` bridges stores and the globe.
- **Simulation engine** (`src/sim/engine.ts`): one time based engine shared by automatic, manual and guided modes. Vehicles advance along road polylines by distance at an assumed speed × the simulation multiplier; heading is derived from the geometry; React receives throttled snapshots while Cesium reads positions every frame.
- **Routing** (`src/sim/routing.ts`): 178 OSRM routes precomputed on OpenStreetMap roads (`src/data/roads.json`, lazy loaded), live OSRM with alternatives, then a clearly labelled straight line reference.
- **Data** (`src/data/`): `sources.ts`, `locations.ts`, `wilayas.ts`, `stats.ts`, all typed in `types.ts` with a verification status: official, historical, unverified, unavailable or simulation.

## Data methodology

- Sites come only from cevital.com, numilog.dz and Numidis pages (read 14 Nov 2026). One OpenStreetMap only site (El Kseur unit) is flagged unverified.
- Coordinates come from OpenStreetMap. Most official pages give only a city, so precision (site, locality or city) is shown for every marker; no street address was guessed.
- Missing figures read "Not publicly documented", never zero. National totals (800 trucks, 150,000 pallet positions) are never split across wilayas.
- Undated official pages are marked **historical**. Conflicts between official sources (NUMILOG founding year 2007, 2008 or 2012; 3 vs 4 Algerian platforms; head office address) are shown in Sources → data health.
- Wilaya boundaries: geoBoundaries ADM1 (2017, 48 units). The 10 wilayas created in 2019 show their former parent outline with a note.

## Ideas adopted from the reference sites

| Reference | Idea | Where in the app |
|---|---|---|
| WareTrack 3D (GitHub) | Glass control tower UI, live vehicles, detail panels, focus and follow camera, deep links, `/` search, Esc to close | Info panel, Track camera, `?select=`, `?wilaya=`, `?scenario=`, `?present=1`, keyboard shortcuts |
| MapVisualizer | Data Health and Location Doctor, routing through ports with sea legs, scenario comparison | Sources and data health modal, coordinate precision labels, sea approach leg, scenario comparison in Distribution routes |
| SCM Labs | Real time supply chain simulation and what if disruptions | Simulation engine, "Inject 2 h delay" disruption, event log, KPIs |
| VizChain | Multi tier supply chain flow next to a 3D globe | Supply chain flow tiers in Overview, highlighted as the lead truck moves |
| Nityo Prototype Studio | Working prototype on clearly labelled data, guided "watch it play" demo, reset anytime | Presentation mode, simulation badges, Reset and Restart, history |


## Integrated logistics ecosystem (ERP, WMS, TMS, maritime)

The control center (top navigation, keys 1 to 7) adds seven modules on top of the existing globe, trucks and ship:

| Module | What it does | Interface patterns it draws on |
|---|---|---|
| Overview | National KPIs, module launchers, order to delivery tracer, live event stream over the globe | Control tower |
| ERP | Home gadgets, orders (search, status chips, record with Lines, Document flow, History and an actions and links panel), products, stock by site, stock movements, customers, reports with CSV export | Sage X3 style function menu, landing page gadgets, selection list plus record view |
| WMS | 3D digital twin per site (racks, bins, pallets, cold room, forklifts executing real tasks, trucks at dock doors, Béjaïa silos), warehouse monitor tree, inbound and putaway, outbound and picking, tasks, bins, stock, resources | SAP EWM style warehouse monitor, warehouse tasks, storage bins, graphical layout |
| TMS | Workbench over the map: KPIs, shipments, fleet, planning with truck recommendations and freight cost, delivery history, shipment detail with stops and tracking events | Oracle OTM style workbench with map, shipment and fleet panes |
| Maritime | Vessels on illustrative Mediterranean lanes, berth queue at Béjaïa, discharge at the official 2,000 t/h rate into silos | Port and voyage monitoring |
| Network | The original sourced map, scenarios and presentation mode, unchanged | |
| Analytics | Throughput, status, utilisation, fleet, lead time, freight cost, destinations, inbound tonnage | |

The vendor documentation portals render in the browser and could not be fetched here, so the patterns follow publicly known product structures; no vendor code, branding or assets are used.

### One shared data model

`src/ops/model.ts` holds orders, bins, warehouse tasks, staging, shipments, trucks, voyages, raw stock and events. It is driven by the existing simulation engine clock (`engine.onTick`) and persisted to localStorage (`cevital-ops-v4`). On first load it seeds 9 sites, 32 trucks, 22 customers and 9 products, then simulates 30 hours so every module starts with a coherent history.

End to end flow: ERP order → WMS allocation (nearest site with stock, FIFO bins, pick tasks) → forklifts pick → packing → TMS shipment planned → truck assigned (positioning if needed) → loading at a dock door → the existing engine moves the 3D truck on precomputed OSRM roads → delivery updates ERP (on time or late) → truck returns. Transfers replenish platforms from Béjaïa and are put away on arrival. Vessels discharge into silos; production at the complex turns raw stock into pallets that are put away.

Selecting an order, truck, shipment, site, product, vessel or customer keeps the related context (`useApp().ctx`) so the next module opens on the same records. Deep links: `?module=wms`, `?order=SO-2600012`, `?shipment=SH-2600010`.

### What is real and what is simulated

Real and sourced: site names and cities, NUMILOG capacities shown as references, the 2,000 t/h unloading rate, Nolis charter volume, brand names. Simulated: every customer except the UNO Sétif store, all orders, stock levels, prices, pack sizes, trucks (a sample of 32, not NUMILOG's 800), vessels, routes, timings, costs and the 3D warehouse layouts (scaled sections, not real floor plans). Nothing here implies that Cevital uses Sage X3, SAP EWM, Oracle OTM or any other product.

## Arabic and branding

- **Arabic (العربية), right to left.** The language button in the top bar, intro and presentation switches the whole interface. `src/i18n/ar.ts` holds the English to Arabic dictionary plus patterns for every generated message (ERP, WMS, TMS, maritime and Network events, toasts, units, times). `src/i18n/index.ts` translates rendered text and attributes in place while Arabic is active and sets `dir="rtl"`; switching back remounts the interface so English returns untouched. Globe labels and 3D warehouse signs are drawn on canvas so Arabic letters join correctly. Font: IBM Plex Sans Arabic. The choice is saved in the browser.
- **Cevital logo.** Supplied by the project owner, in `public/brand/` (transparent PNGs) and used in the top bar, intro, presentation and favicon.
- **Cevital trucks.** `public/models/truck-cevital.glb` is the Cesium sample truck with a repainted texture: the Cevital oval logo and yellow and blue stripes on both cargo box sides, the Y logo on the back and roof. Trucks at the dock doors of the 3D warehouse carry the same livery.

## Keyboard

1 to 7 switch modules · Space run or pause the shared clock · N or → next presentation stage · `/` search · Esc close · P presentation · F fullscreen · H Algeria view · T camera tracking.

## Licences and attribution

Truck model: CesiumMilkTruck sample (Cesium, CC BY 4.0). Boundaries: geoBoundaries (ODbL). Roads and geocoding: OpenStreetMap contributors (ODbL) via OSRM and Nominatim. Imagery credits are displayed by Cesium at the bottom right.
