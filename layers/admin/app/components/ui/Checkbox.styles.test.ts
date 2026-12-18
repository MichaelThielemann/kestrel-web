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

describe('KestrelUiCheckbox styles', () => {
  const forced = /@media \(forced-colors: active\) \{([\s\S]*?)\n\}/.exec(compiledStyles('./Checkbox.vue'))?.[1] ?? ''

  it('draws the border of a disabled box, ticked or not, in the system disabled colour in forced colors', () => {
    expect(forced).toMatch(/:disabled[^{]*\{\s*border-color: GrayText/)
    expect(forced).toMatch(/:checked[^{]*\{\s*border-color: GrayText/)
  })

  it('draws the tick in the system text colour, and in the disabled colour while disabled', () => {
    expect(forced).toMatch(/\.ui-checkbox::before\s*\{\s*background: CanvasText/)
    expect(forced).toMatch(/:checked[^{]*::before\s*\{\s*background: GrayText/)
  })
})
