import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

describe('KestrelUiButton focus ring', () => {
  const scssDir = fileURLToPath(new URL('../../assets/scss/', import.meta.url))
  const source = readFileSync(fileURLToPath(new URL('./Button.vue', import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const css = compileString(block.replace(/'(?:\.\.\/)+assets\/scss\/([^']+)'/g, `'${scssDir}$1'`), {
    loadPaths: [scssDir],
  }).css

  function bodies(selector: string): string[] {
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').trim().endsWith(selector))
      .map((m) => m[2] ?? '')
  }

  it('fills the gap between a filled button and its ring with the surface colour', () => {
    const [rule] = bodies('.ui-button:is(.ui-button--primary, .ui-button--danger-primary):focus-visible')
    expect(rule).toContain('box-shadow: 0 0 0 var(--k-focus-offset) var(--k-bg-surface)')
    expect(rule).not.toContain('outline')
  })

  it('leaves the ring itself to the shared focus rule, outside the button in the focus colour', () => {
    const base = readFileSync(fileURLToPath(new URL('../../assets/scss/_base.scss', import.meta.url)), 'utf8')
    expect(base).toMatch(
      /:focus-visible \{\s*outline: var\(--k-focus-width\) solid var\(--k-focus-ring\);\s*outline-offset: var\(--k-focus-offset\);/,
    )
  })

  it('draws the ring of a loading filled button inside the border', () => {
    const [rule] = bodies(
      '.ui-button:is(.ui-button--primary, .ui-button--danger-primary).ui-button--loading:focus-visible',
    )
    expect(rule).toContain('outline-offset: calc(-1 * var(--k-focus-width))')
  })
})
