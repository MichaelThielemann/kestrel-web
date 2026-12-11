import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(): string {
  const source = readFileSync(fileURLToPath(new URL('./CropFrame.vue', import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelUiCropFrame mask styles', () => {
  it('does not clip the window itself but the stage around it', () => {
    const css = compiledStyles()
    const rules = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] ?? '').trim().endsWith(selector)).map((m) => m[2] ?? '').join('\n')
    expect(rules('.ui-crop-frame__frame')).not.toContain('overflow')
    expect(rules('.ui-crop-frame__stage')).toContain('overflow: clip')
  })

  it('dims the outside with the scrim token and draws a contrasting edge, in both colour schemes', () => {
    const css = compiledStyles()
    const mask = /\.ui-crop-frame__mask\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(mask).toContain('box-shadow: 0 0 0 100vmax var(--color-scrim)')
    expect(mask).toContain('border: 2px solid var(--color-on-overlay)')
    expect(mask).toContain('pointer-events: none')
  })

  it('fades the mask in only when the user has not asked for reduced motion', () => {
    const css = compiledStyles()
    const animated = [...css.matchAll(/\.ui-crop-frame__mask\s*\{[^}]*animation[^}]*\}/g)]
    expect(animated).toHaveLength(1)
    const withoutPreference = /@media \(prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    expect(withoutPreference).toContain('.ui-crop-frame__mask')
    expect(withoutPreference).toContain('animation')
    expect(css.replace(withoutPreference, '')).not.toMatch(/\.ui-crop-frame__mask\s*\{[^}]*animation/)
  })
})
