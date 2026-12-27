import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus, type H3Event } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaStripPage } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import SystemMediaStrip from './SystemMediaStrip.vue'

const schema = (capabilities: AdminSchema['capabilities']): AdminSchema => ({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities,
})
const capable: AdminSchema['capabilities'] = { stripStoredMedia: { method: 'POST', path: '/admin/media/strip-stored' } }

function page(over: Partial<MediaStripPage> & { counts: MediaStripPage['counts'] }): MediaStripPage {
  return {
    ids: [],
    unchanged: [],
    failed: [],
    pending: 0,
    next: null,
    _events: { status: 'done', pipelines: [] },
    ...over,
  }
}

function button(root: ParentNode, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!found) throw new Error(`no button "${label}"`)
  return found
}

function dialog(): Element {
  const found = document.querySelector('.ui-dialog__content')
  if (!found) throw new Error('no dialog open')
  return found
}

describe('SystemMediaStrip', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function mountWith(
    capabilities: AdminSchema['capabilities'],
    answer: (body: Record<string, unknown>, event: H3Event) => MediaStripPage | Promise<MediaStripPage>,
  ) {
    const bodies: Record<string, unknown>[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(capabilities) }))
    unregisterAll.push(
      registerEndpoint('/api/admin/media/strip-stored', {
        method: 'POST',
        handler: async (event) => {
          const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          bodies.push(body)
          return answer(body, event)
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemMediaStrip, { attachTo: document.body })
    return { wrapper, bodies }
  }

  it('shows nothing without the capability, which the preset composes only while stripImageMetadata is on', async () => {
    const { wrapper } = await mountWith({}, () => page({ counts: { scanned: 0, changed: 0, unchanged: 0, failed: 0 } }))
    expect(wrapper.find('.ui-panel').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['media.strip.title'])
    wrapper.unmount()
  })

  it('asks for a confirmation that names the loss, and sends nothing when it is cancelled', async () => {
    const { wrapper, bodies } = await mountWith(capable, () =>
      page({ counts: { scanned: 0, changed: 0, unchanged: 0, failed: 0 } }),
    )
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    expect(dialog().textContent).toContain(en['media.strip.confirm'])
    expect(dialog().querySelector('[role="progressbar"]')).toBeNull()
    button(dialog(), en['common.cancel']).click()
    await flushPromises()
    expect(bodies).toHaveLength(0)
    expect(wrapper.find('.strip__result').exists()).toBe(false)
    wrapper.unmount()
  })

  it('walks every page with the next cursor and sums the counts over the pages', async () => {
    const pages: Record<string, MediaStripPage> = {
      first: page({
        ids: ['a'],
        counts: { scanned: 100, changed: 4, unchanged: 96, failed: 0 },
        pending: 7,
        next: 'p1',
      }),
      p1: page({ ids: ['b'], counts: { scanned: 100, changed: 2, unchanged: 98, failed: 0 }, pending: 3, next: 'p2' }),
      p2: page({ counts: { scanned: 12, changed: 1, unchanged: 11, failed: 0 }, pending: 0, next: null }),
    }
    const { wrapper, bodies } = await mountWith(
      capable,
      (body) => pages[typeof body.after === 'string' ? body.after : 'first']!,
    )
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(wrapper.find('.strip__result').exists()).toBe(true))
    expect(bodies).toEqual([{}, { after: 'p1' }, { after: 'p2' }])
    expect(wrapper.find('.strip__counts').text()).toContain(en['media.strip.changed_other'].replace('{count}', '7'))
    expect(wrapper.find('.strip__counts').text()).toContain(en['media.strip.unchanged_other'].replace('{count}', '205'))
    expect(wrapper.text()).toContain(en['media.strip.noneLeft'])
    expect(wrapper.get('.ui-badge').attributes('data-variant')).toBe('success')
    expect(wrapper.get('.ui-live-status').text()).toBe(
      en['media.strip.done'].replace('{changed}', '7').replace('{failed}', '0'),
    )
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).toBeNull())
    wrapper.unmount()
  })

  it('lists an item that could not be cleaned and an unfinished public copy as a warning, and counts what still waits', async () => {
    const { wrapper } = await mountWith(capable, () =>
      page({
        ids: ['a'],
        counts: { scanned: 3, changed: 1, unchanged: 1, failed: 1 },
        failed: [{ id: 'media/broken-1.jpg', message: 'bytes are missing', reason: 'missing' }],
        copyFailed: [{ id: 'a', message: 'copy', reason: 'copy-write' }],
        pending: 1,
      }),
    )
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(wrapper.find('.strip__failures').exists()).toBe(true))
    expect(wrapper.get('.strip__failures').text()).toContain(en['media.failureReason.missing'])
    expect(wrapper.get('.strip__failures').text()).not.toContain('media/broken-1.jpg')
    expect(wrapper.get('.strip__failures').text()).not.toContain('bytes are missing')
    expect(wrapper.find('.strip__count--bad').text()).toBe(en['media.strip.failedCount_one'])
    expect(wrapper.text()).toContain(en['media.strip.copyFailed_one'])
    expect(wrapper.text()).toContain(en['media.strip.pending_one'])
    expect(wrapper.get('.ui-badge').attributes('data-variant')).toBe('warning')
    wrapper.unmount()
  })

  it('keeps the pages it finished when a later page fails, and says so', async () => {
    const { wrapper } = await mountWith(capable, (body, event) => {
      if (body.after === undefined)
        return page({
          ids: ['a'],
          counts: { scanned: 100, changed: 5, unchanged: 95, failed: 0 },
          pending: 2,
          next: 'p1',
        })
      setResponseStatus(event, 409)
      return boundaryCast<MediaStripPage>(
        { error: 'media/default: stripImageMetadata is off', code: 'CONFLICT' },
        'json',
      )
    })
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(wrapper.find('.strip__result').exists()).toBe(true))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(true)
    expect(wrapper.find('.strip__counts').text()).toContain(en['media.strip.changed_other'].replace('{count}', '5'))
    expect(wrapper.text()).toContain(en['media.strip.interrupted'].replace('{pages}', '1'))
    expect(wrapper.get('.ui-badge').attributes('data-variant')).toBe('warning')
    wrapper.unmount()
  })

  it('stops between two pages and says that a new run continues', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { wrapper, bodies } = await mountWith(capable, async (body) => {
      if (body.after === undefined) {
        await gate
        return page({ counts: { scanned: 100, changed: 1, unchanged: 99, failed: 0 }, pending: 5, next: 'p1' })
      }
      return page({ counts: { scanned: 1, changed: 0, unchanged: 1, failed: 0 }, next: null })
    })
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('[data-test="strip-stop"]')).not.toBeNull())
    expect(dialog().querySelector('[role="progressbar"]')).not.toBeNull()
    button(dialog(), en['media.strip.stop']).click()
    release()
    await vi.waitFor(() => expect(wrapper.find('.strip__result').exists()).toBe(true))
    expect(bodies).toHaveLength(1)
    expect(wrapper.text()).toContain(en['media.strip.stopped'].replace('{pages}', '1'))
    expect(wrapper.get('.ui-badge').text()).toBe(en['media.strip.pillStopped'])
    wrapper.unmount()
  })

  it('shows only the alert when the first page fails, with no counts and no toast', async () => {
    useToast().clear()
    const { wrapper } = await mountWith(capable, (_body, event) => {
      setResponseStatus(event, 503)
      return boundaryCast<MediaStripPage>({ error: 'storage unavailable', code: 'TRANSIENT' }, 'json')
    })
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    expect(wrapper.find('.strip__counts').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['media.strip.noneLeft'])
    expect(useToast().items).toHaveLength(0)
    wrapper.unmount()
  })

  it('lists an item once when two pages report it', async () => {
    const { wrapper } = await mountWith(capable, (body) =>
      page({
        counts: { scanned: 1, changed: 0, unchanged: 0, failed: 1 },
        failed: [{ id: 'same', message: 'x', reason: 'unknown' }],
        next: body.after === undefined ? 'p1' : null,
      }),
    )
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(wrapper.find('.strip__failures').exists()).toBe(true))
    expect(wrapper.findAll('.strip__failures li')).toHaveLength(1)
    wrapper.unmount()
  })

  async function runStrip(wrapper: Awaited<ReturnType<typeof mountWith>>['wrapper']) {
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(wrapper.find('.ui-alert, .strip__result').exists()).toBe(true))
    await flushPromises()
  }

  it('announces no empty counts when the first page fails', async () => {
    const { wrapper } = await mountWith(capable, (_body, event) => {
      setResponseStatus(event, 503)
      return boundaryCast<MediaStripPage>({ error: 'storage unavailable', code: 'TRANSIENT' }, 'json')
    })
    await runStrip(wrapper)
    expect(wrapper.get('.ui-live-status').text()).toBe('')
    wrapper.unmount()
  })

  it('announces an open public copy and names the tab that repairs it, with a link', async () => {
    const { wrapper } = await mountWith(
      { ...capable, repairPublicMedia: { method: 'POST', path: '/admin/media/repair' } },
      () =>
        page({
          counts: { scanned: 1, changed: 1, unchanged: 0, failed: 0 },
          copyFailed: [{ id: 'a', message: 'copy', reason: 'copy-write' }],
        }),
    )
    await runStrip(wrapper)
    expect(wrapper.get('.ui-live-status').text()).toContain(en['media.strip.copyFailed_one'])
    expect(wrapper.get('.ui-alert--warning').text()).toContain(en['system.tabs.delivery'])
    expect(wrapper.get('.ui-alert--warning a').attributes('href')).toBe('/admin/system?tab=delivery')
    wrapper.unmount()
  })

  it('announces that a run was stopped', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { wrapper } = await mountWith(capable, async () => {
      await gate
      return page({ counts: { scanned: 1, changed: 1, unchanged: 0, failed: 0 }, next: 'p1' })
    })
    button(document.body, en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    button(dialog(), en['media.strip.run']).click()
    await vi.waitFor(() => expect(document.querySelector('[data-test="strip-stop"]')).not.toBeNull())
    button(dialog(), en['media.strip.stop']).click()
    release()
    await vi.waitFor(() => expect(wrapper.find('.strip__result').exists()).toBe(true))
    expect(wrapper.get('.ui-live-status').text()).toContain(en['media.strip.stopped'].replace('{pages}', '1'))
    wrapper.unmount()
  })
})
