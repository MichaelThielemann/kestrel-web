import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const SCSS_DIR = fileURLToPath(new URL('../assets/scss/', import.meta.url))
const compile = (source: string) => compileString(source, { loadPaths: [SCSS_DIR] }).css
const bar = (css: string) =>
  [...css.matchAll(/(?:^|\n)\.trash-bar \{([^}]*)\}/g)].flatMap(([, body = '']) =>
    body
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  )

describe('KestrelTrashBar styles', () => {
  it('has the measures of the bar over a list and none of its own', () => {
    const source = readFileSync(fileURLToPath(new URL('./TrashBar.vue', import.meta.url)), 'utf8')
    const block = /<style[^>]*>([\s\S]*?)<\/style>/.exec(source)?.[1] ?? ''
    const own = bar(compile(block.replace('../assets/scss/', '')))
    expect(own).not.toEqual([])
    expect(own).toEqual(bar(compile('@use "mixins"; .trash-bar { @include mixins.list-bar; }')))
  })
})
