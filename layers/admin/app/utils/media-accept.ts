import { typeLabel, type MediaTypeFilter } from './library'

type Translate = (key: string, params?: Record<string, unknown>) => string

function filterOf(pattern: string): MediaTypeFilter {
  const major = pattern.slice(0, pattern.indexOf('/'))
  return major === 'image' || major === 'video' ? major : 'other'
}

/** The type filter the library starts on for `patterns`: the one filter every pattern falls under, else `all`. */
export function acceptTypeFilter(patterns: readonly string[] | null): MediaTypeFilter {
  if (patterns === null || !patterns.length) return 'all'
  const filters = new Set(patterns.map(filterOf))
  const [only] = filters
  return filters.size === 1 && only !== undefined ? only : 'all'
}

const WILDCARD_KEYS = {
  image: 'media.accept.images',
  video: 'media.accept.videos',
  audio: 'media.accept.audio',
} as const

function isWildcardType(major: string): major is keyof typeof WILDCARD_KEYS {
  return major in WILDCARD_KEYS
}

/** `patterns` for people: `video/*` as "videos", `video/mp4` as "MP4", an unfamiliar wildcard by its top-level type; joined into one list. */
export function acceptLabel(t: Translate, patterns: readonly string[]): string {
  const labels = patterns.map((pattern) => {
    const major = pattern.slice(0, pattern.indexOf('/'))
    if (pattern.endsWith('/*'))
      return isWildcardType(major) ? t(WILDCARD_KEYS[major]) : t('media.accept.typeFiles', { type: major })
    return typeLabel({ filename: '', contentType: pattern }, pattern)
  })
  return [...new Set(labels)].join(', ')
}
