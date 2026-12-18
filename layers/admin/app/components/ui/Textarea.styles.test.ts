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

describe('KestrelUiTextarea styles', () => {
  const css = compiledStyles('./Textarea.vue')

  it('keeps the vertical resize grip for an editable textarea only', () => {
    expect(css).toMatch(/\.ui-textarea\s*\{[^}]*resize: vertical/)
    expect(css).toMatch(/\.ui-textarea\[readonly\],\s*[^{]*\.ui-textarea:disabled\s*\{[^}]*resize: none/)
  })
})
