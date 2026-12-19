import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(path: string): string {
  const source = readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'(?:\.\.\/)+assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

function ruleBodies(css: string, needle: string): string {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] ?? '').includes(needle)).map((m) => m[2] ?? '').join('\n')
}

describe.each([
  ['the kit menu', '../ui/Menu.vue', '.ui-menu__item'],
  ['the account menu', '../AdminAccount.vue', '.admin-account__item'],
])('%s item focus', (_name, path, item) => {
  const css = compiledStyles(path)

  it('draws the keyboard focus ring inwards in the focus colour', () => {
    const ring = ruleBodies(css, `${item}:focus-visible`)
    expect(ring).toContain('outline: var(--k-focus-width) solid var(--k-focus-ring)')
    expect(ring).toContain('outline-offset: calc(-1 * var(--k-focus-width))')
  })

  it('keeps the highlighted row from removing the outline', () => {
    expect(ruleBodies(css, `${item}[data-highlighted]`)).not.toContain('outline')
  })
})
