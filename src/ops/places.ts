import { nodeName } from '../data/nodes'
import { PORTS, SITE_BY_ID } from './catalog'

/** Short code for a routing node: warehouse code, port code, or the place name. */
export function placeCode(id: string) {
  return SITE_BY_ID[id]?.code ?? PORTS[id]?.code ?? nodeName(id)
}

/** Display name for a routing node. */
export function placeName(id: string) {
  return SITE_BY_ID[id]?.name ?? PORTS[id]?.name ?? nodeName(id)
}
