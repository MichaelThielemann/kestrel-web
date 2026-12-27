import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function rule(file: string, selector: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const css = compileString(block.replace(/'(?:\.\.\/)+assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), {
    loadPaths: [SCSS_DIR],
  }).css
  const at = css.indexOf(`${selector} {`)
  return at === -1 ? '' : css.slice(at, css.indexOf('}', at))
}

describe('a popover taller than the room beside its trigger', () => {
  const popover = rule('./Popover.vue', '.ui-popover')

  it('scrolls within the viewport and shows that there is more', () => {
    expect(popover).toContain('max-block-size: var(--reka-popover-content-available-height')
    expect(popover).toContain('overflow-y: auto')
    expect(rule('./Popover.vue', '.ui-popover[data-more]::after')).toContain('position: sticky')
    expect(popover).toContain('background-color: var(--k-bg-surface)')
  })

  it('does not scroll a second time around content that fits itself into that room', () => {
    expect(rule('../BlockPickerDetails.vue', '.block-picker-details')).toContain(
      'max-block-size: calc(var(--reka-popover-content-available-height, 100vh) - 2 * (var(--k-space-8) + var(--k-line)))',
    )
  })

  it('shows at the list of failed blocks that it goes on', () => {
    expect(rule('../RenderFailureList.vue', '.render-failure__list[data-more]::after')).toContain('position: sticky')
  })
})
