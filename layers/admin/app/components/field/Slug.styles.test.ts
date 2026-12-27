import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(file: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style lang="scss" scoped>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'\.\.\/\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelFieldSlug styles', () => {
  const css = compiledStyles('./Slug.vue')

  it.each([
    ['an error', '[aria-invalid=true]', '--k-danger'],
    ['a warning', '.is-warning', '--k-warning-icon'],
  ])('draws the frame of %s around prefix and input, not around the input alone', (_name, state, tone) => {
    const frame = `.field-slug:has(.field-slug__input${state})`
    const rule = css.split('}').find((part) => part.split('{')[0]?.trim() === `${frame}, ${frame}::after`) ?? ''
    expect(rule).toContain(`border-color: var(${tone})`)
    expect(rule).toContain(`box-shadow: inset 0 0 0 var(--k-line) var(${tone})`)
    expect(css).toMatch(/:is\(\[aria-invalid=["']?true["']?\], \.is-warning\)\)\s*\{\s*box-shadow: none/)
  })
})
