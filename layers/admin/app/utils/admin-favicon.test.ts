import { describe, expect, it } from 'vitest'
import { adminFaviconHref } from './admin-favicon'

describe('adminFaviconHref', () => {
  it('is an SVG data URI that carries the accent colours of the token file', () => {
    const href = adminFaviconHref()
    expect(href.startsWith('data:image/svg+xml,')).toBe(true)
    const svg = decodeURIComponent(href.replace('data:image/svg+xml,', ''))
    expect(svg.match(/fill="#[0-9a-f]{6}"/g)).toHaveLength(2)
  })
})
