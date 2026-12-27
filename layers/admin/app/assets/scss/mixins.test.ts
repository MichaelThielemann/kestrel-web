import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const loadPath = fileURLToPath(new URL('.', import.meta.url))

function compiled(source: string): string {
  return compileString(source, { loadPaths: [loadPath] }).css
}

describe('input-base', () => {
  const css = compiled("@use 'mixins'; .field { @include mixins.input-base; }")

  it('draws the focus ring for a focus that is not keyboard-initiated on a field the form marked', () => {
    expect(css).toMatch(
      /\.field\[aria-invalid=true\]:focus\s*\{[^}]*outline: var\(--k-focus-width\) solid var\(--k-focus-ring\)/,
    )
  })

  it('draws it for any keyboard focus as before', () => {
    expect(css).toMatch(/\.field:focus-visible\s*\{[^}]*outline: var\(--k-focus-width\) solid var\(--k-focus-ring\)/)
  })

  it('keeps the ring outside the border so the error colour stays visible', () => {
    expect(css).toMatch(/\.field\[aria-invalid=true\]:focus\s*\{[^}]*outline-offset: var\(--k-focus-offset\)/)
  })

  it('keeps the error colour on the border', () => {
    expect(css).toMatch(/\.field\[aria-invalid=true\]\s*\{[^}]*border-color: var\(--k-danger\)/)
  })
})

describe('the frame of a read-only field', () => {
  it.each([
    {
      field: 'input-base',
      css: compiled("@use 'mixins'; .field { @include mixins.input-base; }"),
      readonly: '.field[readonly]',
      warning: '.field.is-warning',
    },
    {
      field: 'field-frame',
      css: compiled(
        `@use 'mixins'; .field { @include mixins.field-frame('[data-invalid]', '[data-disabled]', '[data-readonly]'); }`,
      ),
      readonly: '.field[data-readonly]',
      warning: '.field[data-warning]',
    },
  ])('keeps the colour of a warning in $field', ({ css, readonly, warning }) => {
    const ruleAt = (selector: string) =>
      css.search(new RegExp(`${selector.replace(/[.[\]]/g, '\\$&')}\\s*\\{[^}]*border-color`))
    expect(ruleAt(readonly)).toBeGreaterThan(-1)
    expect(ruleAt(warning)).toBeGreaterThan(ruleAt(readonly))
  })
})

describe('control-line', () => {
  it('hands the height of a field to the small controls in the row', () => {
    expect(compiled("@use 'mixins'; .row { @include mixins.control-line; }")).toMatch(
      /\.row\s*\{\s*--ui-control-h: var\(--k-h-control\);\s*\}/,
    )
    expect(compiled("@use 'mixins'; .field { @include mixins.input-slim; }")).toMatch(
      /min-block-size: var\(--ui-control-h, var\(--k-h-control-sm\)\)/,
    )
  })
})

describe('bar-height', () => {
  const css = compiled(
    "@use 'mixins'; .bar { @include mixins.bar-height; } .head { @include mixins.bar-height(var(--k-space-6), $line: false); }",
  )

  it('counts the line under a bar into its height and its padding', () => {
    expect(css).toMatch(/\.bar\s*\{[^}]*padding-block: var\(--k-space-4\) calc\(var\(--k-space-4\) - var\(--k-line\)\)/)
    expect(css).toMatch(/\.bar\s*\{[^}]*min-block-size: var\(--k-h-panel-head\)/)
    expect(css).toMatch(/\.bar\s*\{[^}]*border-block-end: var\(--k-line\) solid var\(--k-border\)/)
  })

  it('leaves room for a line that is drawn above the head', () => {
    expect(css).toMatch(
      /\.head\s*\{[^}]*padding-block: var\(--k-space-6\) calc\(var\(--k-space-6\) - var\(--k-line\)\)/,
    )
    expect(css).toMatch(/\.head\s*\{[^}]*min-block-size: calc\(var\(--k-h-panel-head\) - var\(--k-line\)\)/)
    expect(css).not.toMatch(/\.head\s*\{[^}]*border-block-end/)
  })
})

describe('dialog-actions', () => {
  it('puts the buttons under each other at full width on a phone', () => {
    const css = compiled("@use 'mixins'; .row { @include mixins.dialog-actions; }")
    expect(css).toMatch(
      /@media \(max-width: 40rem\) \{\s*\.row \{[^}]*flex-direction: column;[^}]*align-items: stretch;/,
    )
  })
})

describe('the bar of a selected row', () => {
  const css = compiled(
    "@use 'mixins'; .row { border-radius: 6px; @include mixins.row-hover; @include mixins.selected-accent; } .table-row { @include mixins.selected-row; }",
  )

  it('is a straight stripe of one width, and the corners of the row beside it are square', () => {
    expect(css).toContain('background-image: linear-gradient(var(--k-accent), var(--k-accent))')
    expect(css).toContain('background-size: var(--k-space-4) 100%')
    expect(css).not.toContain('box-shadow')
    expect(css).toMatch(/\.row\s*\{[^}]*border-start-start-radius: 0;[^}]*border-end-start-radius: 0/)
    expect(css).toMatch(
      /\.table-row > td:first-child\s*\{[^}]*border-start-start-radius: 0;[^}]*border-end-start-radius: 0/,
    )
  })

  it('stays under the pointer, where only the colour behind it changes', () => {
    expect(css).toMatch(/\.row:hover\s*\{[^}]*background-color: var\(--k-accent-tint-hover\)/)
    expect(css).not.toMatch(/[\s;{]background:/)
  })

  it('gives the pills on it an edge, because an info pill has the colour of the row', () => {
    expect(css).toMatch(/\.row\s*\{[^}]*--ui-badge-edge: var\(--k-accent\)/)
    expect(css).toMatch(/\.table-row > td\s*\{[^}]*--ui-badge-edge: var\(--k-accent\)/)
  })

  it('stands at the first cell of a table row only', () => {
    expect(css).toMatch(/\.table-row > td:first-child\s*\{[^}]*background-image/)
    expect(css).toMatch(/\.table-row > td\s*\{[^}]*background-color: var\(--k-accent-tint\)/)
  })
})
