import type { FieldDef, SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { Translate } from '../actions/types'
import { conflictValueText } from './conflict-values'
import { humanizeFieldName } from './humanize'
import { withoutTags } from './without-tags'

const BLOCK_END = /<\/(?:p|div|li|h[1-6]|blockquote|tr)>|<br\s*\/?>/gi
const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

/** The text of an HTML string without markup; the end of a paragraph, heading, list item or line break becomes a line break. */
export function htmlToText(html: string): string {
  return withoutTags(html.replace(BLOCK_END, '\n'))
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/(?<![ \t])[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The value of a field as the source view shows it, whole and without markup: texts as they are, rich text as plain
 * paragraphs, choices by their label, and a record or a list as the primitive values it holds. Empty when the field holds nothing.
 */
export function sourceText(
  t: Translate,
  lang: string,
  definition: FieldDef | SerializedField | undefined,
  value: unknown,
): string {
  const field = boundaryCast<SerializedField | undefined>(definition, 'json')
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'string') {
    if (field?.type === 'richtext') return htmlToText(value)
    return field?.type === 'choice' ? conflictValueText(t, lang, field, value) : value
  }
  if (typeof value === 'number' || typeof value === 'boolean') return conflictValueText(t, lang, field, value)
  if (Array.isArray(value)) {
    if (field?.type === 'choice') return conflictValueText(t, lang, field, value)
    return value
      .map((entry) => sourceText(t, lang, undefined, entry))
      .filter((text) => text !== '')
      .join('\n')
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .map(([key, entry]) => [key, sourceText(t, lang, undefined, entry)] as const)
      .filter(([, text]) => text !== '' && !text.includes('\n'))
      .map(([key, text]) => `${humanizeFieldName(key)}: ${text}`)
      .join('\n')
  }
  return ''
}
