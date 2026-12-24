import { formGaps, type FormDefinitions } from '#kestrel-core/app/utils/form-gaps'
import { blockErrorFromPointer } from './edit-form'
import { insert, type RowErrorMap } from './row-errors'
import type { BlockRow } from './block-tree'
import type { Translate } from '../actions/types'

export interface GapMark { field?: string, message: string, path?: string[] }

/** The empty required places of a form below its own fields: inside repeater rows, date ranges and blocks. */
export interface NestedGaps {
  rows: Record<string, RowErrorMap>
  blocks: Map<string, GapMark[]>
}

export function nestedGaps(form: FormDefinitions, values: Record<string, unknown>, blocks: BlockRow[], t: Translate, lang: string | undefined): NestedGaps {
  const found: NestedGaps = { rows: {}, blocks: new Map() }
  for (const path of formGaps(form, values).paths) {
    const [name = '', ...rest] = path.split('/').slice(1)
    if (!rest.length) continue
    if (name === form.blocksField) {
      const range = rest.at(-1) === 'from' || rest.at(-1) === 'to'
      const message = t(range ? 'validation.dateRangeBothEnds' : 'validation.required')
      const place = blockErrorFromPointer(t, lang, blocks, { pointer: `/${rest.join('/')}`, message })
      if (!place) continue
      const inRows = Number.isInteger(Number(place.path?.[0]))
      found.blocks.set(place.blockId, [...(found.blocks.get(place.blockId) ?? []), { field: place.field, message, ...(inRows ? { path: place.path } : {}) }])
    } else if (form.fields[name]?.type === 'repeater') {
      insert(found.rows[name] ??= {}, rest, t('validation.required'))
    }
  }
  return found
}
