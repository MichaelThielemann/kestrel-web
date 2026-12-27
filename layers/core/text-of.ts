/**
 * `value` as text: a primitive and a date as `String` gives it, an array as its items joined with commas, any other
 * object as its JSON instead of `[object Object]`. As JSON, a URL reads with quotes around it, a `RegExp`, an `Error`
 * and a `Map` read as `{}`, and a cyclic object throws.
 */
export function textOf(value: unknown): string {
  switch (typeof value) {
    case 'string':
      return value
    case 'number':
    case 'bigint':
    case 'boolean':
      return String(value)
    case 'undefined':
      return 'undefined'
    default:
      if (value === null) return 'null'
      if (value instanceof Date) return value.toString()
      if (Array.isArray(value))
        return value.map((item: unknown) => (item === null || item === undefined ? '' : textOf(item))).join(',')
      return JSON.stringify(value) ?? ''
  }
}
