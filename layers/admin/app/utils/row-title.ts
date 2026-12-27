import { fieldIs, type FieldDef, type LinkValue } from '#kestrel-admin/types/kestrel'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { formatFieldDate } from '#kestrel-core/app/utils/field-date'
import { richtextWords } from './block-tree'
import { resolveFieldComponent } from './field-registry'
import { datetimePrecision, isDatetimeField } from './kestrel/datetime-value'
import { resolveLocalized } from './localized'

/** What one field of a repeater row contributes to the row's header. */
export type RowPart =
  { kind: 'text'; text: string } | { kind: 'media'; ids: string[] } | { kind: 'link'; link: LinkValue }

const SHOWN = ['text', 'slug', 'richtext', 'media', 'link'] as const
type Shown = (typeof SHOWN)[number]

const isShown = (type: string | undefined): type is Shown => (SHOWN as readonly string[]).includes(type ?? '')

function shownAs(field: FieldDef): Shown | null {
  if (isShown(field.type)) return field.type
  if (resolveFieldComponent(field.type)) return null
  return isShown(field.storageType) ? field.storageType : null
}

function isLink(value: unknown): value is LinkValue {
  return typeof value === 'object' && value !== null && 'type' in value
}

function partOf(kind: Shown, value: unknown): RowPart | null {
  if (kind === 'link') return isLink(value) ? { kind: 'link', link: value } : null
  if (kind === 'media') {
    const ids = (Array.isArray(value) ? value : [value]).filter(
      (id): id is string => typeof id === 'string' && id !== '',
    )
    return ids.length ? { kind: 'media', ids } : null
  }
  if (typeof value !== 'string') return null
  const text = kind === 'richtext' ? richtextWords(value) : value.replace(/\s+/g, ' ').trim()
  return text ? { kind: 'text', text } : null
}

function filled(fields: Record<string, FieldDef>, row: Record<string, unknown>): { name: string; part: RowPart }[] {
  return Object.entries(fields).flatMap(([name, field]) => {
    const kind = shownAs(field)
    const part = kind && isFieldVisible(field, row) ? partOf(kind, row[name]) : null
    return part ? [{ name, part }] : []
  })
}

/** The words that name a repeater row: those of its first shown text-like field that holds any, else `''`. */
export function rowTitle(fields: Record<string, FieldDef>, row: Record<string, unknown>): string {
  for (const { part } of filled(fields, row)) if (part.kind === 'text') return part.text
  return ''
}

function plainValue(field: FieldDef, value: unknown, lang: string): string {
  if (value === field.default) return ''
  if (fieldIs(field, 'choice')) {
    const choice = field.options.choices.find((entry) => entry.value === value)
    return choice ? resolveLocalized(choice.label, lang) || choice.value : ''
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  if (isDatetimeField(field)) return formatFieldDate(value, lang, datetimePrecision(field))
  return field.type === 'number' ? new Intl.NumberFormat(lang).format(value) : ''
}

/** What names a repeater row in its header: `rowTitle`, else the label of a choice, a number, a date or a file. */
export function rowHeading(
  fields: Record<string, FieldDef>,
  row: Record<string, unknown>,
  lang: string,
): RowPart | null {
  const title = rowTitle(fields, row)
  if (title) return { kind: 'text', text: title }
  for (const [name, field] of Object.entries(fields)) {
    if (!isFieldVisible(field, row) || resolveFieldComponent(field.type)) continue
    const text = plainValue(field, row[name], lang)
    if (text) return { kind: 'text', text }
  }
  return filled(fields, row).find(({ part }) => part.kind === 'media')?.part ?? null
}

/** What tells rows of one title apart: the first shown field with content other than the one `rowTitle` takes. */
export function rowSummary(fields: Record<string, FieldDef>, row: Record<string, unknown>): RowPart | null {
  const parts = filled(fields, row)
  const title = parts.find(({ part }) => part.kind === 'text') ?? parts.find(({ part }) => part.kind === 'media')
  return parts.find((entry) => entry !== title)?.part ?? null
}
