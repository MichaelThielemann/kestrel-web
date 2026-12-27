/** Whether `needle` is one of the string values anywhere inside `value`, in arrays and plain objects at any depth; a string that only contains it does not count. */
export function holdsString(value: unknown, needle: string): boolean {
  if (typeof value === 'string') return value === needle
  if (Array.isArray(value)) return value.some((entry) => holdsString(entry, needle))
  if (value !== null && typeof value === 'object')
    return Object.values(value).some((entry) => holdsString(entry, needle))
  return false
}
