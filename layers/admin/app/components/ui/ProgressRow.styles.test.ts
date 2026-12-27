import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))
const source = readFileSync(fileURLToPath(new URL('./ProgressRow.vue', import.meta.url)), 'utf8')
const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
const css = compileString(block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), {
  loadPaths: [SCSS_DIR],
}).css
const narrow = /@container \(max-width: 28rem\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''

const rule = (within: string, selector: string): string =>
  new RegExp(`\\.${selector} \\{([^}]*)\\}`).exec(within)?.[1] ?? ''

describe('KestrelUiProgressRow styles in a narrow container', () => {
  it('keeps the detail beside the name and wraps it only when it does not fit', () => {
    expect(rule(narrow, 'ui-progress-row__line')).toContain('flex-wrap: wrap')
    expect(rule(narrow, 'ui-progress-row__meta')).not.toMatch(/100%/)
    expect(rule(narrow, 'ui-progress-row__line')).toContain('row-gap: var(--k-space-2)')
  })

  it('leaves the leading picture at the line of the name', () => {
    expect(rule(narrow, 'ui-progress-row__leading')).not.toContain('align-self: center')
  })
})

describe('KestrelUiProgressRow styles', () => {
  it('holds picture, status and actions at the line of the name, however far the text below grows', () => {
    expect(rule(css, 'ui-progress-row__body')).toContain('align-items: start')
    expect(rule(css, 'ui-progress-row--boxed')).toContain('--_box: 2rem')
    expect(rule(css, 'ui-progress-row__line')).toContain(
      'padding-block: calc((var(--_box, var(--k-leading-md)) - var(--k-leading-md)) / 2)',
    )
    expect(rule(css, 'ui-progress-row__status')).toContain('min-block-size: var(--_box, 0)')
    expect(rule(css, 'ui-progress-row__actions')).toContain('min-block-size: 2rem')
  })
})
