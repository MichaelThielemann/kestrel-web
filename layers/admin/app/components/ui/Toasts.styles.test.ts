import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(file: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelUiToasts styles', () => {
  const css = compiledStyles('./Toasts.vue')
  const region = /\) \.ui-toasts \{([^}]*)\}/.exec(css)?.[1] ?? ''
  const stack = /\) \.ui-toasts__stack \{([^}]*)\}/.exec(css)?.[1] ?? ''

  it('keeps the stack beside the collapsed rail on a narrow screen, so it never covers the rail', () => {
    expect(region).toMatch(/inset-inline-end: 0/)
    expect(stack).toMatch(/box-sizing: content-box/)
    expect(stack).toMatch(/padding: var\(--k-space-16\)/)
    expect(stack).toMatch(/width: min\(22rem, 100vw - var\(--k-w-rail-collapsed\) - var\(--k-space-16\) \* 2\)/)
  })

  it('grows no higher than the screen above the lift and scrolls from there', () => {
    expect(region).toMatch(/max-block-size: calc\(100dvh - var\(--ui-toasts-lift, 0px\)\)/)
    expect(region).toMatch(/overflow: hidden auto/)
  })
})
