import { mountSuspended } from '@nuxt/test-utils/runtime'
import { renderProblemsReason } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import EditorStatus from './EditorStatus.vue'
import type { EditedDelivery } from '../utils/kept-address'
import { failedBlockName, type FailedBlockName } from '../utils/render-failure'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const rights = vi.hoisted(() => ({ all: false, without: '' }))

vi.mock('#kestrel-admin/composables/useCapabilities', () => ({
  useCapabilities: () => ({
    has: () => rights.all,
    hasVerb: (_collection: string, verb: string) => rights.all && verb !== rights.without,
  }),
}))

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const CUSTOM: Workflow = { field: 'status', live: 'live', draft: 'entwurf' }

async function light(props: { workflow?: Workflow; status?: string; stateWord?: string; savedAt?: number | null }) {
  const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, ...props } })
  const result = {
    pill: wrapper.find('.editor-status-pill').exists() ? wrapper.find('.editor-status-pill').text() : null,
  }
  wrapper.unmount()
  return result
}

describe('EditorStatus with a custom workflow', () => {
  it('shows the published word in the pill for the workflow live value', async () => {
    expect((await light({ workflow: CUSTOM, status: 'live' })).pill).toBe(en['editorStatus.word.published'])
  })

  it('shows the draft word in the pill for the workflow draft value', async () => {
    expect((await light({ workflow: CUSTOM, status: 'entwurf' })).pill).toBe(en['editorStatus.word.draft'])
  })

  it('shows no pill for the conventional values a custom workflow does not use', async () => {
    expect((await light({ workflow: CUSTOM, status: 'published' })).pill).toBeNull()
    expect((await light({ workflow: CUSTOM, status: 'draft' })).pill).toBeNull()
  })

  it('shows the done word only for a workflow that declares one', async () => {
    expect((await light({ workflow: { ...CUSTOM, done: 'fertig' }, status: 'fertig' })).pill).toBe(
      en['editorStatus.word.finished'],
    )
    expect((await light({ workflow: CUSTOM, status: '' })).pill).toBeNull()
  })

  it('names a state that is neither draft, live nor done by the word it is given', async () => {
    expect((await light({ workflow: CUSTOM, status: 'pruefung', stateWord: 'In review' })).pill).toBe('In review')
    expect((await light({ workflow: CUSTOM, status: 'pruefung' })).pill).toBeNull()
  })

  it('keeps the draft, live and done words ahead of a given state word', async () => {
    expect((await light({ workflow: CUSTOM, status: 'live', stateWord: 'In review' })).pill).toBe(
      en['editorStatus.word.published'],
    )
    expect(
      (await light({ workflow: { ...CUSTOM, done: 'fertig' }, status: 'fertig', stateWord: 'In review' })).pill,
    ).toBe(en['editorStatus.word.finished'])
  })

  it('shows no pill at all without a workflow', async () => {
    expect((await light({ status: 'published' })).pill).toBeNull()
  })
})

async function details(wrapper: {
  get: (selector: string) => { trigger: (event: string) => Promise<void> }
}): Promise<string> {
  await wrapper.get('.editor-status').trigger('click')
  await vi.waitFor(() => expect(document.body.querySelector('.editor-status-detail__text')).not.toBeNull())
  return [...document.body.querySelectorAll('.editor-status-details')].map((node) => node.textContent ?? '').join(' ')
}

describe('EditorStatus save state', () => {
  it('shows one badge, green with a check for a published entry and grey for a draft', async () => {
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    for (const [status, variant] of [
      ['published', 'success'],
      ['draft', 'muted'],
    ]) {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, workflow, status } })
      expect(wrapper.findAll('.ui-badge')).toHaveLength(1)
      expect(wrapper.get('.ui-badge').attributes('data-variant')).toBe(variant)
      wrapper.unmount()
    }
  })

  it('says how long ago the record was stored in the details, not beside the button', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, savedAt: Date.now() - 2 * 60_000 - 5_000 },
      attachTo: document.body,
    })
    const when = en['editorStatus.word.savedAgo'].replace('{time}', '2 min. ago')
    expect(wrapper.text()).not.toContain(when)
    const button = wrapper.get('.editor-status')
    expect(button.attributes('aria-label')).toBe(en['editorStatus.details'])
    expect(button.get('svg').attributes('data-icon')).toBe('info')
    expect(await details(wrapper)).toContain(when)
    wrapper.unmount()
  })

  it('keeps the time of the details moving', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const delays = spyOnTimer('setInterval')
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, savedAt: Date.now() } })
    expect(delays()).toContain(30000)
    wrapper.unmount()
  })

  it.each([
    ['unsaved edits', { dirty: true }, 'unsaved', 'editorStatus.detail.unsaved'],
    ['a save running', { dirty: true, saving: true }, 'saving', 'editorStatus.detail.saving'],
    ['nothing to save', { dirty: false }, 'rest', 'editorStatus.detail.saved'],
  ] as const)('announces %s through its own live region', async (_case, props, state, key) => {
    const wrapper = await mountSuspended(EditorStatus, { props })
    expect(wrapper.get('.editor-status').attributes('data-state')).toBe(state)
    expect(wrapper.get('.editor-status').attributes('aria-busy')).toBe(state === 'saving' ? 'true' : undefined)
    expect(wrapper.get('.editor-status-sr').text()).toBe(en[key])
    wrapper.unmount()
  })

  it('has no way to details for a new entry', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, neverSaved: true, absent: 'new' } })
    expect(wrapper.find('.editor-status').exists()).toBe(false)
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.neverSaved'])
    wrapper.unmount()
  })

  it('does not say saved after a refused first save of a new entry', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, absent: 'new', neverSaved: true } })
    await wrapper.setProps({ saving: true })
    await wrapper.setProps({ saving: false })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.unsaved'])
    await wrapper.setProps({ dirty: false })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.neverSaved'])
    wrapper.unmount()
  })

  it('gives no time in the details for a record whose store time is unknown', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, savedAt: null },
      attachTo: document.body,
    })
    expect(await details(wrapper)).toContain(en['editorStatus.detail.saved'])
    expect(document.body.querySelector('.editor-status-detail__when')).toBeNull()
    wrapper.unmount()
  })

  it('names no older version once the entry is deleted', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, behind: true, absent: 'gone' } })
    expect(wrapper.find('.editor-status-behind').exists()).toBe(false)
  })

  it('names the older version in a warning badge, with unsaved edits beside it', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, behind: true } })
    const badge = wrapper.get('.editor-status-behind')
    expect(badge.text()).toBe(en['editorStatus.word.behind'])
    expect(badge.attributes('data-variant')).toBe('warning')
    wrapper.unmount()
    const still = await mountSuspended(EditorStatus, { props: { dirty: false, behind: true } })
    expect(still.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.behind'])
    expect(still.get('.editor-status').attributes('data-state')).toBe('behind')
    still.unmount()
  })
})

function entry(over: Partial<DeliveryEntry> = {}): DeliveryEntry {
  return {
    type: 'pages',
    docId: 'p1',
    locale: 'en',
    state: 'live',
    path: '/about',
    error: null,
    publishedAt: 1,
    stale: false,
    staleSince: null,
    staleFailed: false,
    staleError: null,
    dependencies: 12,
    withheld: null,
    ...over,
  }
}

type Mounted = Awaited<ReturnType<typeof mountSuspended<typeof EditorStatus>>>

async function opened(wrapper: Mounted): Promise<void> {
  await wrapper.get('.editor-status').trigger('click')
  await vi.waitFor(() => expect(document.body.querySelector('.editor-status-detail__text')).not.toBeNull())
}

async function read(wrapper: Mounted): Promise<string> {
  await opened(wrapper)
  return `${wrapper.get('.editor-status-live').text()} — ${document.body.querySelector('.editor-status-detail__text')?.textContent ?? ''}`
}

async function liveLamp(delivery: DeliveryEntry) {
  const wrapper = await mountSuspended(EditorStatus, {
    props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [delivery] },
    attachTo: document.body,
  })
  const node = wrapper.find('.editor-status-live')
  const result = { tone: node.attributes('data-tone'), word: node.text(), label: await read(wrapper) }
  wrapper.unmount()
  return result
}

describe('EditorStatus delivery line and dependent re-renders', () => {
  it('shows no delivery line for a collection with no delivery pipelines', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: false, locale: 'en', delivery: [entry()] },
    })
    expect(wrapper.find('.editor-status-live').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says the page waits for its re-render when content it shows changed', async () => {
    expect(await liveLamp(entry({ stale: true, staleSince: 2 }))).toEqual({
      tone: 'amber',
      word: en['editorStatus.word.waiting'],
      label: `${en['editorStatus.word.waiting']} — ${en['editorStatus.delivery.stale']}`,
    })
  })

  it.each([
    ['the delivery the save owes', { deliveryWait: 'pending' as const }],
    ['its re-render', { delivery: [entry({ stale: true, staleSince: 2 })] }],
  ])('marks a page waiting for %s the same with and without its word', async (_case, waiting) => {
    const marks: string[] = []
    for (const hideLiveWord of [false, true]) {
      const wrapper = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, locale: 'en', hideLiveWord, ...waiting },
      })
      const badge = wrapper.get('.editor-status-live')
      marks.push(
        badge.find('svg[data-icon]').exists() ? (badge.get('svg[data-icon]').attributes('data-icon') ?? '') : 'dot',
      )
      wrapper.unmount()
    }
    expect(marks[0]).toBe(marks[1])
  })

  it('says the re-render failed without quoting the stored error', async () => {
    expect(await liveLamp(entry({ staleFailed: true, staleError: 'render timed out' }))).toEqual({
      tone: 'red',
      word: en['editorStatus.word.staleFailed'],
      label: `${en['editorStatus.word.staleFailed']} — ${en['editorStatus.delivery.staleFailed']}`,
    })
  })

  it('still offers the live page while it waits for its re-render', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        publicUrl: 'https://example.test/about',
        delivery: [entry({ stale: true })],
      },
    })
    expect(wrapper.find('a.editor-status-open').attributes('href')).toBe('https://example.test/about')
    wrapper.unmount()
  })

  it.each([
    ['of a first render', entry({ state: 'error', error: 'x', stale: true, staleError: 'x' })],
    ['of a re-render', entry({ stale: true, staleError: 'x' })],
  ])('says a failed render %s with retries due failed and is tried again', async (_name, delivered) => {
    const lamp = await liveLamp(delivered)
    expect(lamp.tone).toBe('red')
    expect(lamp.word).toBe(en['editorStatus.word.error'])
    expect(lamp.label).toContain(en['editorStatus.delivery.retrying'])
  })

  it('promises no other attempt for a text over a limit, which only a change of the text repairs', async () => {
    const error = '/about: Block "prose" (position 1, id b1) has a text at "/body" that is not read: markup-too-deep'
    const { word, label } = await liveLamp(entry({ state: 'error', error, stale: true }))

    expect(word).toBe(en['editorStatus.word.error'])
    expect(label).toContain(en['editorStatus.live.error'])
    expect(label).not.toContain(en['editorStatus.delivery.retrying'])
  })

  it('says the same while the editor follows that render', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        deliveryWait: 'retrying',
        delivery: [entry({ state: 'error', error: 'x', stale: true, staleError: 'x' })],
      },
    })
    expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('red')
    expect(wrapper.get('.editor-status-live').text()).toContain(en['editorStatus.word.error'])
    wrapper.unmount()
  })

  it('keeps a draft a draft even when it was marked', async () => {
    expect((await liveLamp(entry({ state: 'draft', path: null, stale: true }))).word).toBe(
      en['editorStatus.word.notLive'],
    )
  })

  it('keeps the lamp to the word and the headline for a publish refused for blocks the page left out', async () => {
    const reason =
      'renderer/nuxt: /about rendered without 2 part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them'
    expect(await liveLamp(entry({ state: 'error', error: reason }))).toEqual({
      tone: 'red',
      word: en['editorStatus.word.error'],
      label: `${en['editorStatus.word.error']} — ${en['editorStatus.live.error']}`,
    })
  })

  it('words a failed render of a page whose address a redirect rule covers as a warning in words', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        redirected: '/about',
        delivery: [entry({ state: 'error', error: 'anything the renderer said' })],
      },
    })
    expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('amber')
    expect(wrapper.text()).toContain(en['editorStatus.word.redirected'])
    expect(wrapper.text()).not.toContain(en['editorStatus.word.error'])
    wrapper.unmount()
  })

  it.each([
    ['live', entry()],
    ['stale', entry({ stale: true })],
    ['failed', entry({ state: 'error', error: 'x' })],
    ['stale and failed', entry({ stale: true, staleFailed: true })],
  ])(
    'says redirected in warning tone when a rule covers the delivered address of a %s entry',
    async (_name, delivered) => {
      const wrapper = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, locale: 'en', redirected: '/about', delivery: [delivered] },
      })
      expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('amber')
      expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.redirected'])
      wrapper.unmount()
    },
  )

  it.each([
    [
      'its file stayed',
      { reason: 'redirected', target: '/team', filesKept: true } as const,
      'editorStatus.word.redirected',
      'editorStatus.live.redirectedKept',
    ],
    [
      'its file was removed',
      { reason: 'redirected', target: '/team', filesKept: false } as const,
      'editorStatus.word.redirected',
      'editorStatus.live.redirectedRemoved',
    ],
    [
      'the address is gone',
      { reason: 'gone', filesKept: false } as const,
      'editorStatus.word.gone',
      'editorStatus.live.gone',
    ],
  ] as const)(
    'words a withheld page in warning tone, not as live or failed, when %s',
    async (_name, withheld, word, detail) => {
      const delivered = entry({ state: 'withheld', withheld })
      const wrapper = await mountSuspended(EditorStatus, {
        props: {
          dirty: false,
          deliveryEnabled: true,
          locale: 'en',
          publicUrl: 'https://example.test/about',
          redirected: null,
          delivery: [delivered],
        },
        attachTo: document.body,
      })
      const lamp = wrapper.get('.editor-status-live')
      expect(lamp.attributes('data-tone')).toBe('amber')
      expect(lamp.text()).toBe(en[word])
      expect(await read(wrapper)).toBe(
        `${en[word]} — ${en[detail].replace('{path}', '/about').replace('{target}', '/team')}`,
      )
      expect(wrapper.find('a.editor-status-open').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it.each([
    [
      'redirected',
      { reason: 'redirected', target: '/team', filesKept: true } as const,
      'editorStatus.delivery.redirectedWaiting',
    ],
    ['gone', { reason: 'gone', filesKept: false } as const, 'editorStatus.delivery.goneWaiting'],
  ] as const)('says a re-render is waiting for a marked %s page', async (_name, withheld, detail) => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        delivery: [entry({ state: 'withheld', withheld, stale: true })],
      },
      attachTo: document.body,
    })
    const lamp = wrapper.get('.editor-status-live')
    expect(lamp.attributes('data-tone')).toBe('amber')
    expect(lamp.text()).toBe(en['editorStatus.word.waiting'])
    expect(await read(wrapper)).toBe(`${en['editorStatus.word.waiting']} — ${en[detail]}`)
    wrapper.unmount()
  })

  it('keeps saying redirected, and that the last attempt failed, for a withheld page whose re-render failed', async () => {
    const withheld = { reason: 'redirected', target: '/team', filesKept: true } as const
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        delivery: [entry({ state: 'withheld', withheld, stale: true, staleFailed: true, staleError: 'x' })],
      },
      attachTo: document.body,
    })
    const lamp = wrapper.get('.editor-status-live')
    expect(lamp.attributes('data-tone')).toBe('amber')
    expect(lamp.text()).toBe(en['editorStatus.word.redirected'])
    expect(await read(wrapper)).toContain(en['editorStatus.delivery.staleFailed'])
    wrapper.unmount()
  })

  it('names the redirected address in the detail, which need not be the delivered one', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        redirected: '/new-address',
        delivery: [entry({ state: 'error', path: '/old-address', error: 'x' })],
      },
      attachTo: document.body,
    })
    expect(await read(wrapper)).toBe(
      `${en['editorStatus.word.redirected']} — A redirect rule redirects this address. Changes to this page do not appear at /new-address.`,
    )
    wrapper.unmount()
  })

  it('keeps a draft not live although a rule covers its former address', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        redirected: '/about',
        delivery: [entry({ state: 'draft' })],
      },
    })
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.notLive'])
    wrapper.unmount()
  })

  it('keeps the error for a failed render when no rule covers the address', async () => {
    expect(
      (await liveLamp(entry({ state: 'error', error: 'renderer/nuxt: /about responded 301, redirecting to /new' })))
        .word,
    ).toBe(en['editorStatus.word.error'])
  })

  it('keeps the plain error detail for any other publish failure', async () => {
    expect((await liveLamp(entry({ state: 'error', error: 'renderer/nuxt: /about responded 404' }))).label).toBe(
      `${en['editorStatus.word.error']} — ${en['editorStatus.live.error']}`,
    )
  })

  it('offers the page while a failed publish leaves the previous version online, and not before a first publish', async () => {
    const props = { dirty: false, deliveryEnabled: true, locale: 'en', publicUrl: 'https://example.test/about' }
    const kept = await mountSuspended(EditorStatus, {
      props: { ...props, delivery: [entry({ state: 'error', error: 'x' })] },
    })
    expect(kept.find('a.editor-status-open').exists()).toBe(true)
    kept.unmount()
    const none = await mountSuspended(EditorStatus, {
      props: { ...props, delivery: [entry({ state: 'error', error: 'x', path: null, publishedAt: null })] },
    })
    expect(none.find('a.editor-status-open').exists()).toBe(false)
    none.unmount()
  })

  it('stays live without a mark', async () => {
    expect((await liveLamp(entry())).word).toBe(en['editorStatus.word.live'])
  })

  it('reads a page without an entry by its stored status, and shows no lamp while the status could not be loaded', async () => {
    const props = { dirty: false, deliveryEnabled: true, locale: 'en', workflow: CUSTOM }
    const lamp = async (extra: { status: string; delivery: DeliveryEntry[] | null }) => {
      const wrapper = await mountSuspended(EditorStatus, { props: { ...props, ...extra }, attachTo: document.body })
      const node = wrapper.find('.editor-status-live')
      const seen = node.exists() ? { tone: node.attributes('data-tone'), label: await read(wrapper) } : null
      wrapper.unmount()
      return seen
    }
    expect(await lamp({ status: 'live', delivery: [] })).toEqual({
      tone: 'neutral',
      label: `${en['editorStatus.word.waiting']} — ${en['editorStatus.delivery.firstPending']}`,
    })
    expect(await lamp({ status: 'entwurf', delivery: [] })).toBeNull()
    expect(await lamp({ status: 'live', delivery: null })).toBeNull()
  })
})

describe('EditorStatus beside the badge', () => {
  const workflow = { field: 'status', live: 'published', draft: 'draft' }

  it.each([
    [
      'a published page that is live',
      'published',
      entry(),
      null,
      en['editorStatus.live.livePath'].replace('{path}', '/about'),
    ],
    [
      'a draft that is not live',
      'draft',
      entry({ state: 'draft', path: null, publishedAt: null }),
      null,
      en['editorStatus.detail.draft'],
    ],
    [
      'a published page that is not live',
      'published',
      entry({ state: 'draft', path: null }),
      'editorStatus.word.notLive',
      en['editorStatus.detail.published'],
    ],
    ['a draft that is still online', 'draft', entry(), 'editorStatus.word.live', en['editorStatus.detail.draft']],
  ] as const)('says only what the badge does not of %s', async (_case, status, delivered, word, detail) => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: true, locale: 'en', workflow, status, delivery: [delivered] },
      attachTo: document.body,
    })
    const lamp = wrapper.find('.editor-status-live')
    expect(lamp.exists() ? lamp.text() : null).toBe(word === null ? null : en[word])
    expect(await details(wrapper)).toContain(detail)
    wrapper.unmount()
  })
})

describe('EditorStatus while the queue still owes the delivery', () => {
  it('shows the amber waiting lamp instead of Live, whatever the old entry says', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: true, deliveryWait: 'pending', locale: 'en', delivery: [entry()] },
      attachTo: document.body,
    })
    const node = wrapper.find('.editor-status-live')
    expect(node.attributes('data-tone')).toBe('amber')
    expect(node.text()).toBe(en['editorStatus.word.waiting'])
    expect(await read(wrapper)).toContain(en['editorStatus.delivery.pending'])
    wrapper.unmount()
  })

  it('shows the waiting lamp for a page with no entry yet, and Live again once it is no longer pending', async () => {
    const first = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: true, deliveryWait: 'pending', locale: 'en', delivery: [] },
    })
    expect(first.find('.editor-status-live').attributes('data-tone')).toBe('amber')
    first.unmount()
    expect(await liveLamp(entry())).toMatchObject({ tone: 'green', word: en['editorStatus.word.live'] })
  })

  it('keeps the waiting lamp, with the longer-than-expected detail, once the delivery is overdue', async () => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: true, deliveryWait: 'overdue', locale: 'en', delivery: [entry()] },
      attachTo: document.body,
    })
    const node = wrapper.find('.editor-status-live')
    expect(node.attributes('data-tone')).toBe('amber')
    expect(node.text()).toBe(en['editorStatus.word.waiting'])
    expect(await read(wrapper)).toContain(en['editorStatus.delivery.overdueAdmin'])
    wrapper.unmount()
  })

  describe('the popover of a refused publish or a failed re-render', () => {
    const HERO_THREW =
      '/about: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message'

    async function shownPopover(
      delivery: DeliveryEntry,
      extra: { blockName?: FailedBlockName; collection?: string; recordId?: string } = {},
    ) {
      const wrapper = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [delivery], ...extra },
        attachTo: document.body,
      })
      await opened(wrapper)
      return wrapper
    }

    async function popoverOf(
      delivery: DeliveryEntry,
    ): Promise<{ text: string; copyLabel: string | null; idText: string | null }> {
      const wrapper = await shownPopover(delivery)
      const text = [...document.body.querySelectorAll('.editor-status-detail')]
        .map((node) => node.textContent ?? '')
        .join(' ')
      const copyLabel =
        document.body.querySelector('.editor-status-detail__id button')?.getAttribute('aria-label') ?? null
      const idText = document.body.querySelector('.editor-status-detail__id code')?.textContent ?? null
      wrapper.unmount()
      return { text, copyLabel, idText }
    }

    it.each([
      [
        'the wording of today',
        'renderer/nuxt: /about rendered without 2 part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them',
      ],
      [
        'the wording older stored errors carry',
        'renderer/nuxt: /about rendered without 2 block(s) that threw or have no component in app/blocks/; the server log names them',
      ],
    ])('counts the left-out parts of a reason that names none, in %s', async (_name, error) => {
      const { text } = await popoverOf(entry({ state: 'error', error }))
      expect(text).toContain(en['editorStatus.failure.parts'].replace('{count}', '2'))
      expect(text).toContain(en['editorStatus.live.keepsPrevious'])
      expect(text).not.toContain('renderer/nuxt')
      expect(text).not.toContain('app/blocks')
    })

    it('says a page refused on its first publish is not online', async () => {
      const { text } = await popoverOf(entry({ state: 'error', error: HERO_THREW, path: null, publishedAt: null }))
      expect(text).toContain(en['editorStatus.live.notOnline'])
    })

    it.each([
      ['a refused publish', { state: 'error' as const, error: HERO_THREW }],
      [
        'a render that is tried again',
        { state: 'error' as const, error: HERO_THREW, stale: true, staleError: HERO_THREW },
      ],
      ['a re-render that is not tried again', { stale: true, staleFailed: true, staleError: HERO_THREW }],
      [
        'a re-render of a redirected address',
        {
          state: 'withheld' as const,
          withheld: { reason: 'redirected' as const, target: '/team', filesKept: true },
          stale: true,
          staleFailed: true,
          staleError: HERO_THREW,
        },
      ],
    ])('names the failed block after %s, without the stored message', async (_name, failed) => {
      const { text } = await popoverOf(entry(failed))
      expect(text).toContain('“Hero”')
      expect(text).toContain(en['editorStatus.failure.block'])
      expect(text).toContain(
        `${en['fix.label']}: ${en['editorStatus.failure.fixBlock'].replace('{step}', en['editorStatus.failure.step.save'])}`,
      )
      expect(text).toContain(en['editorStatus.failure.adminOne'])
      expect(text).not.toContain('TypeError')
    })

    it('keeps what visitors see apart from the fix', async () => {
      const wrapper = await shownPopover(entry({ state: 'error', error: 'renderer/nuxt: /about responded 404' }))
      const fix = document.body.querySelector('.fix-line')?.textContent ?? ''
      expect(fix).toBe(`${en['fix.label']}: ${en['editorStatus.delivery.askAdmin']}`)
      expect(document.body.querySelector('.editor-status-detail')?.textContent).toContain(
        en['editorStatus.live.keepsPrevious'],
      )
      expect(fix).not.toContain(en['editorStatus.live.keepsPrevious'])
      wrapper.unmount()
    })

    it('offers to render again once the attempts are used up, to a person who may', async () => {
      const failed = entry({ stale: true, staleFailed: true, staleError: HERO_THREW })
      const labels = () => [...document.body.querySelectorAll('button')].map((node) => node.textContent?.trim())
      const record = { collection: 'pages', recordId: 'p1' }
      const without = await shownPopover(failed, record)
      expect(labels()).not.toContain(en['editorStatus.rerender'])
      without.unmount()
      rights.all = true
      onTestFinished(() => {
        rights.all = false
      })
      const wrapper = await shownPopover(failed, record)
      expect(labels()).toContain(en['editorStatus.rerender'])
      wrapper.unmount()
    })

    it.each(['publishStatus', 'rerender'])(
      'does not offer it without the right to %s, since the outcome would stay unknown or the render refused',
      async (verb) => {
        Object.assign(rights, { all: true, without: verb })
        onTestFinished(() => {
          Object.assign(rights, { all: false, without: '' })
        })
        const wrapper = await shownPopover(entry({ stale: true, staleFailed: true, staleError: HERO_THREW }), {
          collection: 'pages',
          recordId: 'p1',
        })
        expect([...document.body.querySelectorAll('button')].map((node) => node.textContent?.trim())).not.toContain(
          en['editorStatus.rerender'],
        )
        wrapper.unmount()
      },
    )

    it('moves the focus to the status once the button to render again leaves', async () => {
      rights.all = true
      onTestFinished(() => {
        rights.all = false
      })
      const wrapper = await shownPopover(entry({ stale: true, staleFailed: true, staleError: HERO_THREW }), {
        collection: 'pages',
        recordId: 'p1',
      })
      const button = [...document.body.querySelectorAll('button')].find(
        (node) => node.textContent?.trim() === en['editorStatus.rerender'],
      )
      button?.focus()
      expect(document.activeElement).toBe(button)
      await wrapper.setProps({ delivery: [entry()] })
      await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.editor-status').element))
      expect(document.body.querySelector('.editor-status-detail__text')).not.toBeNull()
      wrapper.unmount()
    })

    it.each([
      ['an unknown block type', '/about: Block "hero" (position 1, id b1) has no component in app/blocks/'],
      ['the layout', '/about: Page layout failed to render: TypeError; the server log has the message'],
    ])('does not offer to render again for %s, which a new attempt cannot repair', async (_name, staleError) => {
      rights.all = true
      onTestFinished(() => {
        rights.all = false
      })
      const wrapper = await shownPopover(entry({ stale: true, staleFailed: true, staleError }), {
        collection: 'pages',
        recordId: 'p1',
      })
      expect(document.body.querySelector('.editor-status-detail button')).toBeNull()
      expect(document.body.querySelector('.fix-line')).not.toBeNull()
      wrapper.unmount()
    })

    it('keeps the number of further failures outside the list that scrolls', async () => {
      const lines = Array.from(
        { length: 10 },
        (_, index) => `Block "hero" (position ${index + 1}, id b${index}) failed to render: TypeError`,
      )
      const wrapper = await shownPopover(
        entry({ state: 'error', error: `/about: ${lines.join('\n')}\n15 more; the server log has the message` }),
      )
      const more = document.body.querySelector('.render-failure__more')
      expect(more?.textContent).toBe(en['editorStatus.failure.more'].replace('{count}', '15'))
      expect(more?.closest('.render-failure__list')).toBeNull()
      expect(document.body.querySelectorAll('.render-failure__list > li')).toHaveLength(10)
      expect(document.body.querySelectorAll('.render-failure .fix-line')).toHaveLength(1)
      wrapper.unmount()
    })

    it('leads to a failed block the form holds: closes, then asks for it', async () => {
      const blockName = failedBlockName(catalogTranslate('en'), 'en', [{ id: 'b1', type: 'hero', props: {} }], {})
      const wrapper = await shownPopover(entry({ state: 'error', error: HERO_THREW }), { blockName })
      const row = document.body.querySelector<HTMLButtonElement>('.render-failure__jump')
      expect(row?.textContent?.trim()).toBe('“Hero” (position 1)')
      row?.click()
      await vi.waitFor(() => expect(wrapper.emitted('showBlock')).toEqual([['b1']]))
      expect(document.body.querySelector('.render-failure')).toBeNull()
      wrapper.unmount()
    })

    it('leads to a field of the page left out of the render like to a block', async () => {
      const error = renderProblemsReason('/about', [
        { kind: 'text', type: '', field: '/intro', code: 'markup-too-deep' },
      ])
      const wrapper = await shownPopover(entry({ state: 'error', error }))
      document.body.querySelector<HTMLButtonElement>('.render-failure__jump')?.click()
      await vi.waitFor(() => expect(wrapper.emitted('showPlace')).toEqual([['/intro']]))
      expect(wrapper.emitted('showBlock')).toBeUndefined()
      wrapper.unmount()
    })

    it('shows no English reason for any other failure, and the id it names under the support reference label with a copy action', async () => {
      const { text, copyLabel, idText } = await popoverOf(
        entry({ state: 'error', error: 'renderer/nuxt: /about responded 502 (66d8c99e-3469-43c5-a883-c9749681133c)' }),
      )
      expect(text).toContain(en['editorStatus.live.error'])
      expect(text).toContain(en['editorStatus.live.referenceLabel'])
      expect(idText).toBe('66d8c99e-3469-43c5-a883-c9749681133c')
      expect(copyLabel).toBe(en['editorStatus.live.referenceCopy'])
      expect(text).not.toContain('responded 502')
    })

    it('shows the run id a failed re-render names as the support reference, and not its error text', async () => {
      const { text, idText } = await popoverOf(
        entry({ staleFailed: true, staleError: 'renderer/nuxt: render timed out (run 3f9a2c7b1e04)' }),
      )
      expect(text).toContain(en['editorStatus.delivery.staleFailed'])
      expect(idText).toBe('3f9a2c7b1e04')
      expect(text).not.toContain('render timed out')
    })

    it('shows no reference line for a failure without an id', async () => {
      const { text, idText } = await popoverOf(entry({ state: 'error', error: 'renderer/nuxt: /about responded 404' }))
      expect(text).toContain(en['editorStatus.live.error'])
      expect(text).not.toContain(en['editorStatus.live.referenceLabel'])
      expect(idText).toBeNull()
      expect(text).not.toContain('responded 404')
    })

    it('copies the reference to the clipboard from the copy action', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      onTestFinished(() => {
        Reflect.deleteProperty(navigator, 'clipboard')
      })
      const wrapper = await mountSuspended(EditorStatus, {
        props: {
          dirty: false,
          deliveryEnabled: true,
          locale: 'en',
          delivery: [entry({ state: 'error', error: 'failed (3f9a2c7b1e04)' })],
        },
        attachTo: document.body,
      })
      await wrapper.find('.editor-status').trigger('click')
      await vi.waitFor(() => expect(document.body.querySelector('.editor-status-detail__id button')).not.toBeNull())
      document.body.querySelector<HTMLButtonElement>('.editor-status-detail__id button')?.click()
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('3f9a2c7b1e04'))
      wrapper.unmount()
    })
  })

  describe('the waiting entry', () => {
    it('asks for attention with a warning icon once the delivery is overdue, and keeps the dot while it is merely pending', async () => {
      const overdue = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, deliveryWait: 'overdue', locale: 'en', delivery: [entry()] },
      })
      expect(overdue.get('.editor-status-live svg').attributes('data-icon')).toBe('triangle-alert')
      overdue.unmount()
      const pending = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, deliveryWait: 'pending', locale: 'en', delivery: [entry()] },
      })
      expect(pending.find('.editor-status-live svg').exists()).toBe(false)
      expect(pending.find('.editor-status-live .ui-status-dot').exists()).toBe(true)
      pending.unmount()
    })
  })

  describe('the status entries', () => {
    it('are a badge with the word and one button for the details, which opens nothing by itself', async () => {
      const wrapper = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [entry({ state: 'error', error: 'x' })] },
        attachTo: document.body,
      })
      const live = wrapper.get('.editor-status-live')
      expect(live.classes()).toContain('ui-badge')
      expect(live.attributes('data-variant')).toBe('danger')
      expect(live.find('button').exists()).toBe(false)
      const info = wrapper.get('.editor-status')
      expect(info.element.tagName).toBe('BUTTON')
      expect(info.attributes('aria-label')).toBe(en['editorStatus.details'])
      expect(info.get('svg').attributes('data-icon')).toBe('info')
      expect(info.attributes('aria-expanded')).toBe('false')
      expect(document.body.querySelector('.editor-status-detail')).toBeNull()
      wrapper.unmount()
    })

    it('stand in one order: the state, its details, the page, the delivery, the change that is not live, the older version', async () => {
      const wrapper = await mountSuspended(EditorStatus, {
        props: {
          dirty: false,
          behind: true,
          copy: true,
          workflow: { field: 'status', live: 'published', draft: 'draft' },
          status: 'published',
          deliveryEnabled: true,
          locale: 'en',
          publicUrl: 'https://example.test/about',
          delivery: [entry({ stale: true, staleFailed: true })],
        },
      })
      const found = wrapper
        .findAll(
          '.editor-status-pill, button.editor-status, a.editor-status-open, .editor-status-copy, .editor-status-live, .editor-status-behind',
        )
        .map((node) => node.classes().find((name) => name.startsWith('editor-status')))
      expect(found).toEqual([
        'editor-status-pill',
        'editor-status',
        'editor-status-open',
        'editor-status-live',
        'editor-status-copy',
        'editor-status-behind',
      ])
      expect(wrapper.get('a.editor-status-open').element.parentElement).toBe(
        wrapper.get('button.editor-status').element.parentElement,
      )
      expect(wrapper.get('.editor-status-pill').element.parentElement).toBe(
        wrapper.get('button.editor-status').element.parentElement,
      )
      wrapper.unmount()
    })
  })
})

describe('EditorStatus with a working copy', () => {
  const live: Workflow = { field: 'status', live: 'published', draft: 'draft' }

  async function shown(props: {
    dirty?: boolean
    copy?: boolean
    copySlot?: boolean
    copyInfo?: string
    briefWithCopy?: boolean
  }) {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, workflow: live, status: 'published', ...props },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  it.each([
    ['before the save', true],
    ['after it', false],
  ])('says that the changes are not live in one amber badge %s', async (_when, dirty) => {
    const wrapper = await shown({ copy: true, dirty })
    const badge = wrapper.get('.editor-status-copy__badge')
    expect(badge.attributes('data-variant')).toBe('warning')
    expect(badge.text()).toBe(en['workingCopy.word.saved'])
    expect(wrapper.get('.editor-status-copy').attributes('aria-hidden')).toBeUndefined()
  })

  it('keeps the room of the word, out of the accessibility tree, until there is something to say', async () => {
    const wrapper = await shown({ copySlot: true })
    const slot = wrapper.get('.editor-status-copy')
    expect(slot.attributes('aria-hidden')).toBe('true')
    expect(slot.attributes('inert')).toBeDefined()
    expect(slot.text()).toBe(en['workingCopy.word.saved'])
  })

  it('shortens the state to its mark where it shares the line with the badge, and keeps the word for assistive technology', async () => {
    const wrapper = await shown({ briefWithCopy: true })
    expect(wrapper.get('.editor-status-pill').classes()).not.toContain('ui-badge--wordless')
    await wrapper.setProps({ copy: true })
    expect(wrapper.get('.editor-status-pill').classes()).toContain('ui-badge--wordless')
    expect(wrapper.get('.editor-status-pill').text()).toBe(en['editorStatus.word.published'])
    await wrapper.setProps({ briefWithCopy: false })
    expect(wrapper.get('.editor-status-pill').classes()).not.toContain('ui-badge--wordless')
  })

  it('shows no room for an entry whose saves do not go into a working copy', async () => {
    expect((await shown({})).find('.editor-status-copy').exists()).toBe(false)
  })

  it('announces the save into the copy', async () => {
    const wrapper = await shown({ copy: true, dirty: true })
    await wrapper.setProps({ saving: true })
    await wrapper.setProps({ saving: false, dirty: false })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['workingCopy.detail.saved'])
  })

  it('says once in the details that the website still shows the published version', async () => {
    const wrapper = await shown({ copy: true, copyInfo: en['workingCopy.info.copy'] })
    const text = await details(wrapper)
    expect(text).toContain(en['workingCopy.detail.saved'])
    expect(text).not.toContain(en['workingCopy.info.copy'])
  })

  it('still explains in the details what an unsaved change does', async () => {
    const wrapper = await shown({ copy: true, dirty: true, copyInfo: en['workingCopy.info.copy'] })
    expect(await details(wrapper)).toContain(en['workingCopy.info.copy'])
  })
})

describe('EditorStatus without the delivery word', () => {
  const states: { delivery: DeliveryEntry[]; word: 'editorStatus.word.notLive' | 'editorStatus.word.error' }[] = [
    { delivery: [], word: 'editorStatus.word.notLive' },
    { delivery: [entry({ state: 'error', error: 'x' })], word: 'editorStatus.word.error' },
  ]

  it('marks each state by a shape of its own and not by the colour of a dot', async () => {
    const icons: string[] = []
    for (const state of states) {
      const wrapper = await mountSuspended(EditorStatus, {
        props: { dirty: false, deliveryEnabled: true, delivery: state.delivery, locale: 'en', hideLiveWord: true },
      })
      const mark = wrapper.get('.editor-status-live')
      expect(mark.find('.ui-status-dot').exists()).toBe(false)
      expect(mark.text()).toBe(en[state.word])
      expect(mark.classes()).toContain('ui-badge--wordless')
      icons.push(mark.get('svg').html())
      wrapper.unmount()
    }
    expect(new Set(icons).size).toBe(states.length)
  })
})

describe('EditorStatus after a save whose page did not get online', () => {
  const workflow = { field: 'status', live: 'published', draft: 'draft' }
  const said = async (delivery: DeliveryEntry, status = 'published') => {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: true, locale: 'en', workflow, status, savedAt: 10, delivery: [delivery] },
    })
    const result = wrapper.get('.editor-status-sr').text()
    wrapper.unmount()
    return result
  }

  it.each([
    ['is refused', entry({ state: 'error', error: 'x', path: null, publishedAt: null }), 'published'],
    ['is tried again', entry({ state: 'error', error: 'x', stale: true, staleError: 'x' }), 'published'],
    ['is given up', entry({ stale: true, staleFailed: true, staleError: 'x' }), 'published'],
    ['cannot be taken offline', entry({ stale: true, staleSince: 11, staleError: 'x' }), 'draft'],
  ])('says only that it is saved while the page %s', async (_case, delivery, status) => {
    expect(await said(delivery, status)).toBe(en['editorStatus.detail.savedOnly'])
  })

  it('says published once the page is delivered', async () => {
    expect(await said(entry())).toBe(en['editorStatus.detail.published'])
  })
})

describe('EditorStatus after a render or withdrawal that failed', () => {
  async function open(delivery: DeliveryEntry, over: Record<string, unknown> = {}) {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [delivery], ...over },
      attachTo: document.body,
    })
    const tone = wrapper.get('.editor-status-live').attributes('data-tone')
    const label = await read(wrapper)
    const text = document.body.querySelector('.editor-status-detail')?.textContent ?? ''
    wrapper.unmount()
    return { label, tone, text }
  }

  it.each([
    [
      'a re-render that gave up',
      entry({ stale: true, staleFailed: true, staleError: 'x' }),
      'editorStatus.live.keepsPrevious',
    ],
    [
      'a first render that failed',
      entry({ state: 'error', error: 'x', path: null, publishedAt: null }),
      'editorStatus.live.notOnline',
    ],
    [
      'a render that is tried again',
      entry({ state: 'error', error: 'x', stale: true, staleError: 'x' }),
      'editorStatus.live.keepsPrevious',
    ],
  ] as const)('says what visitors see after %s', async (_case, delivered, key) => {
    expect((await open(delivered)).text).toContain(en[key])
  })

  it('says the failure, its cause, the previous version and the fix in this order', async () => {
    const moved: EditedDelivery = {
      ...entry({ state: 'error', error: 'x', reason: 'storage-name-too-long', failedPath: '/new' }),
      path: '/old',
      keepsPrevious: true,
    }
    const { text } = await open(moved)

    const places = [
      en['editorStatus.live.error'],
      'is longer than the storage allows',
      en['editorStatus.live.keepsPreviousAt'].replace('{path}', '/old'),
      `${en['fix.label']}:`,
    ].map((part) => text.indexOf(part))
    expect(places).not.toContain(-1)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
  })

  it.each([
    ['links the page at the address static delivery keeps it at', { keepsPrevious: true as const }, 'success', 1],
    ['treats a page as offline while its previous address may show something else', {}, 'muted', 0],
  ])('%s', async (_case, over, variant, links) => {
    const moved: EditedDelivery = {
      ...entry({ state: 'error', error: 'x', failedPath: '/new' }),
      path: '/old',
      ...over,
    }
    const wrapper = await mountSuspended(EditorStatus, {
      props: {
        dirty: false,
        deliveryEnabled: true,
        locale: 'en',
        delivery: [moved],
        publicUrl: 'https://example.com/old',
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        status: 'published',
      },
    })

    expect(wrapper.get('.editor-status-pill').attributes('data-variant')).toBe(variant)
    expect(wrapper.findAll('.editor-status-open')).toHaveLength(links)
    wrapper.unmount()
  })

  it.each([
    ['gave up', entry({ stale: true, staleFailed: true })],
    ['failed', entry({ state: 'error', error: 'x' })],
  ])('keeps the next step in the open status after a render %s', async (_case, delivered) => {
    expect((await open(delivered)).text).toContain(`${en['fix.label']}: ${en['editorStatus.delivery.askAdmin']}`)
  })

  const workflow = { field: 'status', live: 'published', draft: 'draft' }

  it.each([
    ['is tried again', entry({ stale: true, staleError: 'x' }), 'editorStatus.delivery.withdrawRetrying'],
    [
      'gave up',
      entry({ state: 'error', error: 'x', stale: true, staleFailed: true, staleError: 'x' }),
      'editorStatus.delivery.withdrawFailed',
    ],
  ] as const)(
    'says a withdrawn page is still online when withdrawing it failed and %s',
    async (_case, delivered, key) => {
      const lamp = await open({ ...delivered, staleSince: 11 }, { workflow, status: 'draft', savedAt: 10 })
      expect(lamp.tone).toBe('red')
      expect(lamp.label).toContain(en[key])
      expect(lamp.text).not.toContain(en['editorStatus.live.keepsPrevious'])
    },
  )

  it('says overdue without naming a tab the person cannot open', async () => {
    expect((await open(entry(), { deliveryWait: 'overdue' })).label).toContain(en['editorStatus.delivery.overdueAdmin'])
  })

  it('does not blame a withdrawal for a failure marked before the page was saved', async () => {
    const lamp = await open(entry({ stale: true, staleSince: 9, staleError: 'x' }), {
      workflow,
      status: 'draft',
      savedAt: 10,
    })
    expect(lamp.label).not.toContain(en['editorStatus.delivery.withdrawRetrying'])
  })

  it('names the events tab in the overdue text to someone who may open it', async () => {
    rights.all = true
    onTestFinished(() => {
      rights.all = false
    })
    expect((await open(entry(), { deliveryWait: 'overdue' })).label).toContain(
      en['editorStatus.delivery.overdue'].replace('{tab}', en['system.tabs.events']),
    )
  })
})

describe('EditorStatus of a form that is not stored', () => {
  it.each([
    ['was never stored', 'new', 'editorStatus.detail.neverSaved'],
    ['was deleted elsewhere', 'gone', 'editorStatus.detail.gone'],
  ] as const)(
    'never says that all is saved for an entry that %s, also after a failed save',
    async (_case, absent, key) => {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, absent } })
      await wrapper.setProps({ saving: true })
      await wrapper.setProps({ saving: false })
      expect(wrapper.get('.editor-status-sr').text()).toBe((en as Record<string, string>)[key])
      wrapper.unmount()
    },
  )
})

describe('EditorStatus for an address the storage cannot hold', () => {
  const delivery = [
    boundaryCast<DeliveryEntry>(
      {
        type: 'pages',
        docId: 'p',
        locale: 'de',
        state: 'error',
        path: null,
        failedPath: '/sehr-lang',
        error: 'x',
        reason: 'storage-name-too-long',
        publishedAt: null,
        stale: true,
        staleFailed: true,
        staleError: null,
        staleReason: null,
      },
      'json',
    ),
  ]
  const button = () =>
    [...document.body.querySelectorAll<HTMLButtonElement>('.editor-status-details button')].find((node) =>
      node.textContent?.includes(en['editorStatus.failure.toAddress']),
    )

  async function opened(addressField?: string) {
    const wrapper = await mountSuspended(EditorStatus, {
      attachTo: document.body,
      props: {
        dirty: false,
        deliveryEnabled: true,
        delivery,
        locale: 'de',
        ...(addressField === undefined ? {} : { addressField }),
      },
    })
    onTestFinished(() => wrapper.unmount())
    await details(wrapper)
    return wrapper
  }

  it('leads to the address field once the popover is closed', async () => {
    const wrapper = await opened('slug')

    button()!.click()

    await vi.waitFor(() => expect(wrapper.emitted('showPlace')).toEqual([['/slug']]))
  })

  it('offers no way there in a form without an address field', async () => {
    await opened()

    expect(button()).toBeUndefined()
  })
})

describe('EditorStatus pill of a published page', () => {
  const workflow = { field: 'status', live: 'published', draft: 'draft' }
  const delivered = (over: Partial<DeliveryEntry>) => [
    boundaryCast<DeliveryEntry>(
      {
        type: 'pages',
        docId: 'p',
        locale: 'de',
        state: 'error',
        path: null,
        error: 'x',
        publishedAt: 1,
        stale: false,
        staleFailed: false,
        staleError: null,
        ...over,
      },
      'json',
    ),
  ]

  async function variant(props: Record<string, unknown>): Promise<string | undefined> {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { dirty: false, workflow, status: 'published', locale: 'de', ...props },
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper.get('.editor-status-pill').attributes('data-variant')
  }

  it('is not green while nothing of the page is online', async () => {
    expect(await variant({ deliveryEnabled: true, delivery: delivered({}) })).toBe('muted')
  })

  it('stays green while an earlier version is online, and without a delivery status', async () => {
    expect(await variant({ deliveryEnabled: true, delivery: delivered({ path: '/alt' }) })).toBe('success')
    expect(await variant({})).toBe('success')
  })
})

describe('EditorStatus with a delivery status that was not read', () => {
  const workflow: Workflow = { field: 'status', live: 'published', draft: 'draft' }
  const props = { dirty: false, deliveryEnabled: true, locale: 'en', workflow, status: 'published' }
  const unreached = new ApiError(0, 'Failed to fetch', '', false, undefined, undefined, undefined, { reached: false })

  async function mounted(over: Record<string, unknown>) {
    const wrapper = await mountSuspended(EditorStatus, {
      props: { ...props, delivery: null, ...over },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  const pill = (wrapper: Mounted) => wrapper.get('.editor-status-pill').attributes('data-variant')

  it('says that it could not be checked, with cause and fix, and does not look delivered', async () => {
    const wrapper = await mounted({ deliveryFailure: unreached })

    expect(pill(wrapper)).toBe('muted')
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.unread'])
    expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('amber')
    expect(wrapper.get('.editor-status-sr').text()).toBe(
      `${en['editorStatus.detail.savedOnly']} ${en['editorStatus.delivery.unread']}`,
    )
    await opened(wrapper)
    const said = document.body.querySelector('.editor-status-details')?.textContent ?? ''
    expect(said).toContain(en['editorStatus.delivery.unread'])
    expect(said).toContain(en['error.unreached'])
    expect(said).toContain(en['error.unreached.fix'])
  })

  it('does so too when an earlier read found the page online, and for a draft', async () => {
    const again = await mounted({ delivery: [entry()], deliveryFailure: unreached })
    expect(pill(again)).toBe('muted')
    expect(again.get('.editor-status-live').text()).toBe(en['editorStatus.word.unread'])
    const draft = await mounted({ status: 'draft', deliveryFailure: unreached })
    expect(draft.get('.editor-status-live').text()).toBe(en['editorStatus.word.unread'])
  })

  it('offers to check again and keeps saying what it knows while that runs', async () => {
    const wrapper = await mounted({ deliveryFailure: unreached })
    await opened(wrapper)
    const button = () =>
      [...document.body.querySelectorAll<HTMLButtonElement>('.editor-status-details button')].find(
        (node) => node.textContent?.trim() === en['common.retry'],
      )
    button()?.click()
    expect(wrapper.emitted('recheck')).toHaveLength(1)

    await wrapper.setProps({ deliveryLoading: true })
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.unread'])
    expect(button()?.getAttribute('aria-busy')).toBe('true')
  })

  it('still says that a saved page is on its way', async () => {
    const wrapper = await mounted({ deliveryWait: 'pending', deliveryFailure: unreached })
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.waiting'])
  })

  it('shows no green published badge before an answer says so', async () => {
    const wrapper = await mounted({})
    expect(pill(wrapper)).toBe('muted')
    expect(wrapper.find('.editor-status-live').exists()).toBe(false)
    await wrapper.setProps({ deliveryLoading: true })
    expect(pill(wrapper)).toBe('muted')
    await wrapper.setProps({ deliveryLoading: false, delivery: [entry()] })
    expect(pill(wrapper)).toBe('success')
  })

  it('warns nobody where no delivery status was ever read', async () => {
    const wrapper = await mounted({ deliveryEnabled: false })
    expect(pill(wrapper)).toBe('success')
    expect(wrapper.find('.editor-status-live').exists()).toBe(false)
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.published'])
  })

  it('keeps a refused read once the right to read the status is gone', async () => {
    const wrapper = await mounted({
      delivery: [entry()],
      publicUrl: 'https://example.test/about',
      deliveryEnabled: false,
      deliveryFailure: new ApiError(403, 'forbidden', 'FORBIDDEN'),
    })
    expect(pill(wrapper)).toBe('muted')
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.unread'])
    expect(wrapper.find('a.editor-status-open').exists()).toBe(false)
    expect(wrapper.get('.editor-status-sr').text()).toBe(
      `${en['editorStatus.detail.savedOnly']} ${en['editorStatus.delivery.unread']}`,
    )
  })

  const popover = () => document.body.querySelector('.editor-status-details')?.textContent ?? ''
  const buttons = () =>
    [...document.body.querySelectorAll<HTMLButtonElement>('.editor-status-details button')].map((node) =>
      node.textContent?.trim(),
    )

  it('offers no link to the page while the last read failed, also after one that found it online', async () => {
    const publicUrl = 'https://example.test/about'
    const wrapper = await mounted({ delivery: [entry()], publicUrl })
    expect(wrapper.find('a.editor-status-open').exists()).toBe(true)
    await wrapper.setProps({ deliveryFailure: unreached })
    expect(wrapper.find('a.editor-status-open').exists()).toBe(false)
  })

  it('speaks the check while it runs and its failure once more', async () => {
    const wrapper = await mounted({ deliveryFailure: unreached })
    const spoken = () => wrapper.get('.editor-status-sr').text()
    const failedText = `${en['editorStatus.detail.savedOnly']} ${en['editorStatus.delivery.unread']}`
    await wrapper.setProps({ deliveryLoading: true })
    expect(spoken()).toBe(`${en['editorStatus.detail.savedOnly']} ${en['editorStatus.live.unknown']}`)
    await wrapper.setProps({ deliveryLoading: false })
    expect(spoken()).toBe(failedText)
  })

  it('says "Saved." and that the check is running before the first answer', async () => {
    const wrapper = await mounted({ deliveryLoading: true })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.savedOnly'])
    await opened(wrapper)
    expect(popover()).toContain(en['editorStatus.live.unknown'])
    expect(popover()).toContain(en['editorStatus.detail.savedOnly'])
    expect(popover()).not.toContain(en['editorStatus.detail.published'])
  })

  it('names the right as the remedy of a refused read and offers no retry for it', async () => {
    const wrapper = await mounted({ deliveryFailure: new ApiError(403, 'forbidden', 'FORBIDDEN') })
    await opened(wrapper)
    expect(popover()).toContain(en['list.forbidden.fix'])
    expect(buttons()).not.toContain(en['common.retry'])
  })

  it('keeps a known render failure and names the failed read beside it', async () => {
    const failing = entry({ stale: true, staleSince: 2, staleError: 'x', staleReason: 'render-failed' })
    const wrapper = await mounted({ delivery: [failing], deliveryWait: 'retrying', deliveryFailure: unreached })

    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.error'])
    expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('red')
    await opened(wrapper)
    expect(popover()).toContain(en['editorStatus.delivery.retrying'])
    expect(popover()).toContain(en['editorStatus.delivery.unread'])
    expect(buttons()).toContain(en['editorStatus.delivery.checkAgain'])
  })

  const heading = () => document.body.querySelector('.editor-status-detail__text')?.textContent?.trim()

  it('keeps the heading and the note while a retry runs, so that no button moves', async () => {
    const wrapper = await mounted({ deliveryFailure: unreached })
    await opened(wrapper)
    await wrapper.setProps({ deliveryLoading: true })
    expect(heading()).toBe(en['editorStatus.delivery.unread'])
    const failing = entry({ stale: true, staleSince: 2, staleError: 'x', staleReason: 'render-failed' })
    await wrapper.setProps({ delivery: [failing] })
    expect(popover()).toContain(en['editorStatus.delivery.unread'])
    expect(popover()).not.toContain(en['editorStatus.live.unknown'])
    expect(wrapper.get('.editor-status-sr').text()).toContain(en['editorStatus.live.unknown'])
  })

  it('names the cause and the error id of the failed read beside a known render failure', async () => {
    const failing = entry({ stale: true, staleSince: 2, staleError: 'x', staleReason: 'render-failed' })
    const failure = new ApiError(500, 'internal error', 'INTERNAL', false, '3f9a2c7b1e04')
    const wrapper = await mounted({ delivery: [failing], deliveryFailure: failure })
    await opened(wrapper)
    const note = document.body.querySelector('.editor-status-detail__unread')?.textContent ?? ''
    expect(note).toContain(en['editorStatus.delivery.unread'])
    expect(note).toContain('unexpected error')
    expect(note).toContain('3f9a2c7b1e04')
    await wrapper.setProps({ deliveryFailure: unreached })
    expect(document.body.querySelector('.editor-status-detail__unread')?.textContent).toContain(en['error.unreached'])
  })
})
