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

const report = (over: Partial<BatchDeleteReport> = {}): BatchDeleteReport => ({ count: 1, blocked: [], broken: [], unknown: [], undecided: false, checked: true, verifiable: true, order: [], ...over })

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
    expect(dialog?.querySelector('.ui-dialog__title')?.textContent).toBe('Delete 3 entries?')
    expect(dialog?.querySelector('.ui-dialog__body p')?.textContent).toBe(en['list.trashSummaryPlural'])
  })

  it('keeps the irreversible wording where no trash catches the entry', async () => {
    const dialog = await open('news')
    expect(dialog?.textContent).toContain(en['list.deleteSummaryIrreversible'])
    expect(dialog?.textContent).not.toContain(en['list.trashSummary'])
  })

  it('counts only the entries that move when others refer to the rest', async () => {
    const dialog = await open('pages', { count: 3, blocked: [{ id: 'a', links: [], children: [], mounts: [], other: false, others: [] }] })
    expect(dialog?.querySelector('.ui-dialog__title')?.textContent).toBe('Delete 2 entries?')
  })
})

describe('CollectionDeleteDialog with a trash and a translation that cannot go on its own', () => {
  it('says beside the button that the whole entry goes to the trash', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', report: report({ translation: [{ reason: 'live', step: 's', type: 'pages', locale: 'de', id: 'a' }] }), translation: { locale: 'de', others: ['en'], defaultLocale: 'en' } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.trashWholeNote'])
    expect(document.body.textContent).not.toContain(en['list.deleteWholeIrreversible'])
  })
})
