const EPSILON = 1

/**
 * The height at which a list of options ends when its content, `content` high, does not fit `limit`: the middle of the
 * last line of text that is still inside, so that the halved words show that the list goes on. `lines` are the middles
 * of the lines, measured from the top of the content, read only when they are needed. Nothing when everything fits or
 * no line is inside.
 */
export function cutHeight(content: number, limit: number, lines: () => readonly number[]): number | undefined {
  if (content - limit <= EPSILON) return undefined
  const inside = lines().filter((middle) => middle <= limit)
  return inside.length === 0 ? undefined : Math.round(Math.max(...inside))
}
