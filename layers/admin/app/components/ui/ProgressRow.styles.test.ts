import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))
const source = readFileSync(fileURLToPath(new URL('./ProgressRow.vue', import.meta.url)), 'utf8')
const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
const css = compileString(block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), { loadPaths: [SCSS_DIR] }).css
const narrow = /@container \(max-width: 28rem\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''

const rule = (within: string, selector: string): string => new RegExp(`\\.${selector} \\{([^}]*)\\}`).exec(within)?.[1] ?? ''

describe('KestrelUiProgressRow styles in a narrow container', () => {
  it('keeps the detail beside the name and wraps it only when it does not fit', () => {
    expect(rule(narrow, 'ui-progress-row__line')).toContain('flex-wrap: wrap')
    expect(rule(narrow, 'ui-progress-row__meta')).not.toMatch(/100%/)
    expect(rule(narrow, 'ui-progress-row__line')).toContain('row-gap: var(--k-space-2)')
  })

  it('aligns the leading picture with the line of the name', () => {
    expect(rule(narrow, 'ui-progress-row__leading')).toContain('align-self: start')
    expect(narrow).toMatch(/__leading ~ [^{]*\.ui-progress-row__main \{[^}]*align-self: start/)
  })
})
