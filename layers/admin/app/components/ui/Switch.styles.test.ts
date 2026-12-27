import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../../assets/scss/', import.meta.url))

function compiled(): string {
  const source = readFileSync(fileURLToPath(new URL('./Switch.vue', import.meta.url)), 'utf8')
  const block = /<style[^>]*lang="scss"[^>]*>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
  return compileString(block.replaceAll("'../../assets/scss/", `'${SCSS_DIR}`), { loadPaths: [SCSS_DIR] }).css
}

describe('KestrelUiSwitch styles', () => {
  it('stays as wide as its text and its track, also in a column that stretches its children', () => {
    expect(/\.ui-switch \{([^}]*)\}/.exec(compiled())?.[1]).toMatch(
      /inline-size: fit-content;\s+max-inline-size: 100%;/,
    )
  })
})
