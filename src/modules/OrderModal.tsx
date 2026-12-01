import { Plus, Trash } from '@phosphor-icons/react'
import { useState } from 'react'
import { CUSTOMERS, CUSTOMER_BY_ID, DZD, PRODUCTS, PRODUCT_BY_SKU, SITES, TRUCK_CAPACITY } from '../ops/catalog'
import { allocate, availableAt, createOrder, getModel, orderValue, type OrderLine } from '../ops/model'
import { openOrder } from '../ops/nav'
import { nodePoint } from '../data/nodes'
import { haversine } from '../sim/geo'
import { useApp } from '../store'
import { Modal } from '../components/Modal'
import { Button, Select } from '../components/ui'

export function OrderModal() {
  const set = useApp((s) => s.set)
  const [customerId, setCustomer] = useState(CUSTOMERS[1].id)
  const [priority, setPriority] = useState<'standard' | 'urgent'>('standard')
  const [lines, setLines] = useState<OrderLine[]>([{ sku: 'SUG-1KG', pallets: 6 }])
  const [touched, setTouched] = useState(false)
  const customer = CUSTOMER_BY_ID[customerId]
  const chilled = lines.some((l) => PRODUCT_BY_SKU[l.sku].temp === 'chilled')
  const ambient = lines.some((l) => PRODUCT_BY_SKU[l.sku].temp === 'ambient')
  const total = lines.reduce((s, l) => s + (Number.isFinite(l.pallets) ? l.pallets : 0), 0)
  const cap = chilled ? TRUCK_CAPACITY.reefer : TRUCK_CAPACITY.semi
  const errors: string[] = []
  if (!lines.length) errors.push('Add at least one product line.')
  if (lines.some((l) => !Number.isInteger(l.pallets) || l.pallets < 1)) errors.push('Each line needs a whole number of pallets, at least 1.')
  if (chilled && ambient) errors.push('Chilled margarine and ambient goods travel in different trucks. Create two orders.')
  if (total > cap) errors.push(`${total} pallets exceed one ${chilled ? 'reefer (18)' : 'semi trailer (26)'}. Split the order.`)
  if (new Set(lines.map((l) => l.sku)).size !== lines.length) errors.push('Each product can appear only once.')
  // Availability preview at the three nearest sites able to serve the order
  const m = getModel()
  const here = nodePoint(customer.node)
  const nearest = SITES.filter((s) => s.kind !== 'production' && (!chilled || s.coldRacks))
    .sort((a, b) => haversine(nodePoint(a.id), here) - haversine(nodePoint(b.id), here))
    .slice(0, 3)
  const submit = () => {
    setTouched(true)
    if (errors.length) return
    const o = createOrder({ customerId, lines, priority })
    if (m.settings.autopilot) allocate(o)
    useApp.getState().toast(o.siteId ? `${o.id} registered and released to the warehouse.` : `${o.id} registered. ${m.settings.autopilot ? 'Waiting for stock (backorder).' : 'Release it to WMS from the order record.'}`)
    set({ orderModal: false })
    openOrder(o.id)
  }
  return (
      <Modal title="New sales order" subtitle="Registered in ERP, then processed by WMS and TMS on the shared simulation clock." onClose={() => set({ orderModal: false })}>
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Select label="Customer or distributor" value={customerId} onChange={setCustomer} className="sm:col-span-2">
              {CUSTOMERS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.city}
                </option>
              ))}
            </Select>
            <Select label="Priority" value={priority} onChange={(v) => setPriority(v as 'standard' | 'urgent')}>
              <option value="standard">Standard, 6 h promise</option>
              <option value="urgent">Urgent, 4 h promise</option>
            </Select>
          </div>
          <div className="space-y-2">
            <div className="text-xs text-faint">Lines (pallets)</div>
            {lines.map((l, i) => (
              <div key={i} className="flex items-end gap-2">
                <Select label={i === 0 ? 'Product' : ''} value={l.sku} onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, sku: v } : x)))} className="flex-1">
                  {PRODUCTS.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.name} ({p.temp})
                    </option>
                  ))}
                </Select>
                <label className="flex w-24 flex-col gap-1">
                  {i === 0 && <span className="text-xs text-faint">Pallets</span>}
                  <input
                    type="number"
                    min={1}
                    max={26}
                    value={Number.isFinite(l.pallets) ? l.pallets : ''}
                    onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, pallets: e.target.value === '' ? NaN : Number(e.target.value) } : x)))}
                    aria-invalid={touched && (!Number.isInteger(l.pallets) || l.pallets < 1)}
                    className="h-9 rounded-lg border border-white/10 bg-surface-2 px-2 font-mono text-sm text-fg"
                  />
                </label>
                <button type="button" aria-label="Remove line" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="mb-1 rounded-lg p-2 text-faint hover:bg-white/5 hover:text-fg">
                  <Trash size={16} />
                </button>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setLines([...lines, { sku: PRODUCTS.find((p) => !lines.some((l) => l.sku === p.sku))?.sku ?? 'SUG-1KG', pallets: 2 }])}>
              <Plus size={14} /> Add line
            </Button>
          </div>
          <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
            <div className="mb-2 text-xs text-faint">Available to promise, nearest warehouses</div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-faint">
                  <th className="text-start font-medium">Product</th>
                  {nearest.map((s) => (
                    <th key={s.id} className="text-end font-medium">{s.code}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.sku}>
                    <td className="py-1 text-muted">{PRODUCT_BY_SKU[l.sku].name}</td>
                    {nearest.map((s) => {
                      const a = availableAt(s.id, l.sku)
                      return (
                        <td key={s.id} className={`py-1 text-end font-mono ${a >= l.pallets ? 'text-accent' : 'text-historical'}`}>
                          {a}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted">
              {total || 0} pallets · {DZD(orderValue(lines.filter((l) => l.pallets > 0)))} · destination {customer.city}
            </span>
          </div>
          {touched && errors.length > 0 && (
            <ul className="space-y-1 rounded-xl border border-unverified/30 bg-unverified/10 p-3 text-sm text-[#F2A48F]" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2 border-t border-white/5 pt-4">
            <Button variant="ghost" onClick={() => set({ orderModal: false })}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit}>
              Register order
            </Button>
          </div>
        </div>
      </Modal>
  )
}

