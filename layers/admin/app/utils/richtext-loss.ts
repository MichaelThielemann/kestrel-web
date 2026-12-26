import { createDocument, getHTMLFromFragment } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import { bodyOf, goneFrom, removesAnything } from './richtext/gone-content'
import { droppedLinkTexts } from './richtext/link-url'
import { editableHtml, PARSE_STORED } from './richtext/stored-html'

/** A picture a save removes, by its alternative text, `''` for none, and the address it links to. */
export interface LostPicture {
  alt: string
  link?: string
}

/** What a field's editor would change when it opens stored content. */
export interface RichtextLoss {
  pictures: LostPicture[]
  /** How many tables become rows of text; their words are kept. */
  tables: number
  /** How many places a link can no longer lead to. */
  anchors: number
  /** The i18n key of the format for each place that loses one, whether the field does not offer it or cannot have it there; the words are kept. */
  formats: string[]
  alignment: boolean
  /** The words of links whose address has a scheme the sanitizer refuses; a save drops the address and keeps the words. */
  links: string[]
}

/** The HTML the editor with this `schema` writes for stored HTML nobody changed. */
export function writtenHtml(schema: Schema, html: string): string {
  return getHTMLFromFragment(createDocument(editableHtml(html), schema, PARSE_STORED).content, schema)
}

function isAligned(body: HTMLElement): boolean {
  return [...body.querySelectorAll<HTMLElement>('[style]')].some((element) => !['', 'left'].includes(element.style.textAlign))
}

/** Compares the stored HTML with what the field's editor makes of it, place by place; null when nothing differs and nothing is stored that the page does not show. */
export function detectRichtextLoss(schema: Schema, html: string | null | undefined): RichtextLoss | null {
  if (!html) return null
  const written = bodyOf(writtenHtml(schema, html))
  const loss = { ...goneFrom(bodyOf(html), written), alignment: isAligned(written), links: droppedLinkTexts(html) }
  return loss.alignment || removesAnything(loss) ? loss : null
}
