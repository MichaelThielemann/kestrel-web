import { isSchemaNode, jsonTypeOf, type SchemaNode } from '@michaelthielemann/kestrel-contracts/helpers/json-schema'
import { schemaWalk, type SchemaWalk } from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import { ACCEPT_KEYWORD, REF_KEYWORD } from '@michaelthielemann/kestrel-references-default/impl'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import { eachSchema } from './declared-schema'
import { spellingPattern } from './prop-spellings'
import { matchesPattern } from './schema-pattern'
import { withPointers } from './schema-pointers'
import { withTextsOfBlocks } from './stated-blocks'

type Copy = (part: unknown) => SchemaNode
type IsKept = (copy: SchemaNode) => boolean

const NAME = 'kestrel-web:'
const refTo = (name: string): SchemaNode => ({ $ref: `#/$defs/${NAME}${name}` })
const HTML = refTo('html')
const ADDRESS = refTo('address')
const BLOCK = refTo('block')

const CHOICE_KEYWORD = 'x-kestrel-choice'
const MARKS: readonly string[] = [REF_KEYWORD, ACCEPT_KEYWORD, 'x-kestrel-address']
const IDENTIFYING: readonly string[] = ['$schema', '$id', '$anchor', '$dynamicAnchor', '$defs', 'definitions', '$ref']
const UNIONS = ['anyOf', 'oneOf']
const MEMBERS = ['properties', 'patternProperties', 'dependentSchemas']

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const listOf = (entry: SchemaNode): SchemaNode => ({ items: entry, additionalProperties: entry })
const isNull = (part: unknown): boolean => isSchemaNode(part) && part.type === 'null'
const isFilled: IsKept = (copy) => Object.keys(copy).length > 0

function holds(copy: unknown, matches: (keyword: string, value: unknown) => boolean): boolean {
  if (Array.isArray(copy)) return copy.some((part) => holds(part, matches))
  return (
    isSchemaNode(copy) &&
    Object.entries(copy).some(([keyword, value]) => matches(keyword, value) || holds(value, matches))
  )
}

const holdsHtml: IsKept = (copy) => holds(copy, (keyword, value) => keyword === 'format' && value === 'html')
const holdsMark: IsKept = (copy) =>
  holdsHtml(copy) || holds(copy, (keyword) => keyword === '$ref' || MARKS.includes(keyword))
const tellsApart: IsKept = (copy) => holdsMark(copy) || 'const' in copy || 'enum' in copy

function together(parts: readonly SchemaNode[]): SchemaNode {
  const [first = {}, ...others] = parts.filter(isFilled)
  return others.length === 0 ? first : { allOf: [first, ...others] }
}

function inside(node: SchemaNode, copy: Copy, isKept: IsKept): SchemaNode {
  const others = copy(node.additionalProperties)
  const out: SchemaNode = isKept(others) ? { additionalProperties: others } : {}
  for (const keyword of MEMBERS) {
    const members = Object.entries(isSchemaNode(node[keyword]) ? node[keyword] : {}).map(
      ([name, part]): [string, SchemaNode] => [name, copy(part)],
    )
    const kept = isKept(others) ? members : members.filter(([, member]) => isKept(member))
    if (kept.length > 0) out[keyword] = Object.fromEntries(kept)
  }
  const first = list(node.prefixItems).map(copy)
  const entry = copy(node.items)
  if (![...first, entry].some(isKept)) return out
  return { ...out, ...(first.length === 0 ? {} : { prefixItems: first }), items: entry }
}

function kindsOf(walk: SchemaWalk, part: unknown, around: readonly unknown[] = []): string[] {
  if (!isSchemaNode(part) || around.includes(part)) return []
  const inner = (branches: readonly unknown[]): string[] =>
    branches.flatMap((branch) => kindsOf(walk, branch, [...around, part]))
  const kinds = walk.chainOf(part).flatMap((node) => {
    if (node.type !== undefined) return [node.type].flat().map(String)
    if ('const' in node || Array.isArray(node.enum))
      return ('const' in node ? [node.const] : list(node.enum)).map(jsonTypeOf)
    if ('format' in node || 'pattern' in node) return ['string']
    if (MEMBERS.some((keyword) => keyword in node) || 'additionalProperties' in node) return ['object']
    if ('items' in node || 'prefixItems' in node) return ['array']
    const branches = UNIONS.flatMap((keyword) => list(node[keyword]))
    return branches.length > 0 ? inner(branches) : inner(list(node.allOf)).filter((kind) => kind !== 'any')
  })
  return kinds.length === 0 ? ['any'] : kinds
}

function takingObjects(copy: SchemaNode): SchemaNode {
  return Object.fromEntries(
    Object.entries(copy).flatMap(([keyword, value]): [string, unknown][] => {
      if (keyword === 'type' && 'items' in copy) return []
      if (keyword === 'items')
        return [
          ['items', value],
          ['additionalProperties', value],
        ]
      return [
        [
          keyword,
          keyword === 'allOf' || UNIONS.includes(keyword)
            ? list(value).map((branch) => (isSchemaNode(branch) ? takingObjects(branch) : branch))
            : value,
        ],
      ]
    }),
  )
}

function spelled({ properties, patternProperties, ...props }: SchemaNode): SchemaNode {
  if (!isSchemaNode(properties)) return { ...props, ...(patternProperties === undefined ? {} : { patternProperties }) }
  const members = Object.entries(properties).map(([name, member]) => ({ name, member, pattern: spellingPattern(name) }))
  const others = members.filter(({ pattern }) => pattern !== undefined)
  return {
    ...props,
    properties: Object.fromEntries(
      members.filter(({ pattern }) => pattern === undefined).map(({ name, member }) => [name, member]),
    ),
    ...(others.length === 0 && patternProperties === undefined
      ? {}
      : {
          patternProperties: {
            ...(isSchemaNode(patternProperties) ? patternProperties : {}),
            ...Object.fromEntries(others.map(({ pattern = '', member }) => [pattern, member])),
          },
        }),
  }
}

interface MarkedBlock {
  type: unknown
  texts: SchemaNode
  marks: SchemaNode
  addresses: SchemaNode
}

function blocksOf(schema: SchemaNode, walk: SchemaWalk): { type: unknown; props: unknown }[] {
  const root = walk.nodes()[0]?.node ?? schema
  const node = isSchemaNode(root.$defs) ? root.$defs.node : undefined
  return list(isSchemaNode(node) ? node.oneOf : undefined).flatMap((part) => {
    const properties = isSchemaNode(part) ? walk.chainOf(part).at(-1)?.properties : undefined
    return isSchemaNode(properties) ? [{ type: properties.type, props: properties.props }] : []
  })
}

function markedBlocks(schema: SchemaNode): { blocks: MarkedBlock[]; $defs: SchemaNode } {
  const walk = schemaWalk(schema, matchesPattern)
  const $defs: SchemaNode = {}

  const copier = (kind: string, read: (node: SchemaNode, copy: Copy) => SchemaNode): Copy => {
    const names = new Map<SchemaNode, string>()
    const shared = (target: SchemaNode): SchemaNode => {
      const name = names.get(target) ?? `${kind}-${names.size + 1}`
      if (!names.has(target)) {
        names.set(target, name)
        $defs[`${NAME}${name}`] = copy(target)
      }
      return refTo(name)
    }
    const copy: Copy = (part) => {
      if (!isSchemaNode(part)) return {}
      const target = walk.chainOf(part)[1]
      return target === undefined ? read(part, copy) : together([read(part, copy), shared(target)])
    }
    return copy
  }

  const whole = copier('part', (node, copy) => {
    const each = (part: unknown): unknown =>
      Array.isArray(part) ? part.map(each) : isSchemaNode(part) ? copy(part) : part
    const judging = Object.fromEntries(
      Object.entries(node).filter(([keyword]) => !IDENTIFYING.includes(keyword) && !keyword.startsWith('x-')),
    )
    return Object.fromEntries(eachSchema(judging, each).map(([keyword, value]) => [keyword, value]))
  })
  const judged = (part: unknown): unknown => (isSchemaNode(part) ? whole(part) : part)

  const conditional = (node: SchemaNode, copy: Copy, isKept: IsKept): SchemaNode[] => {
    const branches = { then: copy(node.then), else: copy(node.else) }
    return 'if' in node && Object.values(branches).some(isKept) ? [{ if: judged(node.if), ...branches }] : []
  }

  const isOnly = (part: unknown, kind: string): boolean =>
    kindsOf(walk, part).every((found) => found === kind || found === 'null')
  const placed =
    (copy: Copy): Copy =>
    (part) =>
      isOnly(part, 'array') ? takingObjects(copy(part)) : copy(part)

  const marks = copier('marks', (node, copy) => {
    if (node.format === 'html') return { type: 'string', format: 'html' }
    const place = placed(copy)
    const own = Object.entries(node).filter(
      ([keyword]) =>
        MARKS.includes(keyword) ||
        keyword === 'type' ||
        keyword === 'const' ||
        (keyword === 'enum' && node[CHOICE_KEYWORD] !== true),
    )
    const unions = UNIONS.filter((keyword) => Array.isArray(node[keyword])).map((keyword): [string, SchemaNode[]] => [
      keyword,
      list(node[keyword]).map(copy),
    ])
    const parts = [...list(node.allOf).map(copy).filter(isFilled), ...conditional(node, copy, holdsMark)]
    const members = inside(
      node,
      (part) => (isOnly(part, 'string') && holdsHtml(copy(part)) ? HTML : place(part)),
      tellsApart,
    )
    return {
      ...Object.fromEntries(own),
      ...members,
      ...Object.fromEntries(unions),
      ...(parts.length === 0 ? {} : { allOf: parts }),
    }
  })

  const texts = copier('texts', (node, copy) => {
    if (node.format === 'html') return HTML
    const alone = UNIONS.flatMap((keyword) =>
      list(node[keyword]).filter((branch) => !isNull(branch)).length === 1 ? list(node[keyword]) : [],
    )
    const member: Copy = (part) => (isOnly(part, 'string') && holdsHtml(marks(part)) ? HTML : placed(copy)(part))
    return together([inside(node, member, isFilled), ...[...list(node.allOf), ...alone].map(copy)])
  })

  const addresses = copier('addresses', (node, copy) => {
    const union = (keyword: string): SchemaNode => {
      const branches = list(node[keyword])
      const safe = together(branches.map(copy))
      return !isFilled(safe) || branches.filter((branch) => !isNull(branch)).length === 1
        ? safe
        : { anyOf: [{ [keyword]: branches.map(judged) }, safe] }
    }
    return together([
      ...(node.pattern === SAFE_LINK_URL_PATTERN ? [ADDRESS] : []),
      inside(node, placed(copy), isFilled),
      ...list(node.allOf).map(copy),
      ...UNIONS.map(union),
      ...conditional(node, copy, isFilled),
    ])
  })

  return {
    blocks: blocksOf(schema, walk).map(({ type, props }) => ({
      type,
      texts: spelled(texts(props)),
      marks: spelled(marks(props)),
      addresses: spelled(addresses(props)),
    })),
    $defs,
  }
}

/** The places in the blocks of a schema of `blockSchema()` that the server protects, each as `<block>.<prop>`, a place in the rows of a repeater as `<block>.<prop>.<field>`. */
export interface ProtectedPlaces {
  /** Holds rich text, which a save cleans. */
  texts: string[]
  /** Holds the address of a link, which has to be safe. */
  addresses: string[]
  /** Holds a media file or an entry, which the index of the references records. */
  references: string[]
}

/** Whether `own`, the schema of a body, describes a list or names no type; `withBlockMarks()` protects the blocks of a list alone. */
export function describesList(own: SchemaNode): boolean {
  const walk = schemaWalk(own, matchesPattern)
  const root = walk.nodes()[0]?.node ?? own
  return (
    walk.chainOf(root).some((node) => 'items' in node || 'prefixItems' in node) ||
    kindsOf(walk, root).some((kind) => kind === 'array' || kind === 'any')
  )
}

/** What `withBlockMarks()` adds the protection of, as places in the blocks of `generated`. */
export function protectedPlaces(generated: SchemaNode): ProtectedPlaces {
  const walk = schemaWalk(generated, matchesPattern)
  const found = { texts: new Set<string>(), addresses: new Set<string>(), references: new Set<string>() }
  const visit = (part: unknown, place: string, around: readonly unknown[]): void => {
    if (Array.isArray(part)) return part.forEach((branch) => visit(branch, place, around))
    if (!isSchemaNode(part) || around.includes(part)) return
    for (const node of walk.chainOf(part)) {
      if (node.format === 'html') found.texts.add(place)
      if (node.pattern === SAFE_LINK_URL_PATTERN) found.addresses.add(place)
      if (REF_KEYWORD in node) found.references.add(place)
      const inner = [...around, part]
      for (const [name, member] of Object.entries(isSchemaNode(node.properties) ? node.properties : {}))
        visit(member, `${place}.${name}`, inner)
      for (const keyword of ['allOf', ...UNIONS, 'then', 'else', 'prefixItems', 'items', 'additionalProperties'])
        visit(node[keyword], place, inner)
      for (const keyword of ['patternProperties', 'dependentSchemas'])
        visit(Object.values(isSchemaNode(node[keyword]) ? node[keyword] : {}), place, inner)
    }
  }
  for (const { type, props } of blocksOf(generated, walk))
    visit(props, isSchemaNode(type) ? String(type.const) : '', [])
  return { texts: [...found.texts], addresses: [...found.addresses], references: [...found.references] }
}

/**
 * `schema`, which a project brings for the body of a collection, with what the server protects in the blocks of
 * `generated` (the schema of `blockSchema()`): at each place where a block of that type, in a slot at any depth as well,
 * holds rich text, the address of a link or a reference, the value is cleaned, checked and recorded as with `generated`,
 * whatever `schema` says about the place. Nothing else changes: the body has to pass `schema` as before, and is refused beyond
 * that only for an unsafe address. A text inside a list or an object at the place of a rich text is cleaned as well, and
 * a value at the top of the props also under each other name Vue passes to the prop. Throws an
 * `UnfollowedReferenceError` for a reference in `schema` that `withPointers()` cannot write as a pointer.
 */
export function withBlockMarks(schema: SchemaNode, generated: SchemaNode): SchemaNode {
  const { blocks, $defs } = markedBlocks(generated)
  if (!blocks.some(({ marks, addresses }) => holdsMark(marks) || isFilled(addresses))) return schema
  const texts = blocks
    .filter((block) => isFilled(block.texts))
    .map((block): [unknown, SchemaNode] => [isSchemaNode(block.type) ? block.type.const : undefined, block.texts])
  const own = withTextsOfBlocks(withPointers(schema), new Map(texts))
  const marked = blocks
    .filter((block) => holdsMark(block.marks))
    .map(({ type, marks }) => ({ properties: { type, props: marks }, required: ['type'] }))
  const checked = blocks
    .filter((block) => isFilled(block.addresses))
    .map(({ type, addresses }) => ({
      if: { properties: { type }, required: ['type'] },
      then: { properties: { props: addresses } },
    }))
  const block = {
    ...(marked.length === 0 ? {} : { anyOf: [true, ...marked] }),
    ...(checked.length === 0 ? {} : { allOf: checked }),
    properties: { slots: { additionalProperties: listOf(BLOCK) } },
  }
  const { unevaluatedItems, unevaluatedProperties, ...open } = own
  const isClosed = unevaluatedItems !== undefined || unevaluatedProperties !== undefined
  const closed = Object.fromEntries(
    Object.entries(own).filter(([keyword]) => keyword === '$ref' || !IDENTIFYING.includes(keyword)),
  )
  return {
    ...open,
    $defs: {
      ...(isSchemaNode(own.$defs) ? own.$defs : {}),
      ...$defs,
      [`${NAME}html`]: { format: 'html', ...listOf(HTML) },
      [`${NAME}address`]: { pattern: SAFE_LINK_URL_PATTERN, items: ADDRESS },
      [`${NAME}block`]: block,
    },
    allOf: [...list(own.allOf), ...(isClosed ? [closed] : []), listOf(BLOCK)],
  }
}
