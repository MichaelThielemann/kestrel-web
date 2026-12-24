import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function selectStyles(): string {
  const source = readFileSync(fileURLToPath(new URL('./Select.vue', import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  return compileString(block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), { loadPaths: [SCSS_DIR] }).css
}

function comboboxStyles(): string {
  return compileString("@use 'scope' as *;\n@use 'combobox';\n#{$root} { @include combobox.ui-combobox; }", { loadPaths: [SCSS_DIR] }).css
}

function calendarStyles(): string {
  return compileString("@use 'scope' as *;\n@use 'datepicker';\n#{$root} { @include datepicker.ui-datepicker; }", { loadPaths: [SCSS_DIR] }).css
}

function rule(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`)
  return at === -1 ? '' : css.slice(at, css.indexOf('}', at))
}

describe('the lists of select and combobox, and the calendar', () => {
  const select = selectStyles()
  const combobox = comboboxStyles()

  it('stack above a dialog, so a field inside a dialog can open its list', () => {
    expect(rule(select, '.ui-select__content')).toContain('z-index: var(--k-z-popover)')
    expect(rule(combobox, '.ui-combobox__content')).toContain('z-index: var(--k-z-popover)')
    expect(rule(calendarStyles(), '.ui-datepicker__content')).toContain('z-index: var(--k-z-popover)')
  })

  it('show the text of a field without a value in the same colour', () => {
    expect(rule(select, '.ui-select__field--placeholder:not(:disabled) .ui-select__value')).toContain('color: var(--k-text-muted)')
    expect(rule(combobox, '.ui-combobox__trigger:not(:disabled) .ui-combobox__value--placeholder')).toContain('color: var(--k-text-muted)')
  })

  it('are never narrower than their field and never wider than the viewport', () => {
    expect(rule(select, '.ui-select__content')).toContain('min-inline-size: var(--reka-select-trigger-width)')
    expect(rule(select, '.ui-select__content')).toContain('max-inline-size: calc(100vw')
    expect(rule(combobox, '.ui-combobox__content')).toContain('max-inline-size: calc(100vw')
  })

  it('fill the viewport width on a phone', () => {
    expect(select).toMatch(/@media \(max-width: 30rem\)[\s\S]*?\.ui-select__content\s*\{\s*inline-size: calc\(100vw/)
    expect(combobox).toMatch(/@media \(max-width: 30rem\)[\s\S]*?\.ui-combobox__content\s*\{\s*inline-size: calc\(100vw/)
  })

  it('ring the highlighted option of a select only for keyboard use', () => {
    expect(select).toContain('.ui-select__content.is-keyboard .ui-select__item[data-highlighted]')
    expect(rule(select, '.ui-select__item:focus')).toContain('outline: none')
  })

  it('scroll within the viewport when there are many options', () => {
    expect(rule(select, '.ui-select__viewport')).toContain('overflow-y: auto')
    expect(rule(select, '.ui-select__content')).toContain('--reka-select-content-available-height')
    expect(rule(combobox, '.ui-combobox__list')).toContain('overflow-y: auto')
  })

  it('end a longer list in the middle of a row and without a shadow', () => {
    for (const [css, list] of [[select, '.ui-select__viewport'], [combobox, '.ui-combobox__list']] as const) {
      expect(rule(css, list)).not.toContain('gradient')
      expect(rule(css, list)).toContain('--_step: calc(var(--k-h-control) + var(--k-line))')
      expect(rule(css, list)).toContain('--_rest: calc(var(--k-h-control) / 2 +')
      expect(css.slice(css.indexOf('@supports (height: round(down, 1px, 1px))'))).toMatch(/max-block-size: calc\(round\(down, [^;]*- var\(--_rest\), var\(--_step\)\) \+ var\(--_rest\)\)/)
    }
  })

  it('keep a floor under the shown value of a combobox so its hint badge gives way first', () => {
    expect(rule(combobox, '.ui-combobox__value')).toContain('min-inline-size: 3.5rem')
    expect(rule(combobox, '.ui-combobox__hint')).toMatch(/flex: 0 \d+ auto/)
  })

  it('show a ring on the active option of a combobox only for keyboard use', () => {
    expect(combobox).toContain('.ui-combobox__list.is-keyboard .ui-combobox__item[data-active]')
    expect(rule(combobox, '.ui-combobox__item.is-multiple[data-state=checked]')).toContain('font-weight: var(--k-weight-regular)')
  })
})
