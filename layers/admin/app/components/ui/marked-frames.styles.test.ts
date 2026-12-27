import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function stylesOf(path: string): string {
  const source = readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
  const block = /<style lang="scss"[^>]*>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  return compileString(block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), {
    loadPaths: [SCSS_DIR],
  }).css
}

function declared(css: string, selector: string): string {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors = '']) => selectors.split(/,(?![^(]*\))/).some((one) => one.trim().endsWith(selector)))
    .map(([, , body = '']) => body)
    .join('')
}

describe('the frame of a field that is refused or warned about', () => {
  it.each([
    ['one line of buttons', './ButtonGroup.vue', '.ui-btngroup', `[aria-invalid=true]`],
    ['checkboxes', './CheckboxGroup.vue', '.ui-checkbox-group', `[aria-invalid=true]`],
    ['an entry of a list', './SortRow.vue', '.ui-sort-row', '.is-invalid'],
    [
      'the note in place of an unknown field',
      '../field/Unsupported.vue',
      '.field-unsupported__note',
      `[aria-invalid=true]`,
    ],
    ['the file of a single field', '../field/MediaSingleRow.vue', '.field-media__item', '.is-invalid'],
  ])('is the same for %s as for an input', (_what, file, selector, refused) => {
    const css = stylesOf(file)
    for (const [mark, colour] of [
      [refused, '--k-danger'],
      ['.is-warning', '--k-warning-icon'],
    ] as const) {
      const body = declared(css, `${selector}${mark}`)
      expect(body).toContain(`border-color: var(${colour})`)
      expect(body).toContain(`box-shadow: inset 0 0 0 var(--k-line) var(${colour})`)
    }
  })

  it('does not move what stands in a group when it comes and goes', () => {
    for (const [file, selector] of [
      ['./ButtonGroup.vue', '.ui-btngroup'],
      ['./CheckboxGroup.vue', '.ui-checkbox-group'],
      ['./SortList.vue', '.ui-sort-list--marked > .ui-sort-list__rows'],
    ] as const) {
      const body = declared(stylesOf(file), `${selector}:is([aria-invalid=true], .is-warning)`)
      expect(body, file).toContain('padding: calc(var(--k-space-4) - var(--k-line))')
      expect(body, file).toContain('margin: calc(-1 * var(--k-space-4))')
    }
  })

  it.each([
    ['buttons and pills', './ButtonGroup.vue'],
    ['checkboxes', './CheckboxGroup.vue'],
    ['a sorted choice', './SortList.vue'],
  ])('ends as far above the text below it as an input does around %s', (_what, file) => {
    const margins = [
      ...declared(stylesOf(file), ':is([aria-invalid=true], .is-warning)').matchAll(/margin: ([^;]+)/g),
    ].map(([, margin]) => margin)
    expect(new Set(margins.filter((margin) => margin !== '0'))).toEqual(
      new Set(['calc(-1 * var(--k-space-4)) calc(-1 * var(--k-space-4)) 0']),
    )
  })

  it.each([
    ['a file', '../field/Media.vue', '.field-media__pick'],
    ['a row', '../field/Repeater.vue', '.ui-repeater__add'],
  ])('is as strong as that of an input on the button that adds %s', (_what, file, selector) => {
    const body = declared(stylesOf(file), `${selector}[aria-invalid=true]`)
    expect(body).toContain('border-color: var(--k-danger)')
    expect(body).toContain('box-shadow: inset 0 0 0 var(--k-line) var(--k-danger)')
  })
})
