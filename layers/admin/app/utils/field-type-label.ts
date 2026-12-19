import { fieldTypeKey } from '../i18n/define'
import { humanizeFieldName } from './humanize'

/** Editor-facing name of a field type: the catalogue text under `field.type.<type>`, else the type name in readable form. */
export function fieldTypeLabel(type: string, t: (key: string) => string): string {
  const key = fieldTypeKey(type)
  const text = t(key)
  return text === key ? humanizeFieldName(type) : text
}
