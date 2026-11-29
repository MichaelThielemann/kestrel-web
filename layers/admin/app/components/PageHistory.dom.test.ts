import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import fullAccessSchemaFixture from '#kestrel-core/server/__fixtures__/admin-schema.json'
import type { RestoreBaseline } from '../utils/revision-restore'
import PageHistory from './PageHistory.vue'

const schema = boundaryCast<AdminSchema>(fullAccessSchemaFixture, 'json')

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const FIELD_KEYS = ['slug', 'title', 'body', 'status', 'shareImage', 'parent', 'layout']
const SAVED = { slug: 'team', title: 'Team', body: [], status: 'published', shareImage: '', parent: '', layout: '' }

function baseline(over: Partial<RestoreBaseline> = {}): RestoreBaseline {
  return {
    savedValues: SAVED,
    fieldKeys: FIELD_KEYS,
    emptyValues: {},
    blocksField: 'body',
    workflow: { field: 'status', live: 'published' },
    homeSlug: 'home',
    sharedFields: ['shareImage', 'parent', 'layout'],
    redirects: true,
    ...over,
  }
}

function summary(id: string, createdAt: number): RevisionSummary {
  return { id, collection: 'pages', documentId: 'p1', locale: 'de', parentId: null, createdAt, author: { id: 'u1', name: 'Anna' }, kind: 'save', label: null, status: 'published', live: true, bytes: 100, skipped: false }
}

function serveHistory(snapshot: Record<string, unknown> | null) {
  const older: RevisionDetail = { ...summary('r1', 1000), snapshot }
  unregisterAll.push(
    registerEndpoint('/api/admin/pages/p1/revisions', { method: 'GET', handler: () => ({ items: [summary('r2', 2000), summary('r1', 1000)], total: 2, head: 'r2' }) }),
    registerEndpoint('/api/admin/pages/p1/revisions/r1', { method: 'GET', handler: () => older }),
    registerEndpoint('/api/admin/pages/p1/revisions/r2', { method: 'GET', handler: () => ({ ...summary('r2', 2000), snapshot: SAVED }) }),
  )
}

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function openConfirm(over: Partial<RestoreBaseline> = {}) {
  const wrapper = await mountSuspended(PageHistory, {
    props: {
      open: true,
      collection: 'pages',
      id: 'p1',
      locale: 'de',
      canLabel: false,
      canRestore: true,
      dirty: false,
      values: SAVED,
      restoreBaseline: baseline(over),
      fieldKeys: FIELD_KEYS,
      fieldLabels: { layout: 'Layout', shareImage: 'Share image' },
      blocksField: 'body',
    },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.querySelector('[data-revision="r1"]')).not.toBeNull())
  document.querySelector<HTMLElement>('[data-revision="r1"]')?.click()
  await vi.waitFor(() => expect(document.body.textContent).toContain(en['revisions.restoreAction']))
  const restore = [...document.querySelectorAll('button')].find((button) => button.textContent?.includes(en['revisions.restoreAction']) && !button.disabled)
  await vi.waitFor(() => expect(restore).toBeDefined())
  restore?.click()
  await vi.waitFor(() => expect(document.body.textContent).toContain(en['revisions.confirmTitle']))
  return document.body.textContent ?? ''
}

describe('PageHistory restore confirmation', () => {
  it('says what a draft version does to a live page: offline, a new address, a moved parent and a field of every language', async () => {
    serveHistory({ ...SAVED, status: 'draft', slug: 'old-team', parent: 'p9', layout: 'wide' })
    const text = await openConfirm()

    expect(text).toContain(en['revisions.consequencesTitle'])
    expect(text).toContain(en['revisions.consequenceOffline'])
    expect(text).toContain(`${en['revisions.consequenceAddress']} ${en['revisions.consequenceRedirect']}`)
    expect(text).toContain(`${en['revisions.consequenceParent']} ${en['revisions.consequenceAllLocales']} ${en['revisions.consequenceRedirect']}`)
    expect(text).toContain(en['revisions.consequenceShared'].replace('{fields}', 'Layout'))
  })

  it('does not claim that nothing is deleted, only that the history keeps every version', async () => {
    serveHistory({ ...SAVED, status: 'draft' })
    const text = await openConfirm()

    expect(text).toContain(en['revisions.confirmBody'])
    expect(en['revisions.confirmBody']).not.toMatch(/Nothing is deleted/)
  })

  it('announces a republish of a live page whose version is live too, and no address change for the start page', async () => {
    serveHistory({ ...SAVED, slug: 'home', title: 'Old title' })
    const text = await openConfirm({ savedValues: { ...SAVED, slug: '' } })

    expect(text).toContain(en['revisions.consequenceRepublish'])
    expect(text).not.toContain(en['revisions.consequenceAddress'])
  })

  it('shows no consequences box when neither the page nor the version is live', async () => {
    serveHistory({ ...SAVED, status: 'draft', title: 'Old title' })
    const text = await openConfirm({ savedValues: { ...SAVED, status: 'draft' } })

    expect(text).not.toContain(en['revisions.consequencesTitle'])
  })
})
