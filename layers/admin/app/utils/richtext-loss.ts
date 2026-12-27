import { createDocument, getHTMLFromFragment } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import { cleaningLoss, type CleanedPart } from './richtext/cleaned-content'
import { bodyOf, goneFrom, removesAnything } from './richtext/gone-content'
import { droppedLinks, notLinkedAgain, type TextLink } from './richtext/link-url'
import { isNumbering } from './richtext/list-numbering'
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
  /** Whether the text holds an alignment, which the server takes out. */
  alignment: boolean
  /** Links whose address has a scheme the sanitizer refuses, in a field that offers links; a save drops the address and keeps the words. */
  links: TextLink[]
  /** What the server takes out of the text with every save that sends it, changed or not. */
  cleaned: CleanedPart[]
}

/** The HTML the editor with this `schema` writes for stored HTML nobody changed. */
export function writtenHtml(schema: Schema, html: string): string {
  return getHTMLFromFragment(createDocument(editableHtml(html), schema, PARSE_STORED).content, schema)
}

/** Compares the stored HTML with what the field's editor makes of it, place by place; null when nothing differs and the server takes nothing out. */
export function detectRichtextLoss(schema: Schema, html: string | null | undefined): RichtextLoss | null {
  if (!html) return null
  const written = bodyOf(writtenHtml(schema, html))
  const gone = goneFrom(bodyOf(html), written)
  const dropped = droppedLinks(html)
  const { formats = [], alignment = false, cleaned = [] } = cleaningLoss(html) ?? {}
  const loss = {
    ...gone,
    alignment,
    links: schema.marks.link ? dropped : [],
    formats: [
      ...gone.formats,
      ...formats.filter((format) => !isNumbering(format)),
      ...(schema.marks.link ? [] : dropped.map(() => 'richtext.link')),
    ],
    cleaned,
  }
  return removesAnything(loss) ? loss : null
}

/** What stays lost of the `loss` of the text `before` once it reads `after`: a link whose words were given an address the sanitizer keeps is not. */
export function stillLost(loss: RichtextLoss, before: string, after: string): RichtextLoss | null {
  const left = { ...loss, links: notLinkedAgain(loss.links, before, after) }
  return removesAnything(left) ? left : null
}
