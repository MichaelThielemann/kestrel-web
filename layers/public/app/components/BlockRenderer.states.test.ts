import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const source = readFileSync(fileURLToPath(new URL('./BlockRenderer.vue', import.meta.url)), 'utf8')
const css = compileString(/<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? '').css

const bodies = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').split(',').some((part) => part.trim() === selector))
    .map((m) => m[2] ?? '')
    .join('\n')

describe('block preview marker states', () => {
  it('draws the keyboard focus apart from the selection', () => {
    const focus = bodies('.block-marker--editable:has(> .block-marker__select:focus-visible)::after')
    expect(focus).toContain('var(--_focus)')
    expect(bodies('.block-marker')).toContain('--_focus: var(--color-focus, #2563eb)')
    expect(focus).toContain('dashed')
    expect(bodies('.block-marker--selected')).toContain('var(--_line) solid var(--kestrel-selection)')
  })

  it('frames the selection in the accent of the admin, whatever the colors of the site are', () => {
    expect(bodies('.block-marker')).toContain('--kestrel-selection: #244e87')
    expect(bodies('.block-marker--selected::before')).toContain('#fcfcfd')
  })

  it('draws the name tab inside the top left corner of the block', () => {
    const tab = bodies('.block-marker__name')
    expect(tab).toContain('inset-block-start: 0')
    expect(tab).toContain('inset-inline-start: 0')
    expect(tab).not.toContain('box-shadow')
  })

  it('compensates the frame width for the preview zoom', () => {
    expect(bodies('.block-marker')).toContain('--_line: min(12px, calc(2px / var(--kestrel-preview-zoom, 1)))')
  })

  it('keeps the selection outline when a selected block has the focus', () => {
    expect(bodies('.block-marker--selected:has(> .block-marker__select:focus-visible)')).toContain(
      'var(--_line) solid var(--kestrel-selection)',
    )
  })

  it('fades only the pictures of a hidden block, so that its text keeps its contrast', () => {
    const fading = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /opacity: 0\.5;/.test(m[2] ?? ''))
      .map((m) => (m[1] ?? '').trim())
    expect(fading).toEqual(['.block-marker--hidden :is(img, video, canvas, iframe, svg):not(svg *)'])
  })

  it('hovers only the innermost block', () => {
    expect(
      bodies('.block-marker--editable:not(.block-marker--selected):hover:not(:has(.block-marker:hover))'),
    ).toContain('outline-color')
    expect(bodies('.block-marker--editable:hover')).toBe('')
  })

  it('never lets a hover rule of an editable block reach a selected one', () => {
    const hoverSelectors = [...css.matchAll(/([^{}]+)\{/g)]
      .flatMap((m) => (m[1] ?? '').split(',').map((part) => part.trim()))
      .filter((selector) => selector.includes('--editable') && selector.includes(':hover'))
    expect(hoverSelectors.length).toBeGreaterThan(0)
    expect(hoverSelectors.filter((selector) => !selector.includes(':not(.block-marker--selected)'))).toEqual([])
  })
})
