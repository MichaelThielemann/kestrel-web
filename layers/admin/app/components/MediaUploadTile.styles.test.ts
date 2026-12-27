import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../assets/scss/', import.meta.url))
const source = readFileSync(fileURLToPath(new URL('./MediaUploadTile.vue', import.meta.url)), 'utf8')
const block = /<style lang="scss">([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
const css = compileString(block.replace(/'\.\.\/assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`), {
  loadPaths: [SCSS_DIR],
}).css

const colour = (selector: string): string | undefined =>
  new RegExp(`\\) ${selector.replaceAll('.', '\\.')} \\{[^}]*?[\\s;]color: ([^;]+);`).exec(css)?.[1]

describe('MediaUploadTile styles of a failed file', () => {
  it('carries the tone in the icon and writes the words in the text colour', () => {
    expect(colour('.media-upload-tile__failed')).toBe('var(--k-text)')
    expect(colour('.media-upload-tile__failed .media-upload-tile__badge .ui-icon')).toBe('var(--k-danger-text)')
  })
})
