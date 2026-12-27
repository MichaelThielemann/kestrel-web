import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'

const FILES = [
  'DashDeliveryAlert.vue',
  'DashDeliveryStaleAlert.vue',
  'DashImagesFailedAlert.vue',
  'DashMigrationsAlert.vue',
  'DashReplicationAlert.vue',
  '../pages/admin/index.vue',
]
const source = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')
const ENDING =
  /^(events\.dash(Dead|FailedInline)|images\.dashFailed|migrations\.dashPending|refs\.dashAlert)_|^replication\.dashTitle$|^dash\.deliveryStaleFailed/

describe('the rows of the overview that lead to a tab', () => {
  it.each(FILES)('give the title in %s the shared style', (file) => {
    const rows = source(file).match(/class="dash__alert[ "]/g) ?? []
    const titles = source(file).match(/class="dash__title"/g) ?? []
    expect(rows.length).toBeGreaterThan(0)
    expect(titles).toHaveLength(rows.length)
  })

  it.each([
    ['en', en, '– review'],
    ['de', de, '– prüfen'],
  ] as const)('end the same way in %s', (_lang, catalog, ending) => {
    const titles = Object.entries(catalog).filter(([key]) => ENDING.test(key))
    expect(titles.length).toBeGreaterThan(8)
    expect(titles.filter(([, text]) => !text.endsWith(ending)).map(([key]) => key)).toEqual([])
  })
})
