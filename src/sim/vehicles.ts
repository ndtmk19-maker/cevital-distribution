export type VehicleType = 'semi' | 'reefer' | 'rigid' | 'vessel'

/** Average speeds are simulation assumptions, not NUMILOG operating data. */
export const VEHICLE_TYPES: Record<VehicleType, { label: string; speedKmh: number; description: string }> = {
  semi: { label: 'Articulated truck, 40 t', speedKmh: 68, description: 'Tractor and semi trailer for palletised bulk flows.' },
  reefer: { label: 'Refrigerated truck', speedKmh: 64, description: 'Temperature controlled trailer for the cold chain.' },
  rigid: { label: 'Rigid delivery truck, 19 t', speedKmh: 72, description: 'Regional distribution and store deliveries.' },
  vessel: { label: 'Bulk carrier (illustrative)', speedKmh: 26, description: 'Inbound sea leg, about 14 knots.' },
}

export const SPEEDS = [
  { value: 120, label: '120×' },
  { value: 300, label: '300×' },
  { value: 600, label: '600×' },
  { value: 1200, label: '1,200×' },
  { value: 3600, label: '3,600×' },
]

/** Simulated loading or unloading time at each stop, in simulated seconds. */
export const DWELL_SECONDS = 45 * 60
