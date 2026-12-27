import { titleText } from '#kestrel-core/app/utils/title-text'
import { columnField, type ListColumn } from './list-columns'
import { resolveLocalized } from './localized'
import { ADMIN_DATE_TIME } from './date-format'
import { textOf } from '#kestrel-core/text-of'

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>()

function dateTimeIn(adminLang: string | undefined): Intl.DateTimeFormat {
  const key = adminLang ?? ''
  let format = dateTimeFormats.get(key)
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat(adminLang, ADMIN_DATE_TIME)
    } catch {
      format = new Intl.DateTimeFormat('en', ADMIN_DATE_TIME)
    }
    dateTimeFormats.set(key, format)
  }
  return format
}

/** The path in `locale`, or the only path of a model without locales; empty where the page has none in that locale. */
export function pathIn(paths: unknown, locale: string | undefined): string {
  if (typeof paths !== 'object' || paths === null) return ''
  const entries = Object.entries(paths)
  const value: unknown =
    locale !== undefined && Object.hasOwn(paths, locale)
      ? Reflect.get(paths, locale)
      : entries.length === 1
        ? entries[0]?.[1]
        : undefined
  return typeof value === 'string' ? value : ''
}

/** `locale` is the content language that picks the path; `adminLang` is the language the dates are written in. */
export function cellDisplay(
  col: ListColumn,
  row: Record<string, unknown>,
  locale?: string,
  adminLang?: string,
): string {
  if (col.key === 'path') return pathIn(row._paths, locale)
  const value = row[columnField(col)]
  if (col.key === 'updatedAt' && typeof value === 'number') return dateTimeIn(adminLang).format(new Date(value))
  if (value == null) return ''
  return textOf(value)
}

export function columnLabel(col: ListColumn, t: (key: string) => string, adminLang: string): string {
  return resolveLocalized(col.label, adminLang) ?? t(col.labelKey)
}

export function stringOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function rowLabel(row: Record<string, unknown>): string {
  return titleText(row.title) || stringOrEmpty(row.slug) || `#${String(row.id)}`
}
