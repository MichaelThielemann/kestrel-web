import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(file: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style lang="scss" scoped>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelFieldMedia styles', () => {
  const css = compiledStyles('./Media.vue')

  it('greys the crop mark of a locked thumbnail', () => {
    expect(css).toMatch(
      /\.field-media__row-crop:disabled \.field-media__row-crop-mark[^{]*\{[^}]*color: var\(--k-disabled-text\)/,
    )
  })

  it('draws the invalid add button in the error colour', () => {
    expect(css).toMatch(
      /\.field-media__pick\[aria-invalid=true\]\s*\{[^}]*border-color: var\(--k-danger\)[^}]*box-shadow/,
    )
  })

  it('shows the focus ring on every focus of the invalid add button, also one that script sets', () => {
    expect(css).toMatch(
      /\.field-media__pick\[aria-invalid=true\]:focus\s*\{[^}]*outline: var\(--k-focus-width\) solid var\(--k-focus-ring\)/,
    )
  })
})
