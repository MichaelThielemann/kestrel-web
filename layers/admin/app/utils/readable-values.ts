const HIDDEN_KEYS = new Set(['id', 'type'])

function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() === '' ? [] : [value]
  if (typeof value === 'number' || typeof value === 'boolean') return [String(value)]
  if (Array.isArray(value)) return value.flatMap(textsOf)
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, part]) => (HIDDEN_KEYS.has(key) ? [] : textsOf(part)))
}

/** The texts in the values of a form as lines a person can copy, each field under its name; block ids and types are left out. */
export function readableValues(values: Record<string, unknown>, nameOf: (field: string) => string): string {
  return Object.entries(values).map(([field, value]) => `${nameOf(field)}: ${textsOf(value).join('\n')}`).join('\n\n')
}
