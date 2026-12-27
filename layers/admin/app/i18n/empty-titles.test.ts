import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

const APP = fileURLToPath(new URL('..', import.meta.url))
const EMPTY_STATE_TITLE = /<(?:KestrelUi|Ui)?EmptyState\b[^>]*?\s:title="([^"]*)"/g
const FULL_SENTENCES = new Set(['insights.graph.selectHint', 'mediaDetail.empty', 'revisions.selectHint'])

const titleKeys = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.vue'))
  .flatMap((file) => [...readFileSync(join(APP, file), 'utf8').matchAll(EMPTY_STATE_TITLE)])
  .flatMap((match) => [...(match[1] ?? '').matchAll(/'([a-z]\w*(?:\.\w+)+)'/g)].map((key) => key[1] ?? ''))

describe('the title of an empty box', () => {
  it.each(Object.entries({ de, en }))(
    'is a heading without a final period in %s',
    (_, catalog: Record<string, string>) => {
      expect(titleKeys.length).toBeGreaterThan(20)
      expect(
        titleKeys
          .filter((key) => !FULL_SENTENCES.has(key) && /\.$/.test(catalog[key] ?? ''))
          .map((key) => `${key}: ${catalog[key]}`),
      ).toEqual([])
    },
  )
})
