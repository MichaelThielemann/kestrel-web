import { createDocument, getSchema } from '@tiptap/vue-3'
import type { Node as ProseNode, Schema } from '@tiptap/pm/model'
import { buildRichtextExtensions } from '../richtext-extensions'
import { resolveRichtextConfig } from '../richtext-options'

const NODE_KEYS: Readonly<Record<string, string>> = {
  bulletList: 'richtext.bulletList',
  orderedList: 'richtext.orderedList',
  blockquote: 'richtext.blockquote',
  codeBlock: 'richtext.codeBlock',
  horizontalRule: 'richtext.horizontalRule',
}

let everyFormat: Schema | undefined

function structuresOf(doc: ProseNode): Set<string> {
  const keys = new Set<string>()
  doc.descendants((node) => {
    const key = node.type.name === 'heading' ? `richtext.heading${node.attrs.level}` : NODE_KEYS[node.type.name]
    if (key) keys.add(key)
    if (node.marks.some(({ type }) => type.name === 'link')) keys.add('richtext.link')
  })
  return keys
}

/** The i18n keys of the formats of `html` that carry structure or an address and that the field with this `schema` does not offer. */
export function structuresNotOffered(schema: Schema, html: string): string[] {
  everyFormat ??= getSchema(buildRichtextExtensions(resolveRichtextConfig(undefined)))
  const kept = structuresOf(createDocument(html, schema))
  return [...structuresOf(createDocument(html, everyFormat))].filter((key) => !kept.has(key))
}
