import fieldTypes from '#kestrel/field-types'
import type { Translate } from '../actions/types'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { conditionFields } from '#kestrel-core/condition'
import { blockReferences, heldReferences, type HeldReference, type HiddenField, type ValuePath } from '#kestrel-core/held-references'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { labelOf, placeName } from './gap-places'

/** The document of an editor with the definitions of its fields and blocks. */
export interface DocumentForm {
  fields: Record<string, SerializedField>
  values: Record<string, unknown>
  /** The field that holds the blocks; empty where the document has none. */
  blocksField: string
  blocks: readonly SerializedBlock[]
}

/** A file or an entry a document holds, in a field, in a row or in a block. */
export interface DocumentReference extends HeldReference {
  /** The JSON Pointer of the field in the document. */
  pointer: string
  /** The field of the document it stands in, which a write carries as a whole. */
  carrier: string
  blockId?: string
}

/** A place in the words of the admin, with where a link to it leads. */
export interface ReferencePlace {
  /** The place and, where a condition hides it, the fields that decide on it. */
  where: string
  /** The JSON Pointer of the file in its list or of the field; for a hidden field, of the one that decides on it or else of what is on screen around it. */
  pointer: string
  /** The labels of the fields whose values hide the place. */
  hiddenBy: string[]
}

const pointerOf = (path: ValuePath) => path.map((part) => `/${String(part).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('')

/** The files and entries the document holds, those of its fields first, then those of its blocks. */
export function documentReferences({ fields, values, blocksField, blocks }: DocumentForm): DocumentReference[] {
  const own = Object.fromEntries(Object.entries(fields).filter(([name]) => name !== blocksField))
  const inBlocks = blocksField === '' ? [] : blockReferences(new Map(blocks.map((block) => [block.name, block])), values[blocksField], fieldTypes, [blocksField])
  return [...heldReferences(own, values, fieldTypes), ...inBlocks].map((held) => ({ ...held, pointer: pointerOf(held.path), carrier: String(held.path[0]) }))
}

function shownDecider({ field, beside, values }: HiddenField, passed: readonly SerializedField[] = []): string | undefined {
  const names = field.condition ? conditionFields(field.condition) : []
  const shown = names.find((name) => beside[name] && isFieldVisible(beside[name], values))
  if (shown !== undefined) return shown
  for (const name of names) {
    const next = beside[name]
    if (!next || passed.includes(next)) continue
    const found = shownDecider({ path: [name], field: next, beside, values }, [...passed, next])
    if (found !== undefined) return found
  }
  return undefined
}

function around(hidden: HiddenField): ValuePath {
  const { path } = hidden
  const decider = shownDecider(hidden)
  if (decider !== undefined) return [...path.slice(0, -1), decider]
  return path.length > 1 ? path.slice(0, path.at(-2) === 'props' ? -2 : -1) : path
}

/** The place of `reference` for a notice above the form. A hidden field leads to the field beside it that decides on it; where none is on screen, to its row or block, and one of the document itself to itself. */
export function referencePlace(reference: DocumentReference, form: DocumentForm, lang: string, t: Translate): ReferencePlace {
  const { hidden, pointer, item } = reference
  const name = placeName(pointer, form.values, { fields: form.fields, blocks: form.blocks }, lang, t)
  if (hidden === undefined) return { where: name, pointer: item === undefined ? pointer : `${pointer}/${item}`, hiddenBy: [] }
  const hiddenBy = [...new Set(hidden.field.condition ? conditionFields(hidden.field.condition) : [])].map((key) => labelOf(hidden.beside[key], key, lang))
  return { where: `${name} ${t('gaps.hiddenBy', { fields: hiddenBy.join(', ') })}`, pointer: pointerOf(around(hidden)), hiddenBy }
}
