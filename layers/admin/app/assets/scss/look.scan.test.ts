import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))

const sources = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(vue|scss|ts)$/.test(name) && !/\.test\.ts$|__fixtures__/.test(name))
  .map((name) => ({ name: relative(APP, join(APP, name)), text: readFileSync(join(APP, name), 'utf8') }))

function filesWith(pattern: RegExp): string[] {
  return sources
    .filter((source) => pattern.test(source.text))
    .map((source) => source.name)
    .sort()
}

describe('hyphenation', () => {
  it('is switched on only for headings of prose, never where an address, path, key or id is drawn', () => {
    expect(filesWith(/hyphens:\s*auto/)).toEqual([
      'assets/scss/_combobox.scss',
      'components/BlockFields.vue',
      'components/RecordName.vue',
      'components/TransferEntryList.vue',
      'components/ui/Dialog.vue',
      'components/ui/Field.vue',
      'components/ui/Fieldset.vue',
      'components/ui/ReferenceList.vue',
    ])
  })
})

describe('text fill colour', () => {
  it('follows the text colour outside a selection, so a placeholder or a disabled control can set its own', () => {
    const own = sources.flatMap((source) =>
      [...source.text.replace(/::selection\s*\{[^}]*\}/g, '').matchAll(/-webkit-text-fill-color:\s*([^;]+);/g)]
        .map((match) => match[1]?.trim())
        .filter((value) => value !== 'currentcolor' && value !== 'inherit')
        .map((value) => `${source.name}: ${value}`),
    )
    expect(own).toEqual([])
  })
})

describe('row menus', () => {
  it('draw the icon of an action everywhere the action is offered', () => {
    const bare = sources
      .filter((source) => source.name !== 'composables/useRecordMenus.ts')
      .flatMap((source) =>
        source.text
          .split('\n')
          .filter(
            (line) =>
              /\bvalue: '(edit|rename|duplicate|delete|remove|read|undo|redo)'/.test(line) &&
              /\blabel\b|\blabelKey\b/.test(line) &&
              !/\bicon\b/.test(line),
          )
          .map((line) => `${source.name}: ${line.trim()}`),
      )
    expect(bare).toEqual([])
  })
})

describe('the mark of the selected entry', () => {
  it('has no rounded corner', () => {
    expect(
      filesWith(/border-(start|end)-end-radius[^;]*;\s*(border-end-end-radius[^;]*;\s*)?background: var\(--k-accent\)/),
    ).toEqual([])
  })
})
