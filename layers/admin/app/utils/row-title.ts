import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { plainText } from './block-tree'

const TEXT_TYPES: readonly string[] = ['text', 'slug', 'richtext']

/** The words that name a repeater row: those of its first shown text-like field that holds any, else `''`. */
export function rowTitle(fields: Record<string, FieldDef>, row: Record<string, unknown>): string {
  for (const [name, field] of Object.entries(fields)) {
    if (!TEXT_TYPES.includes(field.storageType ?? field.type) || !isFieldVisible(field, row)) continue
    const value = row[name]
    if (typeof value !== 'string') continue
    const rich = fieldIs(field, 'richtext') || field.storageType === 'richtext'
    const text = rich ? plainText(value) : value.replace(/\s+/g, ' ').trim()
    if (text) return text
  }
  return ''
}
