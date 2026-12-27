import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getRequestHeader, setResponseStatus } from 'h3'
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
    rebuildReferences: { method: 'POST', path: '/admin/references/rebuild' },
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

const pause: ServerPause = {
  reason: 'reference-index-building',
  done: 48,
  total: 100,
  failed: false,
  retryable: true,
  retryAfterSeconds: 1,
}
const cause = en['pause.indexBuilding.percent'].replace('{percent}', '48')
const filesCause = `${en['pause.indexBuilding.short.percent'].replace('{percent}', '48')} ${en['pause.noFinalDelete']}`
let building = true
let retryable = true
let details: Record<string, unknown> = {}
const background: (string | undefined)[] = []

const item: MediaTrashItem = {
  id: 'f1',
  filename: 'a.png',
  folder: '',
  contentType: 'image/png',
  size: 1,
  path: null,
  trashedAt: 1,
  expiresAt: Date.now() + 86_400_000,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
}

const unregisterAll: (() => void)[] = []
const answering = (path: string, ready: () => unknown) =>
  unregisterAll.push(
    registerEndpoint(`/api${path}`, {
      method: 'GET',
      handler: (event) => {
        background.push(getRequestHeader(event, 'x-kestrel-background'))
        if (!building) return ready()
        setResponseStatus(event, 503)
        return {
          error: 'the reference index cannot be read',
          code: 'TRANSIENT',
          retryable,
          step: 'references.report',
          details,
        }
      },
    }),
  )

beforeEach(() => {
  building = true
  retryable = true
  details = { reason: 'reference-index-building', done: 48, total: 100, retryAfterSeconds: 1 }
  background.length = 0
  answering('/media/referrers', () => ({ referrers: {} }))
  answering('/media/f1/referrers', () => ({ referrers: [] }))
  answering('/admin/references/broken', () => [])
  unregisterAll.push(
    registerEndpoint('/api/media/trash', { method: 'GET', handler: () => ({ items: [item], total: 1 }) }),
  )
})

afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

const describedText = (element: Element | null) =>
  document.getElementById(element?.getAttribute('aria-describedby') ?? '')?.textContent ?? ''
const found = (selector: string) =>
  vi.waitFor(() => {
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
    const state = removalState('delete', {
      files: 1,
      unverified: true,
      pause,
      checkFailure: { message: cause, fix: en['pause.wait.fix'] },
      entries: [{ id: 'a', name: 'a.jpg', path: null, contentType: 'image/jpeg', refs: [] }],
    })
    await wrapper.setProps({ state })

    const confirm = await found('[data-test="remove-confirm"]')
    expect(confirm.getAttribute('aria-disabled')).toBe('true')
    expect(describedText(confirm)).toContain(filesCause)
    expect(describedText(confirm)).toContain(en['pause.auto'])
    expect(describedText(confirm)).not.toContain(en['pause.wait.fix'])
    expect(document.body.textContent).not.toContain(en['media.remove.unverified'])
  })

  it('asks again for the media delete only when a person does, where nothing repeats it', async () => {
    const wrapper = await mountSuspended(MediaDeleteDialog, { attachTo: document.body, props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    const missing: ServerPause = { reason: 'reference-index-migration-pending', failed: false, retryable: false }
    await wrapper.setProps({
      state: removalState('delete', {
        files: 1,
        unverified: true,
        pause: missing,
        checkFailure: { message: en['pause.migrationPending'] },
        entries: [{ id: 'a', name: 'a.jpg', path: null, contentType: 'image/jpeg', refs: [] }],
      }),
    })
    const again = await found('[data-test="pause-again"]')
    again.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('leaves the removal of one translation open and locks the rest', async () => {
    const report: BatchDeleteReport = {
      count: 1,
      blocked: [],
      broken: [],
      unknown: [],
      undecided: false,
      checked: false,
      verifiable: true,
      order: ['a'],
      pause,
    }
    await mounted(CollectionDeleteDialog, {
      props: { open: true, report, translation: { locale: 'de', others: ['en'], defaultLocale: 'en' } },
    })
    await found('.collection-delete__caution')
    const buttons = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')]
    const translation = buttons.find((button) =>
      button.textContent?.includes(en['list.deleteTranslationOnly'].split('{')[0]!.trim()),
    )!
    expect(translation.getAttribute('aria-disabled')).toBeNull()
    expect(buttons.filter((button) => button.getAttribute('aria-disabled') === 'true')).toHaveLength(1)
  })

  it('locks the delete of entries and says why, never that nothing uses them', async () => {
    const report: BatchDeleteReport = {
      count: 1,
      blocked: [],
      broken: [],
      unknown: [],
      undecided: false,
      checked: false,
      verifiable: true,
      order: ['a'],
      pause,
    }
    const wrapper = await mounted(CollectionDeleteDialog, { props: { open: true, report } })

    const caution = await found('.collection-delete__caution')
    expect(caution.textContent).toContain(cause)
    const buttons = [...document.body.querySelectorAll('.ui-dialog__footer button')].filter(
      (b) => b.getAttribute('aria-disabled') === 'true',
    )
    expect(buttons).toHaveLength(1)
    expect(describedText(buttons[0]!)).toContain(cause)
    buttons[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.emitted('retryPause')).toBeUndefined()
  })

  it('locks deleting for good in the media trash and lifts the lock by itself', async () => {
    const wrapper = await mounted(MediaTrash)
    const notice = await found('[data-test="trash-paused"]')
    expect(notice.textContent).toContain(filesCause)
    const locked = () => wrapper.findAll('button[aria-disabled="true"]')
    await vi.waitFor(() => expect(locked()).toHaveLength(2))
    for (const button of locked()) expect(button.attributes('aria-describedby')).toBe(notice.id)

    building = false
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-paused"]').exists()).toBe(false), { timeout: 3000 })
    expect(locked()).toHaveLength(0)
  })

  it('shows the cause instead of the usage of a file, and the usage once it is done', async () => {
    const wrapper = await mounted(MediaUsageSection, { props: { fileId: 'f1', open: true } })
    await vi.waitFor(() => expect(wrapper.text()).toContain(filesCause))
    building = false
    await vi.waitFor(() => expect(wrapper.text()).not.toContain(filesCause), { timeout: 3000 })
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

  it('keeps the announced text free of the number and says when it is over', async () => {
    const wrapper = await mounted(MediaUsageSection, { props: { fileId: 'f1', open: true } })
    await vi.waitFor(() => expect(wrapper.text()).toContain(filesCause))
    const spoken = () =>
      wrapper
        .findAll('[role="status"]')
        .map((region) => region.text())
        .join(' ')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(spoken()).toContain(`${en['pause.indexBuilding.short']} ${en['pause.noFinalDelete']}`)
    expect(spoken()).not.toContain('48')
    building = false
    await vi.waitFor(() => expect(spoken()).toContain(en['pause.over']), { timeout: 3000 })
  })

  it('names the cause in one short line where an alert elsewhere says it in full', async () => {
    const wrapper = await mounted(MediaUsageSection, { props: { fileId: 'f1', open: true, saidAbove: true } })
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain(en['pause.indexBuilding.short.percent'].replace('{percent}', '48')),
    )
    expect(wrapper.text()).not.toContain(cause)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('locks the rebuild button while the rebuild runs, without a second button', async () => {
    const wrapper = await mounted(SystemReferences)
    await vi.waitFor(() => expect(wrapper.text()).toContain(cause))
    const buttons = wrapper.findAll('button')
    expect(buttons.map((button) => button.text())).toEqual([en['refs.rebuild']])
    expect(buttons[0]!.attributes('aria-disabled')).toBe('true')
    expect(describedText(buttons[0]!.element)).toContain(cause)
  })

  it('says of a failed rebuild that it failed, and lets it be started at once', async () => {
    details = { reason: 'reference-index-building', retryAfterSeconds: 60, failed: true }
    const wrapper = await mounted(SystemReferences)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['pause.indexFailed']))
    expect(wrapper.text()).toContain(en['refs.pillFailed'])
    expect(wrapper.text()).not.toContain(en['refs.pillWaiting'])
    const buttons = wrapper.findAll('button')
    expect(buttons.map((button) => button.text())).toEqual([en['refs.rebuild']])
    expect(buttons[0]!.attributes('aria-disabled')).toBeUndefined()
  })

  it('offers only asking again where a migration is missing', async () => {
    details = { reason: 'reference-index-migration-pending' }
    retryable = false
    const wrapper = await mounted(SystemReferences)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['pause.migrationPending']))
    expect(wrapper.findAll('button').map((button) => button.text())).toEqual([en['common.retry']])
  })

  it('moves to the trash although the use is unknown, and says only that', async () => {
    const wrapper = await mountSuspended(MediaDeleteDialog, { attachTo: document.body, props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps({
      state: removalState('trash', {
        files: 1,
        unverified: true,
        entries: [{ id: 'a', name: 'a.jpg', path: null, contentType: 'image/jpeg', refs: [] }],
      }),
    })
    const confirm = await found('[data-test="remove-confirm"]')
    expect(confirm.getAttribute('aria-disabled')).toBeNull()
    expect(document.body.textContent).toContain(en['media.remove.unverified'])
  })

  it('keeps deleting for good locked after a run that was refused', async () => {
    building = false
    unregisterAll.push(
      registerEndpoint('/api/media/trash/purge', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 503)
          return {
            error: 'the reference index cannot be read',
            code: 'TRANSIENT',
            retryable: true,
            step: 'references.guard:media',
            details: { reason: 'reference-index-building', done: 48, total: 100, retryAfterSeconds: 60 },
          }
        },
      }),
    )
    const wrapper = await mounted(MediaTrash)
    await vi.waitFor(() =>
      expect(
        wrapper.findAll('button').filter((b) => b.attributes('aria-label')?.includes('a.png')).length,
      ).toBeGreaterThan(0),
    )
    const purge = wrapper
      .findAll('button')
      .find((b) => b.attributes('aria-label') === en['media.trash.purgeItem'].replace('{name}', 'a.png'))!
    await purge.trigger('click')
    const confirm = await found('[data-test="remove-confirm"]')
    await vi.waitFor(() => expect(confirm.hasAttribute('disabled')).toBe(false))
    confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-paused"]').exists()).toBe(true), { timeout: 3000 })
    await vi.waitFor(() => expect(wrapper.findAll('button[aria-disabled="true"]').length).toBeGreaterThan(0))
  })

  it('asks on its own as a background request', async () => {
    await mounted(MediaUsageSection, { props: { fileId: 'f1', open: true } })
    await vi.waitFor(() => expect(background.length).toBeGreaterThan(1), { timeout: 3000 })
    expect(background[0]).toBeUndefined()
    expect(background[1]).toBe('1')
  })

  it('gives every part that waits for the person a way to ask again', async () => {
    details = { reason: 'reference-index-migration-pending' }
    retryable = false
    const wrapper = await mounted(MediaTrash)
    const again = await found('[data-test="pause-again"]')
    background.length = 0
    building = false
    again.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-paused"]').exists()).toBe(false))
    expect(background).toEqual([undefined])
  })

  it('says of a run that did not go through what to do about it, in the delete dialog and in the list of results', async () => {
    const reason = { message: cause, fix: en['pause.wait.fix'] }
    const wrapper = await mountSuspended(MediaDeleteDialog, { attachTo: document.body, props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps({
      state: removalState('delete', {
        files: 1,
        finished: true,
        skipped: [{ id: 'a', name: 'a.jpg', reason, notRun: true }],
        outcome: { done: 0, total: 1 },
      }),
    })
    const shown = await found('.ui-dialog__stack [data-test="bulk-not-run"]')
    expect(shown.textContent).toContain(cause)
    expect(shown.textContent).toContain(en['pause.wait.fix'])
    expect(shown.textContent).toContain('a.jpg')
    expect(shown.textContent).not.toContain(en['bulkJob.heading.left'])
    expect(document.body.querySelector('.ui-dialog__stack .ui-alert')).toBeNull()
    expect(document.body.querySelector('.ui-dialog__stack')?.textContent).not.toContain(en['media.remove.notRun'])
    expect(document.body.querySelector('.ui-dialog__stack [role="status"]')?.textContent).toContain(cause)
    expect(document.body.querySelector('[data-test="remove-cancel"]')?.className).toContain('ghost')

    const rows = [{ id: 'e1', name: 'Entry', reason, triable: true, notRun: true }]
    const result = await mounted(BulkResult, { props: { rows, left: [] } })
    expect(result.find('[data-test="bulk-not-run"]').text()).toContain(cause)
    expect(result.find('[data-test="bulk-not-run"]').text()).toContain(en['pause.wait.fix'])
    expect(result.find('[data-test="bulk-not-run"] h3').exists()).toBe(false)
  })
})
