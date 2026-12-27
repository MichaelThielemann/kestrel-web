import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function stylesOf(file: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  return compileString(block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), {
    loadPaths: [SCSS_DIR],
  }).css
}

function declarations(css: string, selector: RegExp): string[] {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((rule) => selector.test((rule[1] ?? '').trim()))
  return rules.flatMap((rule) =>
    (rule[2] ?? '')
      .split(';')
      .map((line) => line.trim())
      .filter(Boolean),
  )
}

const SURFACE = [
  'padding: 0 var(--k-space-2)',
  'border-radius: var(--k-radius-sm)',
  'background: color-mix(in srgb, currentColor 8%, transparent)',
]

describe('the surface of inline code', () => {
  const code = stylesOf('./Code.vue')

  it('lets the code shrink as a direct child of a flex row', () => {
    expect(declarations(code, /\.ui-code$/)).toContain('min-inline-size: 0')
  })

  it('is the same for the code primitive and for code in formatted text', () => {
    expect(declarations(code, /\.ui-code:not\(\[data-plain\]\)$/)).toEqual(expect.arrayContaining(SURFACE))
    expect(declarations(stylesOf('./Richtext.vue'), / code$/)).toEqual(expect.arrayContaining(SURFACE))
  })
})
