/** Items per line that spread `count` items of at least `minimum` width over the fewest lines of `width`, or `null` without a width. */
export function evenColumns(width: number, minimum: number, count: number): number | null {
  if (width <= 0 || count <= 0) return null
  const fit = Math.max(1, Math.floor(width / minimum))
  return Math.ceil(count / Math.ceil(count / fit))
}
