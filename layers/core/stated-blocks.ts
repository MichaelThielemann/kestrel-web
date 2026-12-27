import { isSchemaNode, type SchemaNode } from '@michaelthielemann/kestrel-contracts/helpers/json-schema'
import { schemaWalk } from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import { matchesPattern } from './schema-pattern'

type Place = 'list' | 'block' | 'slots'

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const valuesOf = (value: unknown): readonly unknown[] => (isSchemaNode(value) ? Object.values(value) : [])

/**
 * `body`, the schema of a list of blocks, with `texts` at the props of each block it describes by the constant of its
 * type, in slots as well: the schema of the props per type, which has to take any value. A block without a schema of its
 * props in `body` stays as it is, and so does one of several types, and one that a condition or a `not` describes, where a
 * mark is not read.
 */
export function withTextsOfBlocks(body: SchemaNode, texts: ReadonlyMap<unknown, SchemaNode>): SchemaNode {
  const walk = schemaWalk(body, matchesPattern)
  const root = walk.nodes()[0]?.node ?? body
  const added = new Map<SchemaNode, SchemaNode>()
  const seen: Record<Place, Set<SchemaNode>> = { list: new Set(), block: new Set(), slots: new Set() }

  const visit = (part: unknown, place: Place): void => {
    for (const node of isSchemaNode(part) ? walk.chainOf(part) : []) {
      if (seen[place].has(node)) continue
      seen[place].add(node)
      for (const branch of ['allOf', 'anyOf', 'oneOf'].flatMap((keyword) => list(node[keyword]))) visit(branch, place)
      const members = [...valuesOf(node.properties), ...valuesOf(node.patternProperties), node.additionalProperties]
      if (place === 'slots')
        members.forEach((member) => {
          visit(member, 'list')
        })
      if (place === 'list')
        [...list(node.prefixItems), node.items, ...members].forEach((member) => {
          visit(member, 'block')
        })
      if (place !== 'block') continue
      for (const slots of walk.membersOf(node, 'slots')) visit(slots, 'slots')
      const [type, ...others] = walk.fixedOf(node).find(({ name }) => name === 'type')?.values ?? []
      const props =
        others.length === 0 && isSchemaNode(node.properties) && Object.hasOwn(node.properties, 'props')
          ? texts.get(type)
          : undefined
      if (props !== undefined) added.set(node, { properties: { props } })
    }
  }
  visit(root, 'list')
  const isLost = (node: SchemaNode): boolean =>
    walk.unread([{ name: 'text', consequence: '', marks: (part) => part === node }]).length > 0
  for (const node of [...added.keys()].filter(isLost)) added.delete(node)

  const copy = (part: unknown): unknown => {
    if (Array.isArray(part)) return part.map(copy)
    if (!isSchemaNode(part)) return part
    const more = added.get(part)
    return {
      ...Object.fromEntries(Object.entries(part).map(([keyword, value]) => [keyword, copy(value)])),
      ...(more === undefined ? {} : { allOf: [...list(part.allOf).map(copy), more] }),
    }
  }
  const copied = copy(root)
  return isSchemaNode(copied) ? copied : body
}
