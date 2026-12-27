import { setResponseStatus } from 'h3'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VueWrapper } from '@vue/test-utils'
import type { AdminSchema, StaleStatus, TypeStatus } from '#kestrel-admin/types/api'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import SystemDeliveryStale from './SystemDeliveryStale.vue'

const publishAllPages: Capability = { method: 'POST', path: '/admin/publish-all/pages' }
const pagesStaleStatus: Capability = { method: 'GET', path: '/admin/publish-status/pages' }
const retryStalePages: Capability = { method: 'POST', path: '/admin/publish-stale/pages/retry' }
const fullCapabilities: AdminSchema['capabilities'] = {
  publishAllPages,
  pagesStaleStatus,
  retryStalePages,
  eventsDeliveryStatus: { method: 'GET', path: '/admin/events/status' },
}

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { ...fullCapabilities },
  llmsFull: true,
  robots: true,
  sitemap: true,
}

const noneWithheld: StaleStatus['withheld'] = { redirected: 0, gone: 0, redirectedFiles: 'keep' }

const redirectRules: AdminSchema['collections'][number] = {
  name: 'redirects',
  mode: 'single',
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'system',
  fields: {},
  fieldLayout: [],
  capabilities: { get: { method: 'GET', path: '/redirects' } },
}

const pageEditing: AdminSchema['collections'][number] = {
  ...redirectRules,
  name: 'pages',
  mode: 'multi',
  capabilities: { readAny: { method: 'GET', path: '/admin/pages/:id' } },
}

function staleStatus(over: Partial<StaleStatus> = {}): StaleStatus {
  return {
    stale: 0,
    failed: 0,
    rendering: 0,
    unknown: 0,
    oldestStaleAt: null,
    abandoned: 0,
    exports: { indexes: null, llmsFull: null, search: null, data: null },
    undelivered: null,
    orphans: null,
    removals: 0,
    failures: { total: 0, retrying: 0, withoutType: 0 },
    withheld: noneWithheld,
    ...over,
  }
}

function text(key: keyof typeof en, params: Record<string, string | number> = {}): string {
  return Object.entries(params).reduce<string>((out, [name, value]) => out.replace(`{${name}}`, String(value)), en[key])
}

function plain(message: string): string {
  return message.replaceAll('`', '')
}

function buttonNamed(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((candidate) => candidate.text() === label)
  if (!button) throw new Error(`expected a button "${label}"`)
  return button
}

describe('SystemDeliveryStale', () => {
  const unregisterAll: (() => void)[] = []
  let listedWithheld: TypeStatus['withheld']['outputs'] = []
  let listedFailures: TypeStatus['failures']['outputs'] = []
  let listedWithoutText: TypeStatus['withoutText']['outputs'] = []

  async function mountWith(...answers: StaleStatus[]) {
    let call = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-status/pages', {
        method: 'GET',
        handler: () => answers[Math.min(call++, answers.length - 1)],
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/delivery-status/pages', {
        method: 'GET',
        handler: () => ({
          failures: { total: listedFailures.length, outputs: listedFailures },
          withheld: { redirected: 0, gone: 0, outputs: listedWithheld },
          withoutText: { total: listedWithoutText.length, outputs: listedWithoutText },
        }),
      }),
    )
    const typeStatus = { method: 'GET' as const, path: '/admin/delivery-status/pages' }
    const pages = schema.collections.find((collection) => collection.name === 'pages') ?? {
      ...pageEditing,
      capabilities: {},
    }
    schema.collections = [
      ...schema.collections.filter((collection) => collection !== pages),
      { ...pages, capabilities: { ...pages.capabilities, typeStatus } },
    ]
    await useSchema().load()
    return mountSuspended(SystemDeliveryStale, { attachTo: document.body })
  }

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    schema.capabilities = { ...fullCapabilities }
    schema.llmsFull = true
    schema.robots = true
    delete schema.robotsPolicy
    schema.sitemap = true
    schema.collections = []
    listedWithheld = []
    listedFailures = []
    listedWithoutText = []
    for (const toast of [...useToast().items]) useToast().dismiss(toast.id)
  })

  it('folds the text of the server under a neutral cause for who may manage the system', async () => {
    listedFailures = [
      {
        type: 'pages',
        docId: 'a',
        locale: '',
        path: '/a',
        what: 'render',
        error: 'storage is full',
        since: 1,
        attemptsLeft: 1,
      },
    ]

    const wrapper = await mountWith(staleStatus({ failed: 1, failures: { total: 1, retrying: 0, withoutType: 0 } }))

    const note = await vi.waitFor(() => wrapper.get('.delivery-note:has(details)'))
    expect(note.text()).toContain(en['reason.seeServerMessage'])
    expect(note.get('details summary').text()).toBe(en['reason.serverMessage'])
    expect(note.get('details code').text()).toBe('storage is full')
    wrapper.unmount()
  })

  it('offers to try again where the status could not be loaded, and shows it once it can', async () => {
    let failing = true
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-status/pages', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return staleStatus()
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemDeliveryStale, { attachTo: document.body })
    const retry = await vi.waitFor(() => wrapper.get('.ui-alert--error .ui-alert__actions button'))
    expect(retry.text()).toBe(en['common.retry'])
    failing = false
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
    wrapper.unmount()
  })

  it('says the failed pages once, in the notes, with the retry below the failures', async () => {
    listedFailures = [
      {
        type: 'pages',
        docId: 'a',
        locale: '',
        path: '/a',
        what: 'render',
        error: 'storage is full',
        since: 1,
        attemptsLeft: 0,
      },
    ]

    const wrapper = await mountWith(
      staleStatus({ failed: 1, failures: { total: 1, retrying: 0, withoutType: 0 }, orphans: { at: 1, count: 2 } }),
    )

    const note = await vi.waitFor(() => wrapper.get('.delivery-note:has(li)'))
    expect(wrapper.find('.delivery-stale__line[data-tone="failed"]').exists()).toBe(false)
    const actions = wrapper.get('.delivery-stale__actions').element
    expect(note.element.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const orphans = wrapper.get('.delivery-note[data-tone="info"]').element
    expect(actions.compareDocumentPosition(orphans) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    wrapper.unmount()
  })

  it('counts a page with a text over a limit as failed only, without a retry that cannot repair it', async () => {
    const error = '/a: Block "prose" (position 1, id b1) has a text at "/body" that is not read: markup-too-deep'
    listedFailures = [
      { type: 'pages', docId: 'a', locale: '', path: '/a', what: 'render', error, since: 1, attemptsLeft: 2 },
    ]

    const wrapper = await mountWith(staleStatus({ stale: 1, failures: { total: 1, retrying: 1, withoutType: 0 } }))

    await vi.waitFor(() => expect(wrapper.find('.delivery-note:has(li)').exists()).toBe(true))
    expect(wrapper.text()).not.toContain(text('delivery.waitingOne', { n: 1 }))
    expect(wrapper.find('.delivery-stale__progress-text').exists()).toBe(false)
    expect(wrapper.findAll('button').map((button) => button.text())).not.toContain(en['delivery.retryFailed'])
    wrapper.unmount()
  })

  it('shows a failed status load as cause and fix line', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-status/pages', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 503)
          return {
            error: 'the disk is full',
            code: 'TRANSIENT',
            step: 'content.list',
            details: { reason: 'storage-full' },
          }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemDeliveryStale, { attachTo: document.body })

    await vi.waitFor(() =>
      expect(wrapper.get('.delivery-stale__line[data-tone="failed"] .fix-line').text()).toContain(
        en['reason.storage.storage-full.adminFix'],
      ),
    )
    const failure = wrapper.get('.delivery-stale__line[data-tone="failed"]')
    expect(failure.classes()).toContain('ui-alert--error')
    expect(failure.attributes('role')).toBe('alert')
    wrapper.unmount()
  })

  it('shows the waiting, failed and untracked counts, each with an icon and its words, without reading them out on load', async () => {
    const wrapper = await mountWith(staleStatus({ stale: 4, failed: 2, unknown: 3 }))
    await vi.waitFor(() => expect(wrapper.text()).toContain(text('delivery.waiting', { n: 4 })))
    const lines = wrapper.findAll('.delivery-stale__line')
    expect(lines.map((line) => line.text())).toEqual([
      text('delivery.waiting', { n: 4 }),
      text('delivery.failedRenders', { n: 2 }),
      text('delivery.unknown', { n: 3 }),
    ])
    for (const line of lines) expect(line.find('svg').exists()).toBe(true)
    const region = wrapper.get('[role="status"]')
    expect(region.attributes('aria-live')).toBe('polite')
    expect(region.text()).toBe('')
    wrapper.unmount()
  })

  it.each([
    [{ stale: 0, failed: 0, unknown: 0 }, 'delivery.statusCurrent', 'success'],
    [{ stale: 2, failed: 0, unknown: 0 }, 'delivery.statusWaiting', 'warning'],
    [{ stale: 2, failed: 1, unknown: 0 }, 'delivery.statusFailed', 'danger'],
    [{ stale: 0, failed: 0, unknown: 3 }, 'delivery.statusUnknown', 'muted'],
    [{ stale: 2, rendering: 1 }, 'delivery.statusRendering', 'info'],
  ] as const)(
    'names the state of the backlog in a status pill in the panel head (%j)',
    async (counts, key, variant) => {
      const wrapper = await mountWith(staleStatus(counts))
      await vi.waitFor(() => expect(wrapper.find('.ui-panel__head .ui-badge').exists()).toBe(true))
      const pill = wrapper.get('.ui-panel__head .ui-badge')
      expect(pill.text()).toBe(en[key])
      expect(pill.attributes('data-variant')).toBe(variant)
      wrapper.unmount()
    },
  )

  it('offers re-rendering everything as the primary action of the head', async () => {
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))
    const button = buttonNamed(wrapper, en['delivery.publishAll'])
    expect(button.classes()).toContain('ui-button--primary')
    expect(button.element.closest('.ui-panel__head')).not.toBeNull()
    wrapper.unmount()
  })

  it('words a single waiting, failed or untracked page in the singular', async () => {
    const wrapper = await mountWith(staleStatus({ stale: 1, failed: 1, unknown: 1 }))
    await vi.waitFor(() => expect(wrapper.text()).toContain(text('delivery.waitingOne', { n: 1 })))
    expect(wrapper.findAll('.delivery-stale__line').map((line) => line.text())).toEqual([
      text('delivery.waitingOne', { n: 1 }),
      text('delivery.failedRendersOne', { n: 1 }),
      text('delivery.unknownOne', { n: 1 }),
    ])
    wrapper.unmount()
  })

  it('names nothing taken offline while the last change of the delivered types and languages took nothing offline', async () => {
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))
    expect(wrapper.find('.delivery-stale__undelivered').exists()).toBe(false)
    wrapper.unmount()
  })

  it('names each type and language whose pages were taken offline, without an empty language', async () => {
    const wrapper = await mountWith(
      staleStatus({
        undelivered: {
          at: Date.UTC(2026, 11, 1, 10, 30),
          outputs: [
            { type: 'blog', locale: 'de', count: 12 },
            { type: 'blog', locale: 'en', count: 1 },
            { type: 'pages', locale: '', count: 3 },
          ],
        },
      }),
    )
    await vi.waitFor(() => expect(wrapper.find('.delivery-stale__undelivered').exists()).toBe(true))
    const block = wrapper.get('.delivery-stale__undelivered')
    expect(block.get('p').text()).toMatch(
      /^On .+, pages were taken offline because their type or language is no longer delivered\. Number of pages by type and language:$/,
    )
    expect(block.findAll('li').map((item) => item.text())).toEqual(['Blog, German: 12', 'Blog, English: 1', 'Pages: 3'])
    wrapper.unmount()
  })

  it('says every page is current when nothing waits, failed or is untracked', async () => {
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('queues every page, reports how many, and shows the progress until the backlog is gone', async () => {
    const publish = vi.fn(() => ({ marked: 5 }))
    unregisterAll.push(registerEndpoint('/api/admin/publish-all/pages', { method: 'POST', handler: publish }))
    const wrapper = await mountWith(staleStatus(), staleStatus({ stale: 3 }))
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))

    await buttonNamed(wrapper, en['delivery.publishAll']).trigger('click')
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => toast.message)).toContain(text('delivery.queued', { marked: 5 })),
    )
    await vi.waitFor(() => expect(wrapper.find('[role="progressbar"]').exists()).toBe(true))
    const bar = wrapper.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('40')
    expect(bar.attributes('aria-valuetext')).toBe(text('delivery.progressValue', { done: 2, total: 5 }))
    expect(wrapper.text()).toContain(text('delivery.progressValue', { done: 2, total: 5 }))
    expect(wrapper.get('[role="status"]').text()).toBe(text('delivery.waiting', { n: 3 }))
    wrapper.unmount()
  })

  it("reads out an index export that failed after the re-renders it queued, in the row's words", async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-all/pages', { method: 'POST', handler: () => ({ marked: 2 }) }),
    )
    const at = Date.UTC(2026, 10, 13, 9, 0, 0)
    const written = {
      indexes: { at: at - 60_000, entries: 3, error: null, skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    const failed = {
      indexes: { at, entries: 0, error: 'EACCES: sitemap.xml', skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    schema.llmsFull = false
    const wrapper = await mountWith(
      staleStatus({ exports: written }),
      staleStatus({ stale: 2, exports: written }),
      staleStatus({ exports: failed }),
    )
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))

    await buttonNamed(wrapper, en['delivery.publishAll']).trigger('click')
    const time = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(at))
    const row = `sitemap.xml, robots.txt, and llms.txt: ${text('delivery.indexExportFailed', { at: time })} EACCES: sitemap.xml`
    await vi.waitFor(() => expect(wrapper.get('[role="status"]').text()).toBe(`${en['delivery.upToDate']} ${row}`))
    expect(wrapper.get('.delivery-exports__failure .server-message code').text()).toBe('EACCES: sitemap.xml')
    wrapper.unmount()
  })

  it('marks the running button busy while its request runs', async () => {
    let release: (value: { marked: number }) => void = () => {}
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-all/pages', {
        method: 'POST',
        handler: () =>
          new Promise((resolve) => {
            release = resolve
          }),
      }),
    )
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))
    const button = buttonNamed(wrapper, en['delivery.publishAll'])
    await button.trigger('click')
    await vi.waitFor(() => expect(button.attributes('aria-busy')).toBe('true'))
    release({ marked: 0 })
    await vi.waitFor(() => expect(button.attributes('aria-busy')).toBeUndefined())
    wrapper.unmount()
  })

  it('offers retrying the failed re-renders when some failed, and reports the result', async () => {
    const retry = vi.fn(() => ({ retried: 2 }))
    unregisterAll.push(registerEndpoint('/api/admin/publish-stale/pages/retry', { method: 'POST', handler: retry }))
    const wrapper = await mountWith(staleStatus({ failed: 2 }), staleStatus({ stale: 2 }))
    await vi.waitFor(() => expect(wrapper.text()).toContain(text('delivery.failedRenders', { n: 2 })))
    await buttonNamed(wrapper, en['delivery.retryFailed']).trigger('click')
    await vi.waitFor(() => expect(retry).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => toast.message)).toContain(text('delivery.retried', { retried: 2 })),
    )
    wrapper.unmount()
  })

  it('offers no retry without failures or without the capability', async () => {
    const withoutFailures = await mountWith(staleStatus({ stale: 1 }))
    await vi.waitFor(() => expect(withoutFailures.text()).toContain(text('delivery.waitingOne', { n: 1 })))
    expect(withoutFailures.findAll('button').some((button) => button.text() === en['delivery.retryFailed'])).toBe(false)
    withoutFailures.unmount()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()

    schema.capabilities = { publishAllPages, pagesStaleStatus }
    const withoutRetry = await mountWith(staleStatus({ failed: 2 }))
    await vi.waitFor(() => expect(withoutRetry.text()).toContain(text('delivery.failedRenders', { n: 2 })))
    expect(withoutRetry.findAll('button').some((button) => button.text() === en['delivery.retryFailed'])).toBe(false)
    withoutRetry.unmount()
  })

  it('lists the last index export and the last llms-full export with time and entries', async () => {
    const at = Date.UTC(2026, 10, 13, 8, 30, 0)
    const wrapper = await mountWith(
      staleStatus({
        exports: {
          indexes: { at, entries: 12, error: null, skipped: false },
          llmsFull: { at, entries: 1, error: null, skipped: false },
          search: null,
          data: null,
        },
      }),
    )
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(2))
    const time = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(at))
    expect(wrapper.findAll('h2').map((heading) => heading.text())).toContain(en['delivery.indexExportsTitle'])
    expect(
      wrapper.get('.delivery-exports__list').element.closest('section')?.querySelector('.ui-badge')?.textContent,
    ).toContain(en['delivery.statusWritten'])
    const rows = wrapper.findAll('.delivery-exports__row')
    expect(rows.map((row) => row.attributes('data-tone'))).toEqual(['current', 'current'])
    expect(rows[0]?.get('.delivery-exports__name').text()).toBe('sitemap.xml, robots.txt, and llms.txt')
    expect(rows[0]?.get('.delivery-exports__text').text()).toBe(
      text('delivery.indexExportWritten', { at: time, n: 12 }),
    )
    expect(rows[1]?.get('.delivery-exports__name').text()).toBe('llms-full.txt')
    expect(rows[1]?.get('.delivery-exports__text').text()).toBe(
      text('delivery.indexExportWrittenOne', { at: time, n: 1 }),
    )
    for (const row of rows) expect(row.find('svg').exists()).toBe(true)
    wrapper.unmount()
  })

  it('leads from llms-full.txt to the pages it holds without their text', async () => {
    const at = Date.UTC(2026, 10, 13, 9, 0, 0)
    schema.collections = [pageEditing]
    listedWithoutText = [{ type: 'pages', docId: 'a', locale: '', path: '/a' }]
    const wrapper = await mountWith(
      staleStatus({
        exports: {
          indexes: { at, entries: 3, error: null, skipped: false },
          llmsFull: { at, entries: 3, error: null, skipped: false, withoutText: 2 },
          search: null,
          data: null,
        },
      }),
    )
    const row = await vi.waitFor(() => wrapper.get('.delivery-exports__row[data-tone="warning"]'))
    await vi.waitFor(() =>
      expect(row.findAll('.delivery-rows li').map((item) => item.text())).toEqual([
        '/a',
        text('delivery.withheldMore', { n: 1 }),
      ]),
    )
    expect(row.get('.delivery-rows a').attributes('href')).toBe('/admin/pages/a')
    expect(row.text()).toContain(en['delivery.withoutTextCause'])
    expect(row.text()).toContain(en['delivery.withoutTextFix'])
    wrapper.unmount()
  })

  it('shows a failed export with its error and a skipped one with the reason', async () => {
    const at = Date.UTC(2026, 10, 13, 9, 0, 0)
    const wrapper = await mountWith(
      staleStatus({
        exports: {
          indexes: { at, entries: 0, error: 'blobstore unavailable', skipped: false },
          llmsFull: { at, entries: 0, error: null, skipped: true },
          search: null,
          data: null,
        },
      }),
    )
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(2))
    const time = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(at))
    const [failed, skipped] = wrapper.findAll('.delivery-exports__row')
    expect(failed?.attributes('data-tone')).toBe('failed')
    expect(failed?.get('.delivery-exports__text').text()).toBe(text('delivery.indexExportFailed', { at: time }))
    expect(
      failed?.findAll('.delivery-exports__hint, .delivery-exports__failure').map((part) => part.classes().at(-1)),
    ).toEqual(['delivery-exports__failure', 'delivery-exports__hint'])
    expect(failed?.get('.delivery-exports__failure .server-message code').text()).toBe('blobstore unavailable')
    expect(skipped?.attributes('data-tone')).toBe('skipped')
    expect(skipped?.get('.delivery-exports__text').text()).toBe(
      text('delivery.exportSkippedOne', { at: time, file: 'llms-full.txt' }),
    )
    expect(skipped?.find('.delivery-exports__failure').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says no export was recorded yet before the first one', async () => {
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(2))
    expect(wrapper.findAll('.delivery-exports__text').map((line) => line.text())).toEqual([
      en['delivery.indexExportNone'],
      en['delivery.indexExportNone'],
    ])
    wrapper.unmount()
  })

  it('lists only the index export while llms.full is off, even after a failed llms-full export', async () => {
    delete schema.llmsFull
    const at = Date.UTC(2026, 10, 13, 9, 0, 0)
    const wrapper = await mountWith(
      staleStatus({
        exports: {
          indexes: { at, entries: 3, error: null, skipped: false },
          llmsFull: { at, entries: 0, error: 'blobstore unavailable', skipped: false },
          search: null,
          data: null,
        },
      }),
    )
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(1))
    expect(wrapper.get('.delivery-exports__name').text()).toBe('sitemap.xml, robots.txt, and llms.txt')
    expect(wrapper.text()).not.toContain('blobstore unavailable')
    wrapper.unmount()
  })

  it('names only llms.txt and claims no robots.txt for a skipped export while robots and the sitemap are off', async () => {
    delete schema.robots
    delete schema.sitemap
    const at = Date.UTC(2026, 10, 13, 9, 0, 0)
    const wrapper = await mountWith(
      staleStatus({
        exports: { indexes: { at, entries: 0, error: null, skipped: true }, llmsFull: null, search: null, data: null },
      }),
    )
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(2))
    const time = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(at))
    const [indexes] = wrapper.findAll('.delivery-exports__row')
    expect(indexes?.get('.delivery-exports__name').text()).toBe('llms.txt')
    expect(indexes?.get('.delivery-exports__text').text()).toBe(
      text('delivery.exportSkippedOne', { at: time, file: 'llms.txt' }),
    )
    expect(wrapper.text()).not.toContain('robots.txt')
    wrapper.unmount()
  })

  it('warns on a policy nobody set that lets crawlers in, in words and not by color alone', async () => {
    schema.robotsPolicy = { policy: 'allow', source: 'default' }
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(3))
    const row = wrapper.get('.delivery-exports__policy')
    expect(row.attributes('data-tone')).toBe('warning')
    expect(row.get('.delivery-exports__name').text()).toBe(en['delivery.robotsPolicyName'])
    expect(row.get('.delivery-exports__text').text()).toBe(
      `${en['delivery.robotsPolicyAllow']} ${en['delivery.robotsSourceDefault']}`,
    )
    expect(row.get('.delivery-exports__hint').text()).toBe(plain(en['delivery.robotsPolicyHint']))
    expect(row.findAll('.delivery-exports__hint code').map((code) => code.text())).toEqual([
      'robots.policy',
      'KESTREL_ROBOTS_POLICY',
      'allow',
      'disallow',
    ])
    expect(row.find('svg').exists()).toBe(true)
    wrapper.unmount()
  })

  it('names a policy the environment set without a warning', async () => {
    schema.robotsPolicy = { policy: 'disallow', source: 'env' }
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(3))
    const row = wrapper.get('.delivery-exports__policy')
    expect(row.attributes('data-tone')).toBe('none')
    expect(row.get('.delivery-exports__text').text()).toBe(
      plain(`${en['delivery.robotsPolicyDisallow']} ${en['delivery.robotsSourceEnv']}`),
    )
    expect(row.get('.delivery-exports__text code').text()).toBe('KESTREL_ROBOTS_POLICY')
    expect(row.find('.delivery-exports__hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows no policy row while the site writes no robots.txt', async () => {
    delete schema.robots
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.findAll('.delivery-exports__row')).toHaveLength(2))
    expect(wrapper.find('.delivery-exports__policy').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows only the re-render button when the stale status is not offered', async () => {
    schema.capabilities = { publishAllPages }
    const wrapper = await mountWith(staleStatus())
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(buttonNamed(wrapper, en['delivery.publishAll']).exists()).toBe(true)
    expect(wrapper.find('.delivery-exports').exists()).toBe(false)
    wrapper.unmount()
  })

  it('prints what re-rendering does next to the button', async () => {
    schema.capabilities = { publishAllPages, pagesStaleStatus }
    const wrapper = await mountWith(staleStatus())
    expect(wrapper.text()).toContain(en['delivery.publishAllEffect'])
    wrapper.unmount()
  })

  it('offers neither the re-render button nor its effect without the capability', async () => {
    schema.capabilities = { pagesStaleStatus }
    const wrapper = await mountWith(staleStatus())
    expect(wrapper.text()).not.toContain(en['delivery.publishAllEffect'])
    expect(wrapper.findAll('.ui-panel__head button.ui-button--primary')).toHaveLength(0)
    wrapper.unmount()
  })

  const redirectedRow = (path: string, target: string, filesKept: boolean) => ({
    type: 'pages',
    docId: path,
    locale: 'en',
    path,
    reason: 'redirected' as const,
    target,
    filesKept,
  })
  const goneRow = (path: string) => ({
    type: 'pages',
    docId: path,
    locale: 'en',
    path,
    reason: 'gone' as const,
    filesKept: false,
  })

  function withheld(
    outputs: TypeStatus['withheld']['outputs'],
    over: Partial<StaleStatus['withheld']> = {},
  ): StaleStatus['withheld'] {
    listedWithheld = outputs
    return {
      redirected: outputs.filter((row) => row.reason === 'redirected').length,
      gone: outputs.filter((row) => row.reason === 'gone').length,
      redirectedFiles: 'keep',
      ...over,
    }
  }

  const groups = (wrapper: VueWrapper) => wrapper.findAll('.delivery-note')

  it.each([
    ['keep', true, 'delivery.redirectedKeptOne'],
    ['remove', false, 'delivery.redirectedRemovedOne'],
  ] as const)(
    'words a redirected address by whether its file stayed, with the switch on %s',
    async (redirectedFiles, filesKept, key) => {
      const wrapper = await mountWith(
        staleStatus({ withheld: withheld([redirectedRow('/about', '/team', filesKept)], { redirectedFiles }) }),
      )
      await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(1))
      const group = groups(wrapper)[0]!
      expect(group.get('p').text()).toBe(text(key, { n: 1 }))
      expect(group.findAll('li').map((item) => item.text().replace(/\s+/g, ' '))).toEqual([
        `/about → ${en['delivery.redirectsTo']} /team`,
      ])
      expect(group.find('button').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it('says per address what happened to the file when the rows differ', async () => {
    const wrapper = await mountWith(
      staleStatus({
        withheld: withheld([redirectedRow('/a', '/x', true), redirectedRow('/b', '/y', false)], {
          redirectedFiles: 'remove',
        }),
      }),
    )
    await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(1))
    expect(groups(wrapper)[0]!.get('p').text()).toBe(text('delivery.redirectedMixed', { n: 2 }))
    const items = groups(wrapper)[0]!
      .findAll('li')
      .map((item) => item.text())
    expect(items[0]).toContain(en['delivery.fileKept'])
    expect(items[1]).toContain(en['delivery.fileNone'])
    wrapper.unmount()
  })

  it('names gone addresses in a line of their own, without a target and without counting them as failed', async () => {
    const wrapper = await mountWith(
      staleStatus({ withheld: withheld([redirectedRow('/a', '/x', true), goneRow('/old')]) }),
    )
    await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(2))
    expect(groups(wrapper)[1]!.get('p').text()).toBe(text('delivery.goneOne', { n: 1 }))
    expect(
      groups(wrapper)[1]!
        .findAll('li')
        .map((item) => item.text()),
    ).toEqual(['/old'])
    expect(wrapper.findAll('[data-tone="failed"]')).toHaveLength(0)
    expect(wrapper.findAll('button').map((button) => button.text())).not.toContain(en['delivery.retryFailed'])
    expect(wrapper.text()).toContain(text('delivery.upToDateOthers', { n: 2 }))
    expect(wrapper.text()).not.toContain(en['delivery.upToDate'])
    expect(wrapper.text()).toContain(en['delivery.statusCurrent'])
    wrapper.unmount()
  })

  it('counts the addresses beyond the listed ones', async () => {
    const wrapper = await mountWith(
      staleStatus({ withheld: withheld([redirectedRow('/a', '/x', true)], { redirected: 23 }) }),
    )
    await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(1))
    expect(groups(wrapper)[0]!.get('p').text()).toBe(text('delivery.redirectedKept', { n: 23 }))
    expect(groups(wrapper)[0]!.findAll('li').at(-1)!.text()).toBe(text('delivery.withheldMore', { n: 22 }))
    wrapper.unmount()
  })

  it('shows no line for withheld addresses when there are none', async () => {
    const wrapper = await mountWith(staleStatus())
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['delivery.upToDate']))
    expect(groups(wrapper)).toHaveLength(0)
    wrapper.unmount()
  })

  it('lets a long address wrap after each slash, in path and target', async () => {
    schema.collections = [pageEditing]
    const wrapper = await mountWith(
      staleStatus({ withheld: withheld([redirectedRow('/a/b/c', 'https://elsewhere.example/x', true)]) }),
    )
    await vi.waitFor(() => expect(groups(wrapper).filter((group) => group.find('li').exists())).toHaveLength(1))
    const item = groups(wrapper)[0]!.get('li')
    expect(item.html().match(/<wbr>/g)).toHaveLength(5)
    expect(item.get('a').element.innerHTML.replace(/<!--.*?-->/g, '')).toBe('/a/<wbr>b/<wbr>c')
    wrapper.unmount()
  })

  it('links each path to its entry and the redirected group to the redirect rules', async () => {
    schema.collections = [redirectRules, pageEditing]
    const wrapper = await mountWith(
      staleStatus({ withheld: withheld([redirectedRow('/a', '/x', true), goneRow('/old')]) }),
    )
    await vi.waitFor(() => expect(groups(wrapper).filter((group) => group.find('li').exists())).toHaveLength(2))
    expect(groups(wrapper)[0]!.get('li a').attributes('href')).toBe('/admin/pages//a?locale=en')
    expect(groups(wrapper)[1]!.get('li a').attributes('href')).toBe('/admin/pages//old?locale=en')
    const rules = groups(wrapper)[0]!.get('p a')
    expect(rules.attributes('href')).toBe('/admin/system?tab=redirects')
    expect(rules.text()).toBe(en['redirects.note.open'])
    expect(groups(wrapper)[1]!.find('p a').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the path without a link to someone who may not open the entry', async () => {
    const wrapper = await mountWith(
      staleStatus({ withheld: withheld([redirectedRow('/a', '/x', true), goneRow('/old')]) }),
    )
    await vi.waitFor(() => expect(groups(wrapper).filter((group) => group.find('li').exists())).toHaveLength(2))
    for (const group of groups(wrapper)) expect(group.find('li a').exists()).toBe(false)
    expect(groups(wrapper)[0]!.get('li').text()).toContain('/a')
    expect(groups(wrapper)[1]!.get('li').text()).toBe('/old')
    wrapper.unmount()
  })

  it('leaves its links to the link style of the admin', async () => {
    schema.collections = [redirectRules, pageEditing]
    const wrapper = await mountWith(staleStatus({ withheld: withheld([redirectedRow('/a', '/x', true)]) }))
    await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(1))
    for (const link of groups(wrapper)[0]!.findAll('a')) expect(link.attributes('class') ?? '').toBe('')
    wrapper.unmount()
  })

  it('offers no link to the redirect rules to someone who cannot read them', async () => {
    const wrapper = await mountWith(staleStatus({ withheld: withheld([redirectedRow('/a', '/x', true)]) }))
    await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(1))
    expect(groups(wrapper)[0]!.find('p a').exists()).toBe(false)
    wrapper.unmount()
  })

  it('counts no further addresses for a reason that lists none', async () => {
    const wrapper = await mountWith(staleStatus({ withheld: withheld([], { redirected: 3 }) }))
    await vi.waitFor(() => expect(groups(wrapper)).toHaveLength(1))
    expect(groups(wrapper)[0]!.find('li').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(text('delivery.withheldMore', { n: 3 }))
    wrapper.unmount()
  })

  it('puts the retry of failed re-renders directly below the line about them', async () => {
    const wrapper = await mountWith(staleStatus({ failed: 2, stale: 1, withheld: withheld([goneRow('/old')]) }))
    await vi.waitFor(() => expect(wrapper.find('[data-tone="failed"]').exists()).toBe(true))
    const next = wrapper.get('[data-tone="failed"]').element.nextElementSibling
    expect(next?.textContent?.trim()).toBe(en['delivery.retryFailed'])
    wrapper.unmount()
  })
})
