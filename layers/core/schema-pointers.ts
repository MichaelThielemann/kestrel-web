import { isSchemaNode, type SchemaNode } from '@michaelthielemann/kestrel-contracts/helpers/json-schema'

const DATA: readonly string[] = ['const', 'enum', 'default', 'examples']
const NAMED: readonly string[] = [
  'properties',
  'patternProperties',
  'dependentSchemas',
  'dependencies',
  '$defs',
  'definitions',
]
const REPLACED: readonly string[] = [
  '$id',
  '$anchor',
  '$dynamicAnchor',
  '$recursiveAnchor',
  '$ref',
  '$dynamicRef',
  '$recursiveRef',
]
const HOME = 'schema:///'
const FIX = 'refer to the part with "$ref" and a JSON Pointer, such as "#/$defs/block"'

/** A reference in a schema that leads to no part of it, or not always to the same one: `reason` names it with its place and the cause, `fix` what to write instead. */
export class UnfollowedReferenceError extends Error {
  readonly fix = FIX

  constructor(readonly reason: string) {
    super(`${reason}; ${FIX}`)
    this.name = 'UnfollowedReferenceError'
  }
}

type Path = readonly string[]

interface Part {
  node: SchemaNode
  path: Path
  base: string
  holders: readonly SchemaNode[]
}

type Follow = (ref: string, from: Part) => Path | string

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const quoted = (keyword: string, value: unknown): string => `${JSON.stringify(keyword)}: ${JSON.stringify(value)}`
const escaped = (key: string): string => key.replaceAll('~', '~0').replaceAll('/', '~1')
const placeOf = (path: Path): string => ['#', ...path.map(escaped)].join('/')
const pointerTo = (path: Path): string =>
  ['#', ...path.map((key) => encodeURI(escaped(key)).replaceAll('#', '%23'))].join('/')

function split(ref: string): { address: string; fragment: string } {
  const at = ref.indexOf('#')
  return at === -1 ? { address: ref, fragment: '' } : { address: ref.slice(0, at), fragment: ref.slice(at + 1) }
}

function resolved(address: string, base: string): string | undefined {
  if (address === '') return base
  return URL.canParse(address, base) ? split(new URL(address, base).href).address : undefined
}

function* partsOf(value: unknown, path: Path, base: string, holders: readonly SchemaNode[]): Generator<Part> {
  if (Array.isArray(value)) {
    for (const [index, part] of value.entries()) yield* partsOf(part, [...path, String(index)], base, holders)
    return
  }
  if (!isSchemaNode(value)) return
  const own = typeof value.$id === 'string' ? (resolved(split(value.$id).address, base) ?? base) : base
  const within = [...holders, value]
  yield { node: value, path, base: own, holders: within }
  for (const [keyword, part] of Object.entries(value)) {
    if (DATA.includes(keyword)) continue
    const named =
      NAMED.includes(keyword) && isSchemaNode(part)
        ? Object.entries(part).map(([name, member]): [Path, unknown] => [[...path, keyword, name], member])
        : [[[...path, keyword], part] satisfies [Path, unknown]]
    for (const [at, member] of named) yield* partsOf(member, at, own, within)
  }
}

function atPointer(schema: unknown, start: Path, pointer: string): Path | undefined {
  let path: Path = start
  let node: unknown = start.reduce<unknown>(
    (part, key) => (typeof part === 'object' && part !== null ? Reflect.get(part, key) : undefined),
    schema,
  )
  for (const encoded of pointer.split('/').slice(1)) {
    if (!/^(?:[^%]|%[0-9a-f]{2})*$/i.test(encoded)) return undefined
    const key = decodeURIComponent(encoded).replaceAll('~1', '/').replaceAll('~0', '~')
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, key)) return undefined
    node = Reflect.get(node, key)
    path = [...path, key]
  }
  return path
}

type Targets = ReadonlyMap<SchemaNode, readonly Path[]>

function targetsIn(schema: SchemaNode, parts: readonly Part[]): Targets {
  const addresses = new Map<string, Path>([[HOME, []]])
  const names = new Map<string, Path>()
  const dynamic = new Map<string, Part[]>()
  for (const part of parts) {
    const { node, path, base } = part
    if (typeof node.$id === 'string' && !addresses.has(base)) addresses.set(base, path)
    for (const name of [node.$anchor, node.$dynamicAnchor])
      if (typeof name === 'string') names.set(`${base}#${name}`, path)
    if (typeof node.$dynamicAnchor === 'string')
      dynamic.set(node.$dynamicAnchor, [...(dynamic.get(node.$dynamicAnchor) ?? []), part])
  }

  const followed: Follow = (ref, { base }) => {
    const { address, fragment } = split(ref)
    const start = resolved(address, base) ?? ''
    const path = addresses.get(start)
    const isPointer = fragment === '' || fragment.startsWith('/')
    const target = !isPointer
      ? names.get(`${start}#${fragment}`)
      : path === undefined || fragment.length < 2
        ? path
        : atPointer(schema, path, fragment)
    return target ?? 'it names no part of the schema'
  }
  const dynamically: Follow = (ref, { holders }) => {
    const declared = quoted('$dynamicAnchor', split(ref).fragment)
    const [part, ...others] = dynamic.get(split(ref).fragment) ?? []
    if (part === undefined) return `no part of the schema declares ${declared}`
    if (others.length > 0) return `${String(others.length + 1)} parts of the schema declare ${declared}`
    return holders.includes(part.node) ? part.path : `the part with ${declared} does not hold it`
  }
  const follow: Record<string, Follow> = {
    $ref: followed,
    $dynamicRef: dynamically,
    $recursiveRef: () => 'it belongs to an older version of JSON Schema',
  }

  const targetsOf = (part: Part): Path[] =>
    Object.entries(follow).flatMap(([keyword, to]) => {
      const ref = part.node[keyword]
      if (typeof ref !== 'string') return []
      const target = to(ref, part)
      if (typeof target === 'string')
        throw new UnfollowedReferenceError(
          `the reference ${quoted(keyword, ref)} at ${placeOf(part.path)} cannot be followed when the server adds the protection of the blocks, because ${target}`,
        )
      return [target]
    })
  return new Map(parts.map((part) => [part.node, targetsOf(part)]))
}

function copied(value: unknown, targets: Targets): unknown {
  if (Array.isArray(value)) return value.map((part) => copied(part, targets))
  if (!isSchemaNode(value)) return value
  const [first, ...others] = (targets.get(value) ?? []).map((path) => ({ $ref: pointerTo(path) }))
  const copy = Object.entries(value).flatMap(([keyword, part]): [string, unknown][] => {
    if (REPLACED.includes(keyword)) return []
    if (DATA.includes(keyword)) return [[keyword, part]]
    if (!NAMED.includes(keyword) || !isSchemaNode(part)) return [[keyword, copied(part, targets)]]
    return [
      [keyword, Object.fromEntries(Object.entries(part).map(([name, member]) => [name, copied(member, targets)]))],
    ]
  })
  return {
    ...Object.fromEntries(copy),
    ...first,
    ...(others.length === 0 ? {} : { allOf: [...list(value.allOf).map((part) => copied(part, targets)), ...others] }),
  }
}

/**
 * `schema` with each reference as a JSON Pointer from its root, so that it still finds its part when `schema` is made
 * part of another one: those by `$id`, by address and by anchor as well. Throws an
 * `UnfollowedReferenceError` for a reference that names no part of `schema`, and for a `$dynamicRef` unless it always leads
 * to the same part.
 */
export function withPointers(schema: SchemaNode): SchemaNode {
  const copy = copied(schema, targetsIn(schema, [...partsOf(schema, [], HOME, [])]))
  return isSchemaNode(copy) ? copy : schema
}
