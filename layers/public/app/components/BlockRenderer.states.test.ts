import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const source = readFileSync(fileURLToPath(new URL('./BlockRenderer.vue', import.meta.url)), 'utf8')
const css = compileString(/<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? '').css

const bodies = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] ?? '').split(',').some((part) => part.trim() === selector)).map((m) => m[2] ?? '').join('\n')

describe('block preview marker states', () => {
  it('draws the keyboard focus apart from the selection', () => {
    const focus = bodies('.block-marker--editable:focus-visible::after')
    expect(focus).toContain('var(--color-focus')
    expect(focus).toContain('dashed')
    expect(bodies('.block-marker--selected')).toContain('2px solid var(--kestrel-selection)')
  })

  it('keeps the selection outline when a selected block has the focus', () => {
    expect(bodies('.block-marker--selected:focus-visible')).toContain('2px solid var(--kestrel-selection)')
  })

  it('hovers only the innermost block', () => {
    expect(bodies('.block-marker--editable:hover:not(:has(.block-marker:hover))')).toContain('outline-color')
    expect(bodies('.block-marker--editable:hover')).toBe('')
  })
})
