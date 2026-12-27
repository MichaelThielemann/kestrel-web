import fieldTypes from '#kestrel/field-types'
import { blockHtml, heldHtml } from '#kestrel-core/held-html'
import type { DocumentForm } from '../document-references'
import { pointerOf } from '../hidden-place'
import type { RichtextLoss } from '../richtext-loss'
import { cleaningKeepsWords, cleaningLoss } from './cleaned-content'
import { together } from './gone-content'

/** A text of the form of which the server takes something out with the next save that sends it, although nobody changed the text. */
export interface CleanedText {
  /** The JSON Pointer of the field that holds the text in the document. */
  pointer: string
  /** The id of the block that holds the text, `null` for a field of the entry itself. */
  block: string | null
  text: string
  loss: RichtextLoss
  /** Whether every word of the text stays. */
  keepsWords: boolean
}

/** A field that holds such texts, with everything they lose. */
export type CleanedPlace = Pick<CleanedText, 'pointer' | 'loss' | 'keepsWords'>

/** Each field that `texts` name, once. */
export function cleanedPlaces(texts: readonly CleanedPlace[]): CleanedPlace[] {
  const byPlace = new Map<string, CleanedPlace[]>()
  for (const text of texts) byPlace.set(text.pointer, [...(byPlace.get(text.pointer) ?? []), text])
  return Array.from(byPlace, ([pointer, held]) => ({
    pointer,
    loss: together(held.map(({ loss }) => loss)),
    keepsWords: held.every(({ keepsWords }) => keepsWords),
  }))
}

type Read = Pick<CleanedText, 'loss' | 'keepsWords'> | null

/**
 * Reads the texts of a form the server stores in another way than they are, those of its fields first, then those of its
 * blocks. The reader keeps what it found out about the texts of the last form it read, since a form asks again with every
 * change.
 */
export function cleanedTextsReader(): (form: DocumentForm) => CleanedText[] {
  let known = new Map<string, Read>()
  const readText = (html: string): Read => {
    const loss = cleaningLoss(html)
    return loss === null ? null : { loss, keepsWords: cleaningKeepsWords(html, loss) }
  }

  return ({ fields, values, blocksField, blocks }) => {
    const own = Object.fromEntries(Object.entries(fields).filter(([name]) => name !== blocksField))
    const inBlocks =
      blocksField === ''
        ? []
        : blockHtml(new Map(blocks.map((block) => [block.name, block])), values[blocksField], fieldTypes, [blocksField])
    const texts = [...heldHtml(own, values, fieldTypes), ...inBlocks]
    const reads = new Map<string, Read>()
    for (const { html } of texts) {
      if (reads.has(html)) continue
      const before = known.get(html)
      reads.set(html, before === undefined ? readText(html) : before)
    }
    known = reads
    return texts.flatMap(({ path, html, blockId }) => {
      const read = reads.get(html) ?? null
      return read === null ? [] : [{ pointer: pointerOf(path), block: blockId ?? null, text: html, ...read }]
    })
  }
}
