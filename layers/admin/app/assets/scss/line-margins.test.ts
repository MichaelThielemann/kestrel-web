import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))

const ALLOWED = ['components/ui/MessageLines.vue']

const files = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => /\.(vue|scss)$/.test(name))

function heightMargins(source: string): string[] {
  return [...source.matchAll(/(?<![\w-])margin(?:-block(?:-start|-end)?|-top|-bottom)?:([^;{}]*)/g)]
    .filter((match) => /--k-h-|--k-leading-|--ui-control-h/.test(match[1] ?? ''))
    .map((match) => match[0].trim())
}

const found = files.filter((name) => heightMargins(readFileSync(join(APP, name), 'utf8')).length > 0)

describe('the vertical margins of the admin', () => {
  it('never make up for a height that differs from its neighbour', () => {
    expect(found.filter((name) => !ALLOWED.includes(name))).toEqual([])
  })

  it('still need every exception', () => {
    expect(ALLOWED.filter((name) => !found.includes(name))).toEqual([])
  })

  it('are told from other declarations', () => {
    expect(
      heightMargins('a { margin-block-start: calc((var(--k-h-control) - var(--k-h-control-sm)) / 2); }'),
    ).toHaveLength(1)
    expect(heightMargins('a { margin: calc(var(--k-leading-md) / 2) 0 0 }')).toHaveLength(1)
    expect(heightMargins('a { margin: 0; line-height: var(--k-leading-md); }')).toEqual([])
    expect(
      heightMargins('a { scroll-margin-block-start: var(--k-h-bar); margin-inline-end: var(--k-h-target-min); }'),
    ).toEqual([])
  })
})
