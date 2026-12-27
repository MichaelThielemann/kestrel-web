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

describe('table rows and number columns', () => {
  const css = compiledStyles('./Table.vue')
  const rule = (selector: RegExp): string => new RegExp(`${selector.source} \\{([^}]*)\\}`).exec(css)?.[1] ?? ''

  it('keeps a time on one line beside other columns and lets it wrap on a phone', () => {
    const time = compiledStyles('./RelativeTime.vue')
    expect(/\.ui-relative-time--tip \{([^}]*)\}/.exec(time)?.[1]).not.toContain('white-space')
    expect(time).toMatch(/@media \(min-width: 40\.0625rem\) \{[^@]*\.ui-relative-time--tip \{\s*white-space: nowrap;/)
  })

  it('mutes what only adds to the name of a row', () => {
    expect(rule(/\.ui-table td\.ui-table__cell--meta/)).toContain('color: var(--k-text-muted);')
  })

  it('sets a number column and its head to the end, in figures of one width, and keeps a figure but not its head on one line', () => {
    const numbers = rule(/\.ui-table :is\(th, td\)\[data-numeric\]/)
    expect(numbers).toContain('text-align: end;')
    expect(numbers).toContain('font-variant-numeric: tabular-nums;')
    expect(numbers).not.toContain('white-space')
    expect(rule(/\.ui-table td\[data-numeric\]/)).toContain('white-space: nowrap;')
    expect(rule(/\.ui-table td\[data-numeric\] > \.ui-badge:only-child/)).toContain('margin-inline-start: auto;')
  })

  it('breaks the label of a figure in a card instead of pushing the figure out of its column', () => {
    const label = [...css.matchAll(/\.ui-table--stack tbody td::before \{([^}]*)\}/g)].map((match) => match[1]).join('')
    expect(label).toContain('white-space: normal;')
    expect(label).toContain('min-inline-size: 0;')
  })

  it('marks the row a link leads to', () => {
    expect(css).toMatch(/\.ui-table__row--marked > td \{[^}]*background-color: var\(--k-accent-tint\);/)
  })

  it('marks a card as a whole, so the mark does not cover the label of its first cell', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 40rem)'))
    expect(narrow).toMatch(
      /\.ui-table--stack tbody tr\.ui-table__row--marked \{[^}]*background-color: var\(--k-accent-tint\);/,
    )
    expect(narrow).not.toMatch(/\.ui-table--stack[^{]*\.ui-table__row--marked > td/)
  })

  it('gives a row of plain text the height of a row with a status pill, except in a plain table and in a card', () => {
    expect(rule(/\.ui-table/)).toContain(
      '--ui-table-row: calc(var(--k-h-status) + 2 * var(--k-space-4) + var(--k-line));',
    )
    expect(rule(/\.ui-table tbody :is\(th, td\)/)).toContain('block-size: var(--ui-table-row);')
    expect(rule(/\.ui-table--plain/)).toContain('--ui-table-row: auto;')
    expect(css.slice(css.indexOf('@media (max-width: 40rem)'))).toMatch(
      /\.ui-table--stack \{[^}]*--ui-table-row: auto;/,
    )
  })

  it('starts the label and the figure of a number column in a card at the edge of the other columns', () => {
    expect(css.slice(css.indexOf('@media (max-width: 40rem)'))).toMatch(
      /\.ui-table--stack\.ui-table :is\(th, td\)\[data-numeric\] \{[^}]*text-align: start;/,
    )
  })

  it('closes the last row of a table in a panel that fills the page, whose own end is the end of the page', () => {
    expect(compiledStyles('./Panel.vue')).toMatch(
      /\.ui-panel--fill > \.ui-panel__body \{[^}]*--ui-table-end-line: var\(--k-line\);/,
    )
  })
})

describe('the parts every table shares', () => {
  const css = compiledStyles('./Table.vue')

  it('gives the head one height, with a checkbox in it or without', () => {
    expect(css).toMatch(
      /--ui-table-head: calc\(var\(--k-h-target-min\) \+ 2 \* var\(--k-space-4\) \+ var\(--k-line\)\);/,
    )
    expect(css).toMatch(/thead th \{[^}]*block-size: var\(--ui-table-head\);/)
    expect(css).toMatch(/thead th\.ui-table__col--select \{[^}]*padding-block: var\(--k-space-4\);/)
  })

  it('sets the actions of a row as close as the buttons of a toolbar', () => {
    expect(css).toMatch(/\.ui-table__actions \{[^}]*gap: var\(--k-space-2\);/)
  })
})

describe('folded rows', () => {
  const css = compiledStyles('./Table.vue')
  const rules = (table: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(([, selector = '', body = '']) => [selector.trim(), body.trim()] as const)
      .filter(([selector]) => selector.includes(`${table} `))
      .map(([selector, body]) => `${selector.replace(table, '')} ${body}`)

  it('follow the width of their container by the same rules as the width of the window', () => {
    expect(css).toMatch(
      /@container \(max-width: 48rem\) \{[^@]*\.ui-table--folds-container tbody tr > :is\(th, td\) \{\s*vertical-align: top;/,
    )
    expect(css).toMatch(
      /@container \(max-width: 40rem\) \{[^@]*\.ui-table--folds-container \.ui-table__col--name \{\s*min-inline-size: 0;/,
    )
    expect(rules('.ui-table--folds-container')).toHaveLength(5)
    expect(rules('.ui-table--folds-container')).toEqual(rules('.ui-table--folds-md'))
  })

  it('keep room for the name of a row until they fold', () => {
    expect(css).toMatch(/\.ui-table__col--name \{\s*min-inline-size: 8rem;/)
    expect(rules('.ui-table--folds-md').join()).toMatch(/\.ui-table__col--name min-inline-size: 0;/)
  })
})

describe('stacked table cards', () => {
  const css = compiledStyles('./Table.vue')
  const panel = compiledStyles('./Panel.vue')
  const phone = css.slice(css.indexOf('@media (max-width: 40rem)'))

  it('push the row actions to the end of the card so a menu opens next to its trigger', () => {
    expect(phone).toMatch(/td\.ui-table__col--actions \{[^}]*display: flex;[^}]*justify-content: flex-end;/)
  })

  it('break a word that does not fit, without adding a hyphen to an address or a name', () => {
    expect(phone).toMatch(/tbody td \{[^}]*overflow-wrap: anywhere;/)
    expect(phone).toMatch(/tbody th \{[^}]*overflow-wrap: anywhere;/)
    expect(css).not.toContain('hyphens: auto')
  })

  it('keep the first cell of every row aligned with the rest inside a flush panel', () => {
    expect(panel).toMatch(/\.ui-table:not\(\.ui-table--stack\) th:first-child/)
    expect(panel).toMatch(/@media \(min-width: 40\.0625rem\) \{\s*[^{]*\.ui-table--stack th:first-child/)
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
