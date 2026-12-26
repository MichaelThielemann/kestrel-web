import { createDocument, getHTMLFromFragment } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import { bodyOf, goneFrom, removesAnything } from './richtext/gone-content'
import { droppedLinks, notLinkedAgain, type TextLink } from './richtext/link-url'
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
  /** Links whose address has a scheme the sanitizer refuses, in a field that offers links; a save drops the address and keeps the words. */
  links: TextLink[]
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
  const gone = goneFrom(bodyOf(html), written)
  const dropped = droppedLinks(html)
  const loss = { ...gone, alignment: isAligned(written), ...(schema.marks.link ? { links: dropped } : { formats: [...gone.formats, ...dropped.map(() => 'richtext.link')] }) }
  return loss.alignment || removesAnything(loss) ? loss : null
}

/** What stays lost of the `loss` of the text `before` once it reads `after`: a link whose words were given an address the sanitizer keeps is not. */
export function stillLost(loss: RichtextLoss, before: string, after: string): RichtextLoss | null {
  const left = { ...loss, links: notLinkedAgain(loss.links, before, after) }
  return left.alignment || removesAnything(left) ? left : null
}
