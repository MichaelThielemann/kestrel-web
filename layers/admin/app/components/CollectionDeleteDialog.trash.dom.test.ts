import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { BatchDeleteReport } from '../utils/collection-ops'
import CollectionDeleteDialog from './CollectionDeleteDialog.vue'

const schema: AdminSchema = boundaryCast<AdminSchema>({
  locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
  collections: [
    { name: 'pages', capabilities: { trash: { method: 'GET', path: '/admin/pages/trash' } } },
    { name: 'news', capabilities: {} },
  ],
  features: [],
  capabilities: {},
}, 'json')
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const report = (over: Partial<BatchDeleteReport> = {}): BatchDeleteReport => ({ count: 1, referencedCount: 0, referenced: [], references: [], mountedCount: 0, plainCount: 1, checked: true, verifiable: true, order: [], ...over })

async function open(collection: string, over: Partial<BatchDeleteReport> = {}) {
  const wrapper = await mountSuspended(CollectionDeleteDialog, { props: { open: true, collection, name: 'Kontakt', report: report(over) }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return document.body.querySelector('[role="dialog"]')
}

describe('CollectionDeleteDialog with a trash', () => {
  it('says the entry moves to the trash and can be restored, instead of calling the delete irreversible', async () => {
    const dialog = await open('pages')
    expect(dialog?.textContent).toContain(en['list.trashSummary'])
    expect(dialog?.textContent).not.toContain(en['list.deleteSummaryIrreversible'])
  })

  it('names the number of entries that move to the trash', async () => {
    const dialog = await open('pages', { count: 3 })
    expect(dialog?.textContent).toContain(en['list.trashSummaryPlural'].replace('{n}', '3'))
  })

  it('keeps the irreversible wording where no trash catches the entry', async () => {
    const dialog = await open('news')
    expect(dialog?.textContent).toContain(en['list.deleteSummaryIrreversible'])
    expect(dialog?.textContent).not.toContain(en['list.trashSummary'])
  })
  it('counts only the entries that move when others refer to the rest', async () => {
    const dialog = await open('pages', { count: 3, referencedCount: 1, plainCount: 1, references: [{ type: 'news', id: 'n1', field: 'body' }] })
    expect(dialog?.querySelector('.ui-dialog__body p')?.textContent).toBe(en['list.trashSummaryPart'].replace('{n}', '2').replace('{total}', '3'))
  })
})
