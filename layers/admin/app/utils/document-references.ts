import fieldTypes from '#kestrel/field-types'
import type { Translate } from '../actions/types'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { blockReferences, heldReferences, type HeldReference } from '#kestrel-core/held-references'
import { placeName } from './gap-places'
import { hidingFields, pastHidden, pointerOf } from './hidden-place'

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

/** The files and entries the document holds, those of its fields first, then those of its blocks. */
export function documentReferences({ fields, values, blocksField, blocks }: DocumentForm): DocumentReference[] {
  const own = Object.fromEntries(Object.entries(fields).filter(([name]) => name !== blocksField))
  const inBlocks =
    blocksField === ''
      ? []
      : blockReferences(new Map(blocks.map((block) => [block.name, block])), values[blocksField], fieldTypes, [
          blocksField,
        ])
  return [...heldReferences(own, values, fieldTypes), ...inBlocks].map((held) => ({
    ...held,
    pointer: pointerOf(held.path),
    carrier: String(held.path[0]),
  }))
}

/** `references` by the field they stand in, in their order. */
export function byField(references: readonly DocumentReference[]): [DocumentReference, ...DocumentReference[]][] {
  const found = new Map<string, [DocumentReference, ...DocumentReference[]]>()
  for (const reference of references) {
    const group = found.get(reference.pointer)
    if (group) group.push(reference)
    else found.set(reference.pointer, [reference])
  }
  return [...found.values()]
}

/** The way to `reference` from the document or, in a block, from the block: a field, then the position of a row and a field of it, and so on. */
export function wayTo({ path, blockId }: DocumentReference): string[] {
  let from = 0
  if (blockId !== undefined) for (from = 2; path[from] === 'slots';) from += 3
  return path.slice(blockId === undefined ? 0 : from + 1).map(String)
}

/** The place of `reference` for a notice above the form; a hidden field leads where `pastHidden` says. */
export function referencePlace(
  reference: DocumentReference,
  form: DocumentForm,
  lang: string,
  t: Translate,
): ReferencePlace {
  const { hidden, pointer, item } = reference
  const name = placeName(pointer, form.values, { fields: form.fields, blocks: form.blocks }, lang, t)
  if (hidden === undefined)
    return { where: name, pointer: item === undefined ? pointer : `${pointer}/${item}`, hiddenBy: [] }
  const hiddenBy = hidingFields(hidden, lang)
  return {
    where: `${name} ${t('gaps.hiddenBy', { fields: hiddenBy.join(', ') })}`,
    pointer: pastHidden(hidden),
    hiddenBy,
  }
}
