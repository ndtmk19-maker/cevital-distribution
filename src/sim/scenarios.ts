import type { VehicleType } from './vehicles'

export interface ScenarioLeg {
  from: string
  to: string
  mode: 'road' | 'sea'
  /** Presenter caption shown while travelling. */
  caption: string
  /** Caption shown on arrival. */
  arrival: string
}

export interface ScenarioVehicle {
  id: string
  type: VehicleType
  legs: ScenarioLeg[]
  cargo: string
}

export interface Scenario {
  id: string
  title: string
  summary: string
  /** Every scenario is an educational simulation. */
  dataType: 'simulation'
  vehicles: ScenarioVehicle[]
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'guided',
    title: 'From the quay to the shelf',
    summary: 'Sea arrival in Béjaïa, production, national storage in Bouira, regional platform in Sétif, then the UNO hypermarket.',
    dataType: 'simulation',
    vehicles: [
      {
        id: 'SIM-01',
        type: 'semi',
        cargo: 'Refined sugar and table oil, palletised (illustrative)',
        legs: [
          {
            from: 'sea',
            to: 'port-bejaia',
            mode: 'sea',
            caption: 'A chartered bulk carrier approaches Béjaïa. Nolis, Cevital’s shipping arm, charters more than 100 vessels a year.',
            arrival: 'Raw materials are discharged at Cevital’s own terminal inside the port, rated at 2,000 tonnes per hour.',
          },
          {
            from: 'port-bejaia',
            to: 'cevital-complex',
            mode: 'road',
            caption: 'Transfer from the quay to the agro-industrial complex on the Nouveau quai.',
            arrival: 'Production: two sugar refineries (2 Mt per year) and Africa’s largest oil refinery (570,000 t per year), according to Cevital.',
          },
          {
            from: 'cevital-complex',
            to: 'plat-bouira',
            mode: 'road',
            caption: 'Finished goods leave Béjaïa by road through the Soummam valley towards NUMILOG’s Bouira platform.',
            arrival: 'Storage: Bouira offers 62,793 storage locations in 15 dry or refrigerated cells.',
          },
          {
            from: 'plat-bouira',
            to: 'plat-setif',
            mode: 'road',
            caption: 'Regional replenishment east along the motorway to the Sétif platform. Route chosen for illustration.',
            arrival: 'Regional distribution: Sétif hosts a NUMILOG platform, a regional centre and a transport agency.',
          },
          {
            from: 'plat-setif',
            to: 'uno-setif',
            mode: 'road',
            caption: 'Last mile to retail. The store address is not published, so both points share the Sétif city marker.',
            arrival: 'Retail: UNO opened its 5th hypermarket in Sétif in February 2016, with 5,000 m² of sales area.',
          },
        ],
      },
    ],
  },
  {
    id: 'west',
    title: 'Western corridor',
    summary: 'Béjaïa to Oran through Bouira, Algiers and Blida, ending at the Hassi Ameur platform.',
    dataType: 'simulation',
    vehicles: [
      {
        id: 'SIM-11',
        type: 'semi',
        cargo: 'Mixed grocery pallets (illustrative)',
        legs: [
          { from: 'cevital-complex', to: 'plat-bouira', mode: 'road', caption: 'Outbound from the Béjaïa complex.', arrival: 'Cross dock at the Bouira platform.' },
          { from: 'plat-bouira', to: 'clr-alger', mode: 'road', caption: 'Towards the capital.', arrival: 'CLR Alger: 1,000 storage units and 80 cold room units.' },
          { from: 'clr-alger', to: 'clr-blida', mode: 'road', caption: 'Short hop into the Mitidja plain.', arrival: 'CLR Blida: 650 storage units.' },
          { from: 'clr-blida', to: 'plat-hassi-ameur', mode: 'road', caption: 'Long haul west on the East West motorway.', arrival: 'Hassi Ameur: more than 17,000 m², hub of the western region.' },
        ],
      },
    ],
  },
  {
    id: 'cold-east',
    title: 'Eastern cold chain',
    summary: 'Refrigerated run from Béjaïa to the El Khroub platform, then to the Annaba regional centre.',
    dataType: 'simulation',
    vehicles: [
      {
        id: 'SIM-21',
        type: 'reefer',
        cargo: 'Margarine and chilled products (illustrative)',
        legs: [
          { from: 'cevital-complex', to: 'plat-el-khroub', mode: 'road', caption: 'Reefer departs east towards Constantine.', arrival: 'El Khroub platform. Capacity is not published.' },
          { from: 'plat-el-khroub', to: 'clr-annaba', mode: 'road', caption: 'Onward to the coast.', arrival: 'CLR Annaba: 800 storage units and 42 cold room units.' },
        ],
      },
    ],
  },
  {
    id: 'pulse',
    title: 'Network pulse',
    summary: 'Seven simulated trucks leave at once to show how platforms fan out to regional centres.',
    dataType: 'simulation',
    vehicles: [
      { id: 'SIM-31', type: 'semi', cargo: 'Sugar (illustrative)', legs: [{ from: 'cevital-complex', to: 'plat-bouira', mode: 'road', caption: '', arrival: '' }] },
      { id: 'SIM-32', type: 'semi', cargo: 'Oil (illustrative)', legs: [{ from: 'cevital-complex', to: 'plat-setif', mode: 'road', caption: '', arrival: '' }] },
      { id: 'SIM-33', type: 'reefer', cargo: 'Margarine (illustrative)', legs: [{ from: 'cevital-complex', to: 'plat-el-khroub', mode: 'road', caption: '', arrival: '' }] },
      { id: 'SIM-34', type: 'semi', cargo: 'Mixed (illustrative)', legs: [{ from: 'cevital-complex', to: 'plat-hassi-ameur', mode: 'road', caption: '', arrival: '' }] },
      { id: 'SIM-35', type: 'rigid', cargo: 'Beverages (illustrative)', legs: [{ from: 'cevital-complex', to: 'clr-jijel', mode: 'road', caption: '', arrival: '' }] },
      { id: 'SIM-36', type: 'rigid', cargo: 'Mixed (illustrative)', legs: [{ from: 'plat-bouira', to: 'clr-tizi-ouzou', mode: 'road', caption: '', arrival: '' }] },
      { id: 'SIM-37', type: 'rigid', cargo: 'Mixed (illustrative)', legs: [{ from: 'plat-bouira', to: 'clr-medea', mode: 'road', caption: '', arrival: '' }] },
    ],
  },
]

export const SCENARIO_BY_ID: Record<string, Scenario> = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]))
