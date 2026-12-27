import { describe, expect, it } from 'vitest'
import { sitePath, withoutTrailingSlashes } from './site-path'

const cpuMs = (run: () => void): number => {
  const before = process.cpuUsage()
  run()
  const { user, system } = process.cpuUsage(before)
  return (user + system) / 1000
}

describe('sitePath', () => {
  it.each([
    ['/', '/'],
    ['/about', '/about'],
    ['/about/', '/about'],
    ['/en/', '/en'],
    ['/en/about/', '/en/about'],
    ['/about///', '/about'],
    ['///', '/'],
    ['', '/'],
  ])('maps %s to %s', (input, expected) => {
    expect(sitePath(input)).toBe(expected)
  })

  it.each(['/about/index.html', '/index.html', '/en/about/index.html'])(
    'keeps %s, which is a file path and no page path',
    (input) => {
      expect(sitePath(input)).toBe(input)
    },
  )

  it('leaves the empty string of the root where the slashes alone are taken off', () => {
    expect(['/', '', '/base/', '/base//', '/base'].map(withoutTrailingSlashes)).toEqual([
      '',
      '',
      '/base',
      '/base',
      '/base',
    ])
  })

  it('reads a path with a long run of slashes inside in the time its length takes', () => {
    const path = `${'/'.repeat(1 << 16)}b`
    expect(
      cpuMs(() => {
        expect(sitePath(path)).toBe(path)
      }),
    ).toBeLessThan(500)
  })
})
