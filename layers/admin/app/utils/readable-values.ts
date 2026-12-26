import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { flattenBlockTree } from './block-flatten'
import { BLOCK_ALIASES_FIELD } from './block-fields'
import { conflictValueText } from './conflict-values'
import { withPropDefaults } from './edit-form'
import { fieldLabel } from './field-label'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { subFieldsOf } from './sub-fields'
import { withoutTags } from './without-tags'

/** What `readableValues` needs to name fields, blocks and related things as the editor shows them. */
export interface ReadableContext {
  t: Translate
  lang: string
  fields: Record<string, SerializedField>
  blocksField: string
  blocks: readonly SerializedBlock[]
  /** The blocks the form holds and their language, to name the blocks that have an alias. */
  blockTree?: unknown
  locale?: string
  /** What the person calls the record or file behind an id, where the page knows it. */
  titleOf: (id: string) => string | undefined
  /** Whether the site has a search of its own, which the noindex control then names too. */
  searched?: boolean
}

const HIDDEN_KEYS = new Set(['id', 'type'])
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ENTITIES: Readonly<Record<string, string>> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'', '&nbsp;': ' ' }
const LINK_PARTS = ['url', 'email', 'tel', 'hash', 'label']
const SEO_LABELS: Readonly<Record<string, string>> = { title: 'seo.metaTitle', description: 'seo.metaDescription', noindex: 'seo.noindexLabel' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function plainLines(html: string): string {
  return withoutTags(html.replace(/<li(?=[\s>])/g, '- <li').replace(/<\/(p|h[1-6]|li|blockquote)>|<br\s*\/?>/g, '\n'))
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\n{2,}/g, '\n')
    .trim()
}

function indented(text: string): string {
  return text.split('\n').map((line) => `  ${line}`).join('\n')
}

function named(label: string, text: string): string {
  return text.includes('\n') || text.startsWith(' ') ? `${label}:\n${indented(text)}` : `${label}: ${text}`
}

function labelOf(context: ReadableContext, name: string, field: SerializedField | undefined): string {
  return fieldLabel(context.t, context.lang, name, field)
}

function entries(context: ReadableContext, value: Record<string, unknown>, fields: Record<string, SerializedField>): string[] {
  return Object.entries(value)
    .filter(([name, part]) => !HIDDEN_KEYS.has(name) && part !== null && part !== undefined && part !== '')
    .map(([name, part]) => named(labelOf(context, name, fields[name]), valueText(context, fields[name], part)))
}

function reference(context: ReadableContext, id: string): string {
  return context.titleOf(id) ?? context.t('account.change.reference')
}

function isLink(value: Record<string, unknown>): boolean {
  return value.type === 'internal' || value.type === 'external' || value.type === 'email' || value.type === 'tel'
}

function linkText(context: ReadableContext, value: Record<string, unknown>): string {
  const target = value.type === 'internal' && typeof value.id === 'string' ? [reference(context, value.id)] : []
  return [...target, ...LINK_PARTS.flatMap((part) => (typeof value[part] === 'string' && value[part] !== '' ? [value[part]] : []))].join(', ')
}

function valueText(context: ReadableContext, field: SerializedField | undefined, value: unknown): string {
  const type = field?.type
  if (typeof value === 'string') {
    if (type === 'relation' || type === 'media' || ID.test(value)) return value === '' ? '' : reference(context, value)
    if (type === 'richtext' || /^\s*<(p|h[1-6]|ul|ol|blockquote)[\s>]/.test(value)) return plainLines(value)
    return type === 'choice' || type === 'time' ? conflictValueText(context.t, context.lang, field, value) : value
  }
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === 'string')) return value.map((item) => valueText(context, field, item)).join(', ')
    const fields = subFieldsOf(field)
    return value.map((item, index) => (isRecord(item) ? `${index + 1}.\n${indented(entries(context, item, fields).join('\n'))}` : valueText(context, undefined, item))).join('\n')
  }
  if (isRecord(value) && isLink(value)) return linkText(context, value)
  if (isRecord(value) && type !== 'dateRange') return entries(context, value, subFieldsOf(field)).join('\n')
  return conflictValueText(context.t, context.lang, field, value)
}

function seoText(context: ReadableContext, value: Record<string, unknown>): string {
  return Object.entries(value)
    .filter(([name, part]) => name in SEO_LABELS && part !== '' && part !== null && part !== undefined)
    .map(([name, part]) => named(context.t(name === 'noindex' && context.searched === true ? 'seo.noindexLabelSearch' : SEO_LABELS[name] ?? name), valueText(context, undefined, part)))
    .join('\n')
}

function blockLabel(context: ReadableContext, type: string): string {
  return resolveLocalized(context.blocks.find((block) => block.name === type)?.label, context.lang) ?? humanizeFieldName(type)
}

function aliasesText(context: ReadableContext, value: unknown): string {
  const map = isRecord(value) && context.locale !== undefined ? value[context.locale] : undefined
  if (!isRecord(map)) return ''
  return (flattenBlockTree(context.blockTree) ?? []).flatMap((block, index) => {
    const alias = map[block.id]
    return typeof alias === 'string' && alias !== '' ? [named(context.t('revisions.diffBlockName', { block: blockLabel(context, block.type), position: index + 1 }), alias)] : []
  }).join('\n')
}

function blocksText(context: ReadableContext, value: unknown): string {
  if (!Array.isArray(value)) return ''
  return value.filter(isRecord).map((node) => {
    const definition = context.blocks.find((block) => block.name === node.type)
    const name = blockLabel(context, String(node.type))
    const fields = definition?.fields ?? {}
    const lines = entries(context, withPropDefaults(isRecord(node.props) ? node.props : {}, fields), fields)
    for (const nested of Object.values(isRecord(node.slots) ? node.slots : {})) {
      const inner = blocksText(context, nested)
      if (inner !== '') lines.push(inner)
    }
    return lines.length ? `${name}\n${indented(lines.join('\n'))}` : name
  }).join('\n')
}

/** A value as lines a person can read and copy, without a field that says what it is. */
export function readableValue(value: unknown, context: ReadableContext): string {
  return valueText(context, undefined, value)
}

/** Blocks as lines a person can read and copy: the type of each, then its values under their names. */
export function readableBlocks(blocks: unknown, context: ReadableContext): string {
  return blocksText(context, blocks)
}

/** The values of a form as lines a person can read and copy: each field under its name, rich text as plain lines and no ids. */
export function readableValues(values: Record<string, unknown>, context: ReadableContext): string {
  return Object.entries(values).map(([name, value]) => {
    if (name === context.blocksField) return `${context.t('editor.conflictBlocks')}:\n${indented(blocksText(context, value))}`
    const field = context.fields[name]
    if (name === 'seo' && isRecord(value) && Object.keys(subFieldsOf(field)).length === 0) return `${context.t('seo.sectionLabel')}:\n${indented(seoText(context, value))}`
    if (context.blocksField && name === BLOCK_ALIASES_FIELD) {
      const aliases = aliasesText(context, value)
      return aliases === '' ? named(labelOf(context, name, field), context.t('editor.conflictValueEmpty')) : `${labelOf(context, name, field)}:\n${indented(aliases)}`
    }
    const text = value === null || value === undefined || value === '' ? context.t('editor.conflictValueEmpty') : valueText(context, field, value)
    return named(labelOf(context, name, field), text)
  }).join('\n\n')
}
