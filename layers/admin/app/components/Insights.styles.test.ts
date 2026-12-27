import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const compiled = (name: string): string => {
  const url = new URL(`./${name}.vue`, import.meta.url)
  const style = parse(readFileSync(fileURLToPath(url), 'utf8')).descriptor.styles[0]?.content ?? ''
  return compileString(style, { url }).css
}

const declarations = (css: string, selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((rule) => (rule[1] ?? '').split(/,(?![^()]*\))/).some((part) => part.trim().endsWith(` ${selector}`)))
    .map((rule) => rule[2] ?? '')
    .join('')

describe('the muted texts of the insights pages', () => {
  it('mutes the redacted value without giving it the box of the value text', () => {
    const redacted = declarations(compiled('InsightsConfigValue'), '.insights-value--redacted')
    expect(redacted).toContain('color: var(--k-text-secondary)')
    expect(redacted).not.toContain('display:')
  })

  it('keeps the facts of the graph panel small and muted', () => {
    const meta = declarations(compiled('InsightsGraphPanel'), '.insights-graph-panel__meta')
    expect(meta).toContain('color: var(--k-text-secondary)')
    expect(meta).toContain('font-size: var(--k-text-sm)')
    expect(meta).not.toContain('flex-direction')
  })

  it('draws the icon of the boot warnings in the warning colour', () => {
    expect(declarations(compiled('InsightsBootWarnings'), '.insights-warnings__summary-label .ui-icon')).toContain(
      'color: var(--k-warning-icon)',
    )
  })
})
