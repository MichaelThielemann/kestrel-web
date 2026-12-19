import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(file: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelUiNumberInput styles', () => {
  const css = compiledStyles('./NumberInputControl.vue')

  it.each(['.ui-number', '.ui-number-wrap__input'])('hides the native spin buttons of %s and leaves the arrow keys alone', (selector) => {
    expect(css).toMatch(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{[^}]*appearance: textfield`))
    expect(css).toContain(`${selector}::-webkit-inner-spin-button`)
    expect(css).toContain(`${selector}::-webkit-outer-spin-button`)
  })
})
