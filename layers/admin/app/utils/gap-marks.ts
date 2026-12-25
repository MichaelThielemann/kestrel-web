import { boundaryCast } from '#kestrel/cast'
import { formGaps, type FormDefinitions } from '#kestrel-core/app/utils/form-gaps'
import { blockErrorFromPointer } from './edit-form'
import { insert, type RowErrorMap } from './row-errors'
import type { BlockRow } from './block-tree'
import type { Translate } from '../actions/types'

export interface GapMark { field?: string, message: string, path?: string[] }

/** Where the empty required places of a form are marked: its own fields, its repeater rows and its blocks. */
export interface GapMarks {
  fields: string[]
  rows: Record<string, RowErrorMap>
  blocks: Map<string, GapMark[]>
}

export type MarkedForm = FormDefinitions

function fieldIn(fields: FormDefinitions['fields'], path: readonly string[]): FormDefinitions['fields'][string] | undefined {
  const [name = '', , ...deeper] = path
  const field = fields[name]
  return path.length <= 1 ? field : fieldIn(boundaryCast<FormDefinitions['fields']>(field?.options?.fields ?? {}, 'json'), deeper)
}

/**
 * The place a form marks for `path` into the rows of its repeater `name`: a row, or the field of a row that holds the
 * refused value; `null` where the path leads to no field of a row.
 */
export function rowPlace(fields: FormDefinitions['fields'], name: string, path: readonly string[]): string[] | null {
  for (const [at, part] of path.entries()) {
    if (at % 2 === 0) {
      if (!/^\d+$/.test(part)) return null
      continue
    }
    const place = path.slice(0, at + 1)
    const field = fieldIn(fields, [name, ...place])
    if (field === undefined) return null
    if (field.type !== 'repeater') return place
  }
  return [...path]
}

function fieldAt(form: MarkedForm, blocks: BlockRow[], path: readonly string[]) {
  const [name = '', index, ...rest] = path
  if (name !== form.blocksField) return fieldIn(form.fields, path)
  let block = blocks[Number(index)]
  while (rest[0] === 'slots') {
    const [, slot = '', at] = rest.splice(0, 3)
    block = boundaryCast<BlockRow[] | undefined>(block?.slots?.[slot], 'json')?.[Number(at)]
  }
  return fieldIn(form.blocks.find((def) => def.name === block?.type)?.fields ?? {}, rest.slice(1))
}

function places(paths: readonly string[], form: MarkedForm, blocks: BlockRow[]): [path: string, oneEnd: boolean][] {
  const found = new Map<string, number>()
  const ranges = new Set<string>()
  for (const path of paths) {
    const segments = path.split('/').slice(1)
    const end = segments.at(-1)
    const range = (end === 'from' || end === 'to') && fieldAt(form, blocks, segments.slice(0, -1))?.type === 'dateRange'
    const at = range ? path.slice(0, path.lastIndexOf('/')) : path
    if (range) ranges.add(at)
    found.set(at, (found.get(at) ?? 0) + 1)
  }
  return [...found].map(([path, ends]) => [path, ranges.has(path) && ends === 1])
}

export function gapMarks(paths: readonly string[], form: MarkedForm, blocks: BlockRow[], t: Translate, lang: string | undefined): GapMarks {
  const marks: GapMarks = { fields: [], rows: {}, blocks: new Map() }
  for (const [path, oneEnd] of places(paths, form, blocks)) {
    const [name = '', ...rest] = path.split('/').slice(1)
    const message = t(oneEnd ? 'validation.dateRangeBothEnds' : 'validation.required')
    if (name === form.blocksField && rest.length) {
      const place = blockErrorFromPointer(t, lang, blocks, { pointer: `/${rest.join('/')}`, message, worded: true })
      if (!place) continue
      const inRows = Number.isInteger(Number(place.path?.[0]))
      marks.blocks.set(place.blockId, [...(marks.blocks.get(place.blockId) ?? []), { field: place.field, message, ...(inRows ? { path: place.path } : {}) }])
    } else if (!rest.length) {
      marks.fields.push(name)
    } else if (form.fields[name]?.type === 'repeater') {
      insert(marks.rows[name] ??= {}, rest, message)
    } else if (!marks.fields.includes(name)) {
      marks.fields.push(name)
    }
  }
  return marks
}

export function nestedGaps(form: FormDefinitions, values: Record<string, unknown>, blocks: BlockRow[], t: Translate, lang: string | undefined): GapMarks {
  return gapMarks(formGaps(form, values).paths.filter((path) => path.split('/').length > 2), form, blocks, t, lang)
}

/** The JSON Pointers of the blocks `ids`, from the list of blocks down. */
export function blockPointers(blocks: BlockRow[], ids: ReadonlySet<string>, base = ''): string[] {
  return blocks.flatMap((block, index) => {
    const at = `${base}/${index}`
    const nested = Object.entries(block.slots ?? {}).flatMap(([slot, children]) => (Array.isArray(children) ? blockPointers(boundaryCast<BlockRow[]>(children, 'json'), ids, `${at}/slots/${slot}`) : []))
    return ids.has(block.id) ? [at, ...nested] : nested
  })
}
