import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiled(): string {
  const source = readFileSync(fileURLToPath(new URL('./Panel.vue', import.meta.url)), 'utf8')
  const block = /<style[^>]*lang="scss"[^>]*>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  return compileString(block.replaceAll("'../../assets/scss/", `'${SCSS_DIR}`), { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelUiPanel styles', () => {
  const css = compiled()

  it('keeps the height of its head with a choice of buttons in it, whose frame is higher than a button', () => {
    expect(/\.ui-panel__aside > \.ui-btngroup \{([^}]*)\}/.exec(css)?.[1]).toContain(
      'margin-block: calc(-1 * var(--k-space-2));',
    )
  })

  it('keeps the content of a panel as far from its head line as from its end, like an empty box in a flush one', () => {
    expect(/\.ui-panel__body \{([^}]*)\}/.exec(css)?.[1]).toMatch(/padding: var\(--k-space-8\) var\(--k-space-12\);/)
    expect(/\.ui-panel__body--flush \.ui-empty \{([^}]*)\}/.exec(css)?.[1]).toMatch(
      /margin: var\(--k-space-8\) var\(--k-space-12\);/,
    )
  })
})
