import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./site.css', import.meta.url), 'utf-8')

function blocksOf(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...css.matchAll(new RegExp(`(?:^|[\\s,}])${escaped}\\s*\\{([^}]*)\\}`, 'g'))].map((match) => match[1] ?? '')
}

describe('site.css', () => {
  it("takes the body's background and text colour from the site's colour variables", () => {
    const body = blocksOf('body.site-body').join('\n')
    expect(body).toMatch(/margin:\s*0/)
    expect(body).toMatch(/background:\s*var\(--site-bg\)/)
    expect(body).toMatch(/color:\s*var\(--site-fg\)/)
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })

  it('defines the colour variables where the body can read them, in light and dark mode', () => {
    const definitions = [...css.matchAll(/([^{}]+)\{[^{}]*--site-bg:/g)].map((match) => (match[1] ?? '').trim())
    expect(definitions.length).toBe(2)
    for (const selector of definitions) expect(selector).toMatch(/body\.site-body/)
  })

  it("resets links under :where(.site) so a block's own rules win whatever the order of the bundles", () => {
    const reset = blocksOf(':where(.site) a').join('\n')
    expect(reset).toMatch(/color:\s*inherit/)
    expect(reset).toMatch(/text-decoration:\s*none/)
    const sitePrefixed = blocksOf('.site a').join('\n')
    expect(sitePrefixed).not.toMatch(/color:\s*inherit/)
    expect(sitePrefixed).not.toMatch(/text-decoration:\s*none/)
  })

  it("underlines on hover and rings on focus at the specificity of the reset, so a block's own hover and focus rules win", () => {
    expect(blocksOf(':where(.site) a:where(:hover)').join('\n')).toMatch(/text-decoration:\s*underline/)
    expect(blocksOf(':where(.site) a:where(:focus-visible)').join('\n')).toMatch(/outline:\s*2px solid/)
  })

  it("marks links in the main content only inside the opt-in classes, below the specificity of a block's own class and with button-like links left out", () => {
    const rule = css.match(/:where\(\.site__main--links, \.site-links\) a:where\(:not\(([^)]*)\)\)\s*\{([^}]*)\}/)
    expect(rule?.[2]).toMatch(/color:\s*var\(--color-accent\)/)
    expect(rule?.[2]).toMatch(/text-decoration:\s*underline/)
    expect(rule?.[1]).toBe('[role="button"], .button, .btn')
    expect(css.indexOf(':where(.site__main--links, .site-links) a')).toBeGreaterThan(css.indexOf(':where(.site) a {'))
    expect(blocksOf('.site a').join('\n')).not.toMatch(/underline/)
  })

  it('colours the skip link with the on-accent text colour', () => {
    expect(blocksOf('.site__skip').join('\n')).toMatch(/color:\s*var\(--color-on-accent\)/)
  })

  it('keeps the navigation links at least 24 CSS pixels tall with padding that leaves the layout alone', () => {
    const block = blocksOf('.site__nav a').join('\n')
    expect(block).toMatch(/padding-block:\s*0\.2rem/)
    expect(block).not.toMatch(/display:/)
  })

  it('colours the current section and the current page in the accent colour and sets only the current page in bold', () => {
    const colour =
      css.match(/\.site__nav a\[aria-current\],\s*\.site__locales \[aria-current\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(colour).toMatch(/color:\s*var\(--color-accent\)/)
    expect(colour).not.toMatch(/font-weight/)
    const bold =
      css.match(/\.site__nav a\[aria-current="page"\],\s*\.site__locales \[aria-current\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(bold).toMatch(/font-weight:\s*var\(--weight-bold\)/)
  })
})
