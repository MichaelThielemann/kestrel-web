import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { acceptLabel, acceptTypeFilter } from './media-accept'

const t = (key: string, params?: Record<string, unknown>) => {
  const entry: unknown = Reflect.get(en, key)
  const text = typeof entry === 'string' ? entry : key
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))
}

describe('acceptTypeFilter', () => {
  it('starts on the one filter all patterns fall under', () => {
    expect(acceptTypeFilter(['image/*'])).toBe('image')
    expect(acceptTypeFilter(['video/mp4', 'video/webm'])).toBe('video')
    expect(acceptTypeFilter(['application/pdf', 'audio/*'])).toBe('other')
  })

  it('starts on all files without patterns or with patterns across filters', () => {
    expect(acceptTypeFilter(null)).toBe('all')
    expect(acceptTypeFilter([])).toBe('all')
    expect(acceptTypeFilter(['image/*', 'video/*'])).toBe('all')
  })
})

describe('acceptLabel', () => {
  it('names wildcards in words and exact types by their short label, each once', () => {
    expect(acceptLabel(t, ['video/*'])).toBe('videos')
    expect(acceptLabel(t, ['image/*', 'audio/*'])).toBe('images, audio files')
    expect(acceptLabel(t, ['video/mp4', 'video/webm', 'image/svg+xml'])).toBe('MP4, WEBM, SVG')
    expect(acceptLabel(t, ['font/*'])).toBe('font files')
  })
})
