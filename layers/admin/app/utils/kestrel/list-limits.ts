/** Page sizes the lists can offer; a list shows those its route accepts. */
export const PER_PAGE_CANDIDATES = [25, 50, 100, 200, 250, 500] as const

export const DEFAULT_PER_PAGE = 25

/** The maximum assumed for a route that declares none: the default `maxLimit` of the content and media modules. */
export const FALLBACK_MAX_LIMIT = 200

/** The candidate sizes at most `maxLimit`; a maximum below the smallest candidate offers itself alone. */
export function perPageOptionsFor(maxLimit: number | undefined = FALLBACK_MAX_LIMIT): number[] {
  const fitting = PER_PAGE_CANDIDATES.filter((n) => n <= maxLimit)
  return fitting.length > 0 ? fitting : [Math.max(1, Math.floor(maxLimit))]
}

/** The largest page size a list offers, which is also the most entries an action without a job takes. */
export const largestPerPage = (maxLimit?: number): number => Math.max(...perPageOptionsFor(maxLimit))

/** Keeps a whole page size from 1 up to the largest offered size, reduces a larger one to it and gives the default for a value that is no number from 1 up. */
export function clampPerPage(n: unknown, maxLimit: number | undefined = FALLBACK_MAX_LIMIT): number {
  const largest = largestPerPage(maxLimit)
  const v = Number(n)
  if (!Number.isFinite(v) || v < 1) return Math.min(DEFAULT_PER_PAGE, largest)
  return Math.min(largest, Math.floor(v))
}

/** The page size a remembered choice stands for in a list: the size itself where the list offers it, the largest offered size where only other lists offer it, else `undefined`. */
export function rememberedPerPage(
  stored: unknown,
  maxLimit: number | undefined = FALLBACK_MAX_LIMIT,
): number | undefined {
  const offered = perPageOptionsFor(maxLimit)
  const size = typeof stored === 'string' ? Number(stored) : stored
  if (typeof size !== 'number') return undefined
  if (offered.includes(size)) return size
  return PER_PAGE_CANDIDATES.some((candidate) => candidate === size) ? Math.max(...offered) : undefined
}
