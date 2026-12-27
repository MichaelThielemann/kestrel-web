import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { SEO_FIELD } from '#kestrel/collections-ui'
import { toRaw } from 'vue'
import { valuesEqual } from './edit-form'
import { isEmptyValue } from './kestrel/empty-value'
import { dropEmpty, hasDefault, isBlank } from './revision-normalize'

type Values = Record<string, unknown>
type Fields = Record<string, SerializedField>

export interface FormShape {
  fields: Fields
  blocksField: string
  blockFields: Record<string, Fields>
}

export type FieldContentEqual = (key: string, a: unknown, b: unknown) => boolean

/** Whether a field holds a text, which counts as empty text once an editor clears it. */
export const isTextField = (field: SerializedField): boolean => field.type === 'text' || field.type === 'richtext'

const isRecord = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const recordOf = (value: unknown): Values | undefined =>
  isRecord(value) ? value : isEmptyValue(value) ? {} : undefined
const listOf = (value: unknown): unknown[] | undefined =>
  Array.isArray(value) ? value : isEmptyValue(value) ? [] : undefined

function everyMember(a: Values, b: Values, equal: (name: string) => boolean): boolean {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(equal)
}

/**
 * Compares two values of one field by what they hold: an empty text, `null` and a missing member are one content, in a
 * row, a link and the texts for search engines too. A block prop whose field has a default counts as another content
 * while it is not stored. A JSON value and one of a type of the project count exactly.
 * It remembers each pair of objects it found equal, so it is sound only for values that are replaced as a whole.
 */
export function fieldContentEqual(shape: () => FormShape): FieldContentEqual {
  const equalPairs = new WeakMap<object, WeakSet<object>>()

  function remembered(a: unknown, b: unknown, compare: () => boolean): boolean {
    if (a === b) return true
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return compare()
    const known = equalPairs.get(a)
    if (known?.has(b)) return true
    if (!compare()) return false
    if (known) known.add(b)
    else equalPairs.set(a, new WeakSet([b]))
    return true
  }

  function sameLists(left: unknown, right: unknown, equal: (x: unknown, y: unknown) => boolean): boolean {
    const [a, b] = [listOf(left), listOf(right)]
    if (a === undefined || b === undefined) return valuesEqual(left, right)
    return (
      a.length === b.length &&
      a.every((entry, index) => remembered(toRaw(entry), toRaw(b[index]), () => equal(entry, b[index])))
    )
  }

  function sameRows(field: SerializedField, left: unknown, right: unknown): boolean {
    const fields = boundaryCast<Fields | undefined>(field.options?.fields, 'json') ?? {}
    return sameLists(left, right, (x, y) => {
      const [a, b] = [recordOf(x), recordOf(y)]
      return a !== undefined && b !== undefined
        ? everyMember(a, b, (name) => sameValue(fields[name], a[name], b[name]))
        : valuesEqual(x, y)
    })
  }

  function sameTexts(left: unknown, right: unknown): boolean {
    const [a, b] = [recordOf(left), recordOf(right)]
    return (
      a !== undefined &&
      b !== undefined &&
      everyMember(a, b, (name) => (isEmptyValue(a[name]) && isEmptyValue(b[name])) || valuesEqual(a[name], b[name]))
    )
  }

  function sameValue(field: SerializedField | undefined, left: unknown, right: unknown): boolean {
    if (isEmptyValue(left) && isEmptyValue(right)) return true
    if (field?.type === 'repeater') return sameRows(field, left, right)
    if (field?.type === 'link' && isRecord(left) && isRecord(right)) return sameTexts(left, right)
    if (field?.type === 'dateRange' && isBlank(dropEmpty(left)) && isBlank(dropEmpty(right))) return true
    return valuesEqual(left, right)
  }

  function sameProps(fields: Fields, left: Values, right: Values): boolean {
    return everyMember(
      left,
      right,
      (name) =>
        ((left[name] === undefined) === (right[name] === undefined) || !hasDefault(fields[name])) &&
        sameValue(fields[name], left[name], right[name]),
    )
  }

  function sameBlocks(left: unknown, right: unknown): boolean {
    return sameLists(left, right, (x, y) => {
      if (!isRecord(x) || !isRecord(y)) return valuesEqual(x, y)
      const { props: xProps, slots: xSlots, ...xRest } = x
      const { props: yProps, slots: ySlots, ...yRest } = y
      const [a, b, aSlots, bSlots] = [recordOf(xProps), recordOf(yProps), recordOf(xSlots), recordOf(ySlots)]
      if (
        a === undefined ||
        b === undefined ||
        aSlots === undefined ||
        bSlots === undefined ||
        !valuesEqual(xRest, yRest)
      )
        return false
      return (
        sameProps(shape().blockFields[String(x.type)] ?? {}, a, b) &&
        everyMember(aSlots, bSlots, (name) => sameBlocks(aSlots[name], bSlots[name]))
      )
    })
  }

  return (key, left, right) => {
    const [a, b]: unknown[] = [toRaw(left), toRaw(right)]
    return remembered(a, b, () => {
      const { fields, blocksField } = shape()
      if (key === blocksField && blocksField !== '') return sameBlocks(a, b)
      const field = fields[key]
      return key === SEO_FIELD && field?.type === 'json' ? sameTexts(a, b) : sameValue(field, a, b)
    })
  }
}
