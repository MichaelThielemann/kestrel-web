/**
 * Whether a field holds no value: `undefined`, `null`, `''` or `[]`. The one meaning of "empty" in the admin: a
 * required field refuses it, the `empty` operator of a condition tests for it, and a revision diff passes it over.
 */
export function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
}
