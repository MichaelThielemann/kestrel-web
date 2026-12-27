import type { Kestrel } from '@michaelthielemann/kestrel'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import type { RenderedDocument } from '../../app/utils/render-report'
import { bodyColumnsOf } from '../../upgrade/blockBodies'

function placesOf(list: unknown, within = '', places = new Map<string, string>()): Map<string, string> {
  for (const [index, node] of (Array.isArray(list) ? list : []).entries()) {
    if (typeof node !== 'object' || node === null) continue
    const place = `${within}${index + 1}`
    const id: unknown = Reflect.get(node, 'id')
    if (typeof id === 'string') places.set(id, place)
    const slots: unknown = Reflect.get(node, 'slots')
    for (const [name, children] of typeof slots === 'object' && slots !== null ? Object.entries(slots) : [])
      placesOf(children, `${place}.${name}.`, places)
  }
  return places
}

/**
 * Where the blocks `ids` of a stored document sit, hidden blocks counted as the editor counts them; a block the
 * stored body does not hold is left out. The body in the language of the page comes first, since a page without a
 * translation shows the body of another one.
 */
export async function storedPositions(
  kestrel: Pick<Kestrel, 'contracts'>,
  model: unknown,
  document: RenderedDocument,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  const row = await kestrel.contracts.find(PERSISTENCE)?.findOne(document.collection, { id: document.id })
  if (row === undefined || !row.ok || row.value === null) return found
  const columns = bodyColumnsOf(model, document.collection).sort(
    (a, b) => Number(b.locale === document.locale) - Number(a.locale === document.locale),
  )
  for (const { column } of columns) {
    const places = placesOf(row.value[column])
    for (const id of ids) {
      const place = places.get(id)
      if (place !== undefined && !found.has(id)) found.set(id, place)
    }
  }
  return found
}
