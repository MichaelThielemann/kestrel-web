import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaTrashItem } from '#kestrel-admin/types/api'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { removalState } from '../utils/media-removal'
import type { ServerPause } from '../utils/server-pause'
import BulkResult from './BulkResult.vue'
import CollectionDeleteDialog from './CollectionDeleteDialog.vue'
import MediaDeleteDialog from './MediaDeleteDialog.vue'
import MediaTrash from './MediaTrash.vue'
import MediaUsageSection from './MediaUsageSection.vue'
import SystemReferences from './SystemReferences.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMediaTrash: { method: 'GET', path: '/media/trash' },
    purgeMedia: { method: 'POST', path: '/media/trash/purge' },
    emptyMediaTrash: { method: 'POST', path: '/media/trash/empty' },
    mediaReferrers: { method: 'GET', path: '/media/:id/referrers' },
    mediaReferrersMany: { method: 'GET', path: '/media/referrers' },
    brokenReferences: { method: 'GET', path: '/admin/references/broken' },
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const pause: ServerPause = { reason: 'reference-index-building', done: 48, total: 100, failed: false, retryable: true, retryAfterSeconds: 1 }
const cause = en['pause.indexBuilding.percent'].replace('{percent}', '48')
let building = true

const item: MediaTrashItem = {
  id: 'f1', filename: 'a.png', folder: '', contentType: 'image/png', size: 1, path: null, trashedAt: 1, expiresAt: Date.now() + 86_400_000,
  createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, textOrigin: { alt: null, description: null, title: null }, width: null, height: null, alt: null, title: null, description: null,
}

const unregisterAll: (() => void)[] = []
const answering = (path: string, ready: () => unknown) => unregisterAll.push(registerEndpoint(`/api${path}`, {
  method: 'GET',
  handler: (event) => {
    if (!building) return ready()
    setResponseStatus(event, 503)
    return { error: 'the reference index cannot be read', code: 'TRANSIENT', retryable: true, step: 'references.report', details: { reason: 'reference-index-building', done: 48, total: 100, retryAfterSeconds: 1 } }
  },
}))

beforeEach(() => {
  building = true
  answering('/media/referrers', () => ({ referrers: {} }))
  answering('/media/f1/referrers', () => ({ referrers: [] }))
  answering('/admin/references/broken', () => [])
  unregisterAll.push(registerEndpoint('/api/media/trash', { method: 'GET', handler: () => ({ items: [item], total: 1 }) }))
})

afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

const describedText = (element: Element | null) => document.getElementById(element?.getAttribute('aria-describedby') ?? '')?.textContent ?? ''
const found = (selector: string) => vi.waitFor(() => {
  const element = document.body.querySelector(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
})

async function mounted(...args: Parameters<typeof mountSuspended>) {
  const wrapper = await mountSuspended(args[0], { attachTo: document.body, ...args[1] })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('while the server rebuilds the reference index', () => {
  it('locks the media delete, says why beside the button and asks again', async () => {
    const wrapper = await mountSuspended(MediaDeleteDialog, { attachTo: document.body, props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    const state = removalState('delete', { files: 1, unverified: true, pause, checkFailure: { message: cause, fix: en['pause.wait.fix'] }, entries: [{ id: 'a', name: 'a.jpg', path: null, contentType: 'image/jpeg', refs: [] }] })
    await wrapper.setProps({ state })

    const confirm = await found('[data-test="remove-confirm"]')
    expect(confirm.getAttribute('aria-disabled')).toBe('true')
    expect(describedText(confirm)).toContain(cause)
    expect(document.body.textContent).not.toContain(en['media.remove.unverified'])
    await vi.waitFor(() => expect(wrapper.emitted('retry')).toBeTruthy(), { timeout: 3000 })
  })

  it('locks the delete of entries and says why, never that nothing uses them', async () => {
    const report: BatchDeleteReport = { count: 1, blocked: [], broken: [], unknown: [], undecided: false, checked: false, verifiable: true, order: ['a'], pause }
    const wrapper = await mounted(CollectionDeleteDialog, { props: { open: true, report } })

    const caution = await found('.collection-delete__caution')
    expect(caution.textContent).toContain(cause)
    const buttons = [...document.body.querySelectorAll('.ui-dialog__footer button')].filter((b) => b.getAttribute('aria-disabled') === 'true')
    expect(buttons).toHaveLength(1)
    expect(describedText(buttons[0]!)).toContain(cause)
    buttons[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('confirm')).toBeUndefined()
    await vi.waitFor(() => expect(wrapper.emitted('retryPause')).toBeTruthy(), { timeout: 3000 })
  })

  it('locks deleting for good in the media trash and lifts the lock by itself', async () => {
    const wrapper = await mounted(MediaTrash)
    const notice = await found('[data-test="trash-paused"]')
    expect(notice.textContent).toContain(cause)
    const locked = () => wrapper.findAll('button[aria-disabled="true"]')
    await vi.waitFor(() => expect(locked()).toHaveLength(2))
    for (const button of locked()) expect(button.attributes('aria-describedby')).toBe(notice.id)

    building = false
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-paused"]').exists()).toBe(false), { timeout: 3000 })
    expect(locked()).toHaveLength(0)
  })

  it('shows the cause instead of the usage of a file, and the usage once it is done', async () => {
    const wrapper = await mounted(MediaUsageSection, { props: { fileId: 'f1', open: true } })
    await vi.waitFor(() => expect(wrapper.text()).toContain(cause))
    building = false
    await vi.waitFor(() => expect(wrapper.text()).not.toContain(cause), { timeout: 3000 })
  })

  it('shows the progress of the rebuild among the broken references, never an empty report', async () => {
    const wrapper = await mounted(SystemReferences)
    await vi.waitFor(() => expect(wrapper.text()).toContain(cause))
    expect(wrapper.text()).toContain(en['refs.pillWaiting'])
    expect(wrapper.text()).toContain(en['refs.progress'].replace('{done}', '48').replace('{total}', '100'))
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('48')

    building = false
    await vi.waitFor(() => expect(wrapper.find('[role="progressbar"]').exists()).toBe(false), { timeout: 3000 })
  })

  it('says of a run that did not go through what to do about it, in the delete dialog and in the list of results', async () => {
    const reason = { message: cause, fix: en['pause.wait.fix'] }
    const wrapper = await mountSuspended(MediaDeleteDialog, { attachTo: document.body, props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps({ state: removalState('delete', { files: 1, finished: true, skipped: [{ id: 'a', name: 'a.jpg', reason, notRun: true }], outcome: { done: 0, total: 1 } }) })
    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert')?.textContent).toContain(en['pause.wait.fix']))

    const rows = [{ id: 'e1', name: 'Entry', reason, triable: true, notRun: true }]
    const result = await mounted(BulkResult, { props: { rows, left: [] } })
    expect(result.find('[data-test="bulk-not-run"]').text()).toContain(cause)
    expect(result.find('[data-test="bulk-not-run"]').text()).toContain(en['pause.wait.fix'])
    expect(result.find('[data-test="bulk-not-run"] h3').exists()).toBe(false)
  })
})
