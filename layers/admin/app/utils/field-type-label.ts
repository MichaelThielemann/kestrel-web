const BUILTIN_TYPES = new Set(['text', 'slug', 'richtext', 'number', 'boolean', 'datetime', 'choice', 'link', 'media', 'relation', 'repeater', 'json'])

/** i18n key of the editor-facing name of a field type; custom field types share one generic label. */
export function fieldTypeLabelKey(type: string): string {
  return BUILTIN_TYPES.has(type) ? `field.type.${type}` : 'field.type.custom'
}
