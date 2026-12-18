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

describe('KestrelUiTable styles', () => {
  const css = compiledStyles('./Table.vue')
  const table = /\) \.ui-table \{([^}]*)\}/.exec(css)?.[1] ?? ''

  it('clips the rounded frame without becoming a scroll container, so the sticky head follows the scrolling region', () => {
    expect(table).toMatch(/overflow: clip;/)
    expect(table).not.toMatch(/overflow: hidden;/)
  })
})
