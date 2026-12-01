import type { Source } from './types'

const ACCESSED = '2026-11-14'

export const SOURCES: Source[] = [
  { id: 'cevital-numilog', title: 'NUMILOG (subsidiary page)', publisher: 'Cevital Group', url: 'https://www.cevital.com/numilog/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-numidis', title: 'Numidis, UNO retail chain', publisher: 'Cevital Group', url: 'https://www.cevital.com/numidis/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-agro-intro', title: 'Agro-Industrie et Distribution', publisher: 'Cevital Group', url: 'https://www.cevital.com/intro-agro-industrie-et-distribution/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-agro', title: 'Cevital Agro-Industrie', publisher: 'Cevital Group', url: 'https://www.cevital.com/cevital-agro-industrie/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-nolis', title: 'Nolis, maritime transport', publisher: 'Cevital Group', url: 'https://www.cevital.com/nolis/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-history', title: "L'histoire du groupe", publisher: 'Cevital Group', url: 'https://www.cevital.com/lhistoire-du-groupe/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-keyfigures', title: 'Chiffres clés', publisher: 'Cevital Group', url: 'https://www.cevital.com/chiffres-clefs/', type: 'official-company', published: null, accessed: ACCESSED },
  { id: 'cevital-uno-delivery', title: 'UNO lance la livraison à domicile', publisher: 'Cevital Group', url: 'https://www.cevital.com/uno-lance-la-livraison-a-domicile/', type: 'official-company', published: '2020-04-12', accessed: ACCESSED },
  { id: 'numilog-network', title: 'Implantation Numilog (site navigation)', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/', type: 'official-subsidiary', published: null, accessed: ACCESSED },
  { id: 'numilog-bouira', title: 'Plateforme de Bouira', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/plateforme-de-bouira/', type: 'official-subsidiary', published: null, accessed: ACCESSED },
  { id: 'numilog-hassi-ameur', title: 'Plateforme Hassi Ameur', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/plateforme-hassi-ameur/', type: 'official-subsidiary', published: null, accessed: ACCESSED },
  { id: 'numilog-clr', title: 'CLR, Centres Logistiques Régionaux', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/centre-logistique-regional/', type: 'official-subsidiary', published: null, accessed: ACCESSED },
  { id: 'numilog-cold', title: 'Chaîne du froid', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/chaine-du-froid/', type: 'official-subsidiary', published: null, accessed: ACCESSED },
  { id: 'numilog-about', title: 'À propos', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/a-propos/', type: 'official-subsidiary', published: null, accessed: ACCESSED },
  { id: 'numilog-bouira-cold', title: 'Chambres froides négatives de Bouira, préparation au lancement', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/chambres-froides-negatives-de-bouira-preparation-au-lancement/', type: 'official-subsidiary', published: '2025-12-01', accessed: ACCESSED },
  { id: 'osm', title: 'OpenStreetMap / Nominatim geocoding', publisher: 'OpenStreetMap contributors (ODbL)', url: 'https://www.openstreetmap.org/', type: 'open-data', published: null, accessed: ACCESSED },
  { id: 'geoboundaries', title: 'geoBoundaries DZA ADM0 and ADM1 (2017 boundaries)', publisher: 'William & Mary geoLab (ODbL)', url: 'https://www.geoboundaries.org/', type: 'open-data', published: '2023-01-19', accessed: ACCESSED },
  { id: 'osrm', title: 'OSRM driving routes on OpenStreetMap roads', publisher: 'Project OSRM', url: 'https://project-osrm.org/', type: 'routing-service', published: null, accessed: ACCESSED },
  { id: 'joradp-19-12', title: "Loi n° 19-12 du 11 décembre 2019 relative à l'organisation territoriale du pays", publisher: "Journal officiel de la République algérienne", url: 'https://www.joradp.dz/', type: 'government', published: '2019-12-11', accessed: ACCESSED },
  { id: 'numilog-transport', title: 'Notre solution transport', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/notre-solution-transport/', type: 'official-subsidiary', published: null, accessed: '2026-12-01' },
  { id: 'numilog-logistique', title: 'Notre solution logistique', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/notre-solution-logistique/', type: 'official-subsidiary', published: null, accessed: '2026-12-01' },
  { id: 'numilog-freight', title: 'Freight Forwarding', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/freight-forwarding/', type: 'official-subsidiary', published: null, accessed: '2026-12-01' },
  { id: 'numilog-renault', title: 'Renault Trucks Algérie, Convention Clients Grands Comptes 2025', publisher: 'NUMILOG SPA', url: 'https://numilog.dz/renault-trucks-algerie-convention-clients-grands-comptes-2025/', type: 'official-subsidiary', published: '2025-10-06', accessed: '2026-12-01' },
  { id: 'alces-portal', title: 'ALCES External Portal (home page, menus, exchange rates)', publisher: 'Direction Générale des Douanes', url: 'https://alces.douane.gov.dz/', type: 'government', published: null, accessed: '2026-12-01' },
  { id: 'alces-locale', title: 'ALCES portal interface labels, French locale file', publisher: 'Direction Générale des Douanes', url: 'https://alces.douane.gov.dz/assets/i18n/locale-fr-FR.json', type: 'government', published: null, accessed: '2026-12-01' },
  { id: 'douane-dz', title: 'Direction Générale des Douanes (site in maintenance when consulted)', publisher: 'Direction Générale des Douanes', url: 'https://www.douane.gov.dz/', type: 'government', published: null, accessed: '2026-12-01' },
  { id: 'pbi-product', title: 'Power BI product page', publisher: 'Microsoft', url: 'https://www.microsoft.com/en-us/power-platform/products/power-bi', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-filters', title: 'Filters pane in reports', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/consumer/end-user-report-filter', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-drill', title: 'Drill mode in a visual', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/consumer/end-user-drill', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-interactions', title: 'Change how visuals interact (cross-filter and cross-highlight)', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/create-reports/service-reports-visual-interactions', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-focus', title: 'Focus mode and spotlight', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/consumer/end-user-focus', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-matrix', title: 'Matrix visuals', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/visuals/power-bi-visualization-matrix-visual', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-drillthrough', title: 'Drillthrough', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-drillthrough', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-export', title: 'Export data from visuals', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/consumer/end-user-export', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-bookmarks', title: 'Bookmarks', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/consumer/end-user-bookmarks', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
  { id: 'pbi-themes', title: 'Report themes', publisher: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-report-themes', type: 'vendor-documentation', published: null, accessed: '2026-12-01' },
]

export const SOURCE_BY_ID: Record<string, Source> = Object.fromEntries(SOURCES.map((source) => [source.id, source]))
