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
    expect(css).toMatch(/\.field\[aria-invalid=true\]:focus\s*\{[^}]*outline: var\(--k-focus-width\) solid var\(--k-focus-ring\)/)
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
