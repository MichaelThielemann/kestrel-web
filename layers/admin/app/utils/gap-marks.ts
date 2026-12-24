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

export interface MarkedForm {
  fields: FormDefinitions['fields']
  blocksField?: string
}

export function gapMarks(paths: readonly string[], form: MarkedForm, blocks: BlockRow[], t: Translate, lang: string | undefined): GapMarks {
  const marks: GapMarks = { fields: [], rows: {}, blocks: new Map() }
  for (const path of paths) {
    const [name = '', ...rest] = path.split('/').slice(1)
    if (name === form.blocksField && rest.length) {
      const range = rest.at(-1) === 'from' || rest.at(-1) === 'to'
      const message = t(range ? 'validation.dateRangeBothEnds' : 'validation.required')
      const place = blockErrorFromPointer(t, lang, blocks, { pointer: `/${rest.join('/')}`, message })
      if (!place) continue
      const inRows = Number.isInteger(Number(place.path?.[0]))
      marks.blocks.set(place.blockId, [...(marks.blocks.get(place.blockId) ?? []), { field: place.field, message, ...(inRows ? { path: place.path } : {}) }])
    } else if (!rest.length) {
      marks.fields.push(name)
    } else if (form.fields[name]?.type === 'repeater') {
      insert(marks.rows[name] ??= {}, rest, t('validation.required'))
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
