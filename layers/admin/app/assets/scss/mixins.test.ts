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
    expect(css).toMatch(/\.field\[aria-invalid=true\]:focus\s*\{[^}]*outline: 2px solid var\(--color-focus\)/)
  })

  it('draws it for any keyboard focus as before', () => {
    expect(css).toMatch(/\.field:focus-visible\s*\{[^}]*outline: 2px solid var\(--color-focus\)/)
  })

  it('keeps the ring outside the border so the error colour stays visible', () => {
    expect(css).toMatch(/\.field\[aria-invalid=true\]:focus\s*\{[^}]*outline-offset: 2px/)
  })

  it('keeps the error colour on the border', () => {
    expect(css).toMatch(/\.field\[aria-invalid=true\]\s*\{[^}]*border-color: var\(--color-danger\)/)
  })
})
