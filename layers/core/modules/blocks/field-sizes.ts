import { boundaryCast } from '../../app/utils/cast'
import { unknownImageSize } from '../../collection-image-sizes'
import { NAME_RE, normalizeImageSize } from './image-sizes'
import type { SizeSource } from './image-sizes'
import type { SerializedBlock, SerializedField } from '../../app/types/kestrel'
import type { ImageSize } from '../../app/utils/define-image-sizes'

type Fields = Record<string, SerializedField>
type Entry = ImageSize | string

interface MediaPlace {
  path: string
  field: SerializedField
}

function rowFields(field: SerializedField): Fields | undefined {
  return field.type === 'repeater'
    ? boundaryCast<{ fields?: Fields } | undefined>(field.options, 'json')?.fields
    : undefined
}

function mediaPlaces(fields: Fields, prefix = ''): MediaPlace[] {
  return Object.entries(fields).flatMap(([name, field]) => {
    if (field.type === 'media') return [{ path: `${prefix}${name}`, field }]
    const rows = rowFields(field)
    return rows === undefined ? [] : mediaPlaces(rows, `${prefix}${name}.`)
  })
}

const entriesOf = (field: SerializedField): Entry[] =>
  boundaryCast<{ imageSizes?: Entry[] } | undefined>(field.options, 'json')?.imageSizes ?? []

/** Checks the `imageSizes` of every media field and completes the sizes written out; a name stays a name. */
export function normalizeFieldImageSizes(fields: Fields, where: string): void {
  for (const { path, field } of mediaPlaces(fields)) {
    const declared: unknown = field.options?.imageSizes
    if (declared === undefined) continue
    const at = `${where}: media field "${path}"`
    if (!Array.isArray(declared)) throw new Error(`${at}: imageSizes must be a list of sizes and size names`)
    field.options = {
      ...field.options,
      imageSizes: declared.map((entry: unknown): Entry => {
        if (typeof entry !== 'string') return normalizeImageSize(entry, at)
        if (!NAME_RE.test(entry)) throw new Error(`${at}: image size name "${entry}" must match ^[a-z][a-z0-9-]*$`)
        return entry
      }),
    }
  }
}

/** The sizes written out at media fields, each named after its block file and field. */
export function fieldImageSizeSources(
  definitions: readonly SerializedBlock[],
  fileOf: (index: number) => string,
): SizeSource[] {
  return definitions.flatMap((definition, index) =>
    mediaPlaces(definition.fields).flatMap(({ path, field }) => {
      const sizes = entriesOf(field).filter((entry): entry is ImageSize => typeof entry !== 'string')
      return sizes.length ? [{ where: `${fileOf(index)} field "${path}"`, sizes }] : []
    }),
  )
}

function named(
  fields: Fields,
  sizes: ReadonlyMap<string, ImageSize>,
  where: string,
  used: Map<string, ImageSize>,
  prefix = '',
): Fields {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => {
      const rows = rowFields(field)
      if (rows !== undefined)
        return [
          name,
          { ...field, options: { ...field.options, fields: named(rows, sizes, where, used, `${prefix}${name}.`) } },
        ]
      if (field.type !== 'media' || field.options?.imageSizes === undefined) return [name, field]
      const names = entriesOf(field).map((entry) => {
        const wanted = typeof entry === 'string' ? entry : entry.name
        const size = sizes.get(wanted)
        if (size === undefined) throw new Error(unknownImageSize(`${where} field "${prefix}${name}"`, wanted))
        used.set(wanted, size)
        return wanted
      })
      return [name, { ...field, options: { ...field.options, imageSizes: names } }]
    }),
  )
}

/**
 * The definitions with the sizes of each media field as names, and with those sizes added to the block's own, so
 * that everything that asks what a block shows sees them. Refuses a name nothing declares.
 */
export function nameFieldImageSizes(
  definitions: readonly SerializedBlock[],
  catalog: { sizes: readonly ImageSize[] },
): SerializedBlock[] {
  const sizes = new Map(catalog.sizes.map((size) => [size.name, size]))
  return definitions.map((definition) => {
    const used = new Map((definition.imageSizes ?? []).map((size) => [size.name, size]))
    const fields = named(definition.fields, sizes, definition.source ?? definition.name, used)
    return { ...definition, fields, ...(used.size ? { imageSizes: [...used.values()] } : {}) }
  })
}
