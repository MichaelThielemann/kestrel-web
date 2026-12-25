import { createDocument, getSchema } from '@tiptap/vue-3'
import type { Node as ProseNode, Schema } from '@tiptap/pm/model'
import { resolveRichtextConfig } from './richtext-options'
import { buildRichtextExtensions } from './richtext-extensions'
import { droppedLinkTexts } from './richtext/link-url'

/** What a field's editor would change when it opens stored content. `formats` are i18n keys of the offered formats the field does not allow. */
export interface RichtextLoss {
  formats: string[]
  alignment: boolean
  /** The words of links whose address has a scheme the sanitizer refuses; a save drops the address and keeps the words. */
  links: string[]
}

const MARK_KEYS: Record<string, string> = {
  bold: 'richtext.bold',
  italic: 'richtext.italic',
  underline: 'richtext.underline',
  strike: 'richtext.strikethrough',
  code: 'richtext.inlineCode',
  highlight: 'richtext.highlight',
  subscript: 'richtext.subscript',
  superscript: 'richtext.superscript',
  link: 'richtext.link',
}

const NODE_KEYS: Record<string, string> = {
  bulletList: 'richtext.bulletList',
  orderedList: 'richtext.orderedList',
  blockquote: 'richtext.blockquote',
  codeBlock: 'richtext.codeBlock',
  horizontalRule: 'richtext.horizontalRule',
}

/** The i18n keys of the formats that carry structure or an address and not only a look. */
export const STRUCTURE_FORMATS: ReadonlySet<string> = new Set([...[1, 2, 3, 4, 5, 6].map((level) => `richtext.heading${level}`), ...Object.values(NODE_KEYS), 'richtext.link'])

let fullSchema: Schema | undefined

function permissiveSchema(): Schema {
  fullSchema ??= getSchema(buildRichtextExtensions(resolveRichtextConfig(undefined)))
  return fullSchema
}

function usedFormats(doc: ProseNode): { formats: Set<string>; alignment: boolean } {
  const formats = new Set<string>()
  let alignment = false
  doc.descendants((node) => {
    const key = node.type.name === 'heading' ? `richtext.heading${node.attrs.level}` : NODE_KEYS[node.type.name]
    if (key) formats.add(key)
    const align: unknown = node.attrs.textAlign
    if (typeof align === 'string' && align !== '' && align !== 'left') alignment = true
    for (const mark of node.marks) {
      const markKey = MARK_KEYS[mark.type.name]
      if (markKey) formats.add(markKey)
    }
  })
  return { formats, alignment }
}

/** Compares how the stored HTML parses with every format available and with the field's own selection; null when nothing differs and nothing is stored that the page does not show. */
export function detectRichtextLoss(schema: Schema, html: string | null | undefined): RichtextLoss | null {
  if (!html) return null
  const offered = usedFormats(createDocument(html, permissiveSchema()))
  const kept = usedFormats(createDocument(html, schema))
  const formats = [...offered.formats].filter((key) => !kept.formats.has(key))
  const alignment = kept.alignment
  const links = droppedLinkTexts(html)
  return formats.length || alignment || links.length ? { formats, alignment, links } : null
}
