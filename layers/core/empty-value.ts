/**
 * Whether a field holds no value: `undefined`, `null`, `''` or `[]`. The one meaning of "empty" in the admin: a
 * required field refuses it, the `empty` operator of a condition tests for it, and a revision diff passes it over.
 * A default of a block prop that is empty in this sense gives the prop no value.
 * It is not the whole required rule: a field type may ask for more, as a required date range asks for both ends.
 */
export function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
}
