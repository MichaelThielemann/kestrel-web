import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiledStyles(file: string): string {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
  const block = /<style[^>]*lang="scss"[^>]*>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  const rewritten = block.replace(/'(?:\.\.\/)+assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelUiTable styles', () => {
  const css = compiledStyles('./Table.vue')
  const table = /\) \.ui-table \{([^}]*)\}/.exec(css)?.[1] ?? ''

  it('clips the rounded frame without becoming a scroll container, so the sticky head follows the scrolling region', () => {
    expect(table).toMatch(/overflow: clip;/)
    expect(table).not.toMatch(/overflow: hidden;/)
  })

  it('pins the sticky head at an offset a padded scroll region can cancel, and keeps it opaque in the plain variant', () => {
    expect(css).toMatch(/\.ui-table--sticky thead th \{[^}]*top: var\(--ui-table-sticky-top, 0\);/)
    expect(css).toMatch(/\.ui-table--plain:not\(\.ui-table--sticky\) thead th \{[^}]*background: transparent;/)
    expect(css).not.toMatch(/\.ui-table--plain thead th/)
  })

  it('lets a page body cancel its own padding for the sticky head, and a scrolling table region reset it', () => {
    const mixins = compileString('@use "mixins"; .body { @include mixins.page-body; }', { loadPaths: [SCSS_DIR] }).css
    expect(mixins).toMatch(/--ui-table-sticky-top: calc\(-1 \* var\(--k-space-12\)\);/)
    expect(compiledStyles('./TableScroll.vue')).toMatch(/\[data-scrolls\] \{[^}]*--ui-table-sticky-top: 0;/)
  })
})

describe('media tile names', () => {
  const grid = compiledStyles('../MediaGrid.vue')
  const upload = compiledStyles('../MediaUploadTile.vue')

  it('wrap on folder and upload tiles instead of being clipped', () => {
    expect(grid).toMatch(/\.media-grid__name \{[^}]*overflow-wrap: anywhere;/)
    expect(grid).not.toMatch(/\.media-grid__name \{[^}]*text-overflow: ellipsis/)
    expect(upload).toMatch(/\.media-upload-tile__name \{[^}]*overflow-wrap: anywhere;/)
    expect(upload).not.toMatch(/\.media-upload-tile__name \{[^}]*text-overflow: ellipsis/)
  })
})

describe('media file tiles', () => {
  const grid = compiledStyles('../MediaGrid.vue')
  const file = compiledStyles('../MediaGridFile.vue')

  it('clip the file name to one line and mute the meta line', () => {
    expect(file).toMatch(/\.media-grid__name--file \{[^}]*white-space: nowrap;/)
    expect(file).toMatch(/\.media-grid__meta \{[^}]*color: var\(--k-text-muted\);/)
  })

  it('show the checkbox only on hover, focus or selection, and always where there is no hover', () => {
    expect(grid).toMatch(/\.media-grid__check \{[^}]*opacity: 0;/)
    expect(grid).toMatch(/\.media-grid__cell:hover \.media-grid__check[^{]*\{[^}]*opacity: 1;/)
    expect(grid).toMatch(/@media \(hover: none\) \{\s*\.media-grid__check \{\s*opacity: 1;/)
  })
})
