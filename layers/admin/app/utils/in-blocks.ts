/** Ids per request on the bulk media routes; the server refuses more. */
export const MEDIA_BLOCK_SIZE = 200

/** Splits a list into consecutive blocks of at most `size` entries. */
export function inBlocks<T>(list: readonly T[], size = MEDIA_BLOCK_SIZE): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
