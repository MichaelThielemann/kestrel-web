import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { adminFaviconHref } from './admin-favicon'

const tokens = readFileSync(new URL('../assets/scss/_tokens.scss', import.meta.url), 'utf8')

function lightToken(name: string): string {
  return new RegExp(`'${name}': (#[0-9a-f]{6})`).exec(tokens)![1]!
}

describe('adminFaviconHref', () => {
  const svg = decodeURIComponent(adminFaviconHref().replace('data:image/svg+xml,', ''))

  it('is an SVG data URI', () => {
    expect(adminFaviconHref().startsWith('data:image/svg+xml,')).toBe(true)
    expect(svg.startsWith('<svg')).toBe(true)
  })

  it('draws the mark in the accent tile colours of the token set', () => {
    expect(svg).toContain(`fill="${lightToken('accent')}"`)
    expect(svg).toContain(`fill="${lightToken('on-accent')}"`)
  })
})
