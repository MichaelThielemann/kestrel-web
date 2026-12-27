import { compile } from 'sass'
import { describe, expect, it } from 'vitest'
import {
  PAIRS,
  THEMES,
  TOKENS,
  composite,
  contrast,
  measure,
  readThemes,
  tokenContrast,
  tokenThemes,
} from './token-contrast'

describe('token contrast', () => {
  const measurements = measure()

  it('measures every pair in the light, dark and both more-contrast themes', () => {
    expect(measurements.length).toBe(PAIRS.length * THEMES.length)
    expect(new Set(measurements.map((m) => m.theme))).toEqual(new Set(THEMES))
  })

  it('keeps every pair at or above its threshold', () => {
    const failed = measurements
      .filter((m) => !m.passes)
      .map((m) => `${m.theme} ${m.name}: ${m.ratio}:1 < ${m.threshold}:1`)
    expect(failed).toEqual([])
  })

  it.each(['label on danger', 'label on danger-hover', 'label on danger-active'])(
    'measures the %s pair in every theme and keeps it at its threshold',
    (name) => {
      const rows = measurements.filter((m) => m.name === name)
      expect(rows.map((m) => m.theme).sort()).toEqual([...THEMES].sort())
      expect(rows.filter((m) => !m.passes)).toEqual([])
    },
  )

  it('computes the WCAG ratio of known colours', () => {
    const white = { r: 255, g: 255, b: 255, a: 1 }
    const black = { r: 0, g: 0, b: 0, a: 1 }
    expect(contrast(white, black)).toBeCloseTo(21, 5)
    expect(contrast(white, white)).toBeCloseTo(1, 5)
    expect(contrast({ r: 250, g: 250, b: 250, a: 1 }, { r: 9, g: 9, b: 11, a: 1 })).toBeCloseTo(19.06, 1)
  })

  it('composites a translucent colour over its background before measuring', () => {
    const half = { r: 255, g: 255, b: 255, a: 0.5 }
    const black = { r: 0, g: 0, b: 0, a: 1 }
    expect(composite(half, black)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 })
    expect(contrast(half, black)).toBeCloseTo(contrast({ r: 127.5, g: 127.5, b: 127.5, a: 1 }, black), 5)
  })

  it('reads the custom properties of each theme block', () => {
    const themes = readThemes('.light { --a: #000; --b: #111 }\n.dark { --a: #000; --b: #fff }')
    expect(themes.dark).toEqual({ '--a': '#000', '--b': '#fff' })
    expect(themes.light).toEqual({ '--a': '#000', '--b': '#111' })
  })

  it('brings every secondary and muted text to 7:1 on the page and surfaces when more contrast is asked for', () => {
    const themes = tokenThemes()
    for (const theme of ['light-contrast', 'dark-contrast'] as const) {
      for (const background of ['--k-bg-canvas', '--k-bg-surface', '--k-bg-subtle', '--k-accent-tint']) {
        for (const foreground of ['--k-text', '--k-text-secondary', '--k-text-muted', '--k-accent']) {
          expect(
            tokenContrast(themes[theme] ?? {}, foreground, background),
            `${theme} ${foreground} on ${background}`,
          ).toBeGreaterThanOrEqual(7)
        }
      }
    }
  })

  it('keeps a disabled label visibly weaker than secondary text in both themes', () => {
    const themes = tokenThemes()
    for (const theme of ['light', 'dark'] as const) {
      expect(
        tokenContrast(themes[theme] ?? {}, '--k-disabled-text', '--k-text-secondary'),
        theme,
      ).toBeGreaterThanOrEqual(1.4)
    }
  })

  it('keeps a disabled danger-ghost label visibly weaker than the active danger text in both themes', () => {
    const themes = tokenThemes()
    for (const theme of ['light', 'dark'] as const) {
      expect(tokenContrast(themes[theme] ?? {}, '--k-disabled-text', '--k-danger-text'), theme).toBeGreaterThanOrEqual(
        1.4,
      )
    }
  })

  it('switches the theme on the admin root and its portal by attribute and system preference, and contrast by system preference only', () => {
    const css = compile(TOKENS.replace('_tokens.scss', '_theme.scss')).css
    expect(css).toContain(
      ':root[data-theme=dark] :is(.admin, .admin-portal),\n:is(.admin, .admin-portal)[data-theme=dark]',
    )
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:is\(\.admin, \.admin-portal\):not\(\[data-theme\]\)/,
    )
    expect(css).toMatch(
      /@media \(prefers-contrast: more\)\s*\{\s*:is\(\.admin, \.admin-portal\):not\(\[data-theme=dark\]\)/,
    )
    expect(css).toMatch(
      /@media \(prefers-contrast: more\) and \(prefers-color-scheme: dark\)\s*\{\s*:is\(\.admin, \.admin-portal\):not\(\[data-theme\]\)/,
    )
    expect(css).not.toContain('data-contrast')
    expect(css).not.toMatch(/(^|\n)(:root|html|body)\s*\{/)
  })
})
