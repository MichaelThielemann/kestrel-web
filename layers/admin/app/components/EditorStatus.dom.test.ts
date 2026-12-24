import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import EditorStatus from './EditorStatus.vue'
import { failedBlockName, type FailedBlockName } from '../utils/render-failure'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { WIDE_HEAD_PX } from '#kestrel-admin/composables/useIsPhone'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const rights = vi.hoisted(() => ({ all: false, without: '' }))

vi.mock('#kestrel-admin/composables/useCapabilities', () => ({ useCapabilities: () => ({ has: () => rights.all, hasVerb: (_collection: string, verb: string) => rights.all && verb !== rights.without }) }))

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

async function light(props: { workflow?: Workflow, status?: string, stateWord?: string, savedAt?: number | null }) {
  const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, ...props } })
  const result = { pill: wrapper.find('.editor-status-pill').exists() ? wrapper.find('.editor-status-pill').text() : null, save: wrapper.find('.editor-status__word').text() }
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
    expect((await light({ workflow: { ...CUSTOM, done: 'fertig' }, status: 'fertig' })).pill).toBe(en['editorStatus.word.finished'])
    expect((await light({ workflow: CUSTOM, status: '' })).pill).toBeNull()
  })

  it('names a state that is neither draft, live nor done by the word it is given', async () => {
    expect((await light({ workflow: CUSTOM, status: 'pruefung', stateWord: 'In review' })).pill).toBe('In review')
    expect((await light({ workflow: CUSTOM, status: 'pruefung' })).pill).toBeNull()
  })

  it('keeps the draft, live and done words ahead of a given state word', async () => {
    expect((await light({ workflow: CUSTOM, status: 'live', stateWord: 'In review' })).pill).toBe(en['editorStatus.word.published'])
    expect((await light({ workflow: { ...CUSTOM, done: 'fertig' }, status: 'fertig', stateWord: 'In review' })).pill).toBe(en['editorStatus.word.finished'])
  })

  it('shows no pill at all without a workflow', async () => {
    expect((await light({ status: 'published' })).pill).toBeNull()
  })
})

describe('EditorStatus save state', () => {
  it('says saved, without a time, for a record whose store time is unknown', async () => {
    expect((await light({})).save).toBe(en['editorStatus.word.saved'])
  })

  it('says how long ago the record was stored, muted, at rest', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, savedAt: Date.now() - 2 * 60_000 - 5_000 } })
    expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.savedAgo'].replace('{time}', '2 min. ago'))
    expect(wrapper.find('.editor-status').attributes('data-state')).toBe('rest')
    expect(wrapper.find('.editor-status svg').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says only saved in a compact head below the wide breakpoint and keeps the time in its accessible name', async () => {
    const original = window.matchMedia
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: query.includes(`max-width: ${WIDE_HEAD_PX - 1}px`),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })
    try {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, compact: true, savedAt: Date.now() - 2 * 60_000 - 5_000 } })
      const when = en['editorStatus.word.savedAgo'].replace('{time}', '2 min. ago')
      expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.saved'])
      expect(wrapper.find('.editor-status').attributes('aria-label')).toBe(`${when} — ${en['editorStatus.detail.saved']}`)
      wrapper.unmount()
    } finally {
      window.matchMedia = original
    }
  })

  it('shows unsaved changes with the warning tone and the saving state as busy', async () => {
    const unsaved = await mountSuspended(EditorStatus, { props: { dirty: true } })
    expect(unsaved.find('.editor-status').attributes('data-state')).toBe('unsaved')
    expect(unsaved.find('.editor-status__word').text()).toBe(en['editorStatus.word.unsaved'])
    unsaved.unmount()
    const saving = await mountSuspended(EditorStatus, { props: { dirty: true, saving: true } })
    expect(saving.find('.editor-status').attributes('aria-busy')).toBe('true')
    expect(saving.find('.editor-status__word').text()).toBe(en['editorStatus.word.saving'])
    saving.unmount()
  })

  describe('right after a save', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('shows the check mark for a moment and then the muted time', async () => {
      const delays = spyOnTimer('setInterval')
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, saving: true } })
      expect(delays()).toContain(30000)
      await wrapper.setProps({ saving: false, dirty: false })
      expect(wrapper.find('.editor-status').attributes('data-state')).toBe('saved-now')
      expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.saved'])
      expect(wrapper.find('.editor-status svg').exists()).toBe(true)

      await vi.advanceTimersByTimeAsync(4_500)
      expect(wrapper.find('.editor-status').attributes('data-state')).toBe('rest')
      expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.savedMoment'])
      expect(wrapper.find('.editor-status svg').exists()).toBe(false)

      await vi.advanceTimersByTimeAsync(3 * 60_000)
      expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.savedAgo'].replace('{time}', '3 min. ago'))
      wrapper.unmount()
    })

    it('shows no check mark when the save left the form unsaved', async () => {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, saving: true } })
      await wrapper.setProps({ saving: false, dirty: true })
      expect(wrapper.find('.editor-status').attributes('data-state')).toBe('unsaved')
      wrapper.unmount()
    })

    it('does not say saved after a refused first save of a new entry', async () => {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, saving: true, neverSaved: true } })
      await wrapper.setProps({ saving: false, dirty: false })
      expect(wrapper.find('.editor-status').attributes('data-state')).toBe('unsaved')
      expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.unsaved'])
      expect(wrapper.find('.editor-status').attributes('aria-label')).toContain(en['editorStatus.detail.neverSaved'])
      expect(wrapper.find('.editor-status svg').exists()).toBe(false)
      wrapper.unmount()
    })

    it('says unsaved for a new entry nobody has stored yet, before and after saving fails', async () => {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, neverSaved: true } })
      expect(wrapper.find('.editor-status__word').text()).toBe(en['editorStatus.word.unsaved'])
      await wrapper.setProps({ neverSaved: false, savedAt: Date.now() })
      expect(wrapper.find('.editor-status').attributes('data-state')).toBe('rest')
      wrapper.unmount()
    })
  })
})

function entry(over: Partial<DeliveryEntry> = {}): DeliveryEntry {
  return {
    type: 'pages', docId: 'p1', locale: 'en', state: 'live', path: '/about', error: null, publishedAt: 1,
    stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: 12, withheld: null, ...over,
  }
}

async function liveLamp(delivery: DeliveryEntry) {
  const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [delivery] } })
  const node = wrapper.find('.editor-status-live')
  const result = { tone: node.attributes('data-tone'), word: node.find('.editor-status-live__word').text(), label: node.attributes('aria-label') }
  wrapper.unmount()
  return result
}

describe('EditorStatus delivery line and dependent re-renders', () => {
  it('shows no delivery line for a collection with no delivery pipelines', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: false, locale: 'en', delivery: [entry()] } })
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

  it('says the re-render failed without quoting the stored error', async () => {
    expect(await liveLamp(entry({ staleFailed: true, staleError: 'render timed out' }))).toEqual({
      tone: 'red',
      word: en['editorStatus.word.staleFailed'],
      label: `${en['editorStatus.word.staleFailed']} — ${en['editorStatus.delivery.staleFailed']}`,
    })
  })

  it('still offers the live page while it waits for its re-render', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', publicUrl: 'https://example.test/about', delivery: [entry({ stale: true })] } })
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

  it('says the same while the editor follows that render', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', deliveryWait: 'retrying', delivery: [entry({ state: 'error', error: 'x', stale: true, staleError: 'x' })] } })
    expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('red')
    expect(wrapper.get('.editor-status-live').text()).toContain(en['editorStatus.word.error'])
    wrapper.unmount()
  })

  it('keeps a draft a draft even when it was marked', async () => {
    expect((await liveLamp(entry({ state: 'draft', path: null, stale: true }))).word).toBe(en['editorStatus.word.notLive'])
  })

  it('keeps the lamp to the word and the headline for a publish refused for blocks the page left out', async () => {
    const reason = 'renderer/nuxt: /about rendered without 2 part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them'
    expect(await liveLamp(entry({ state: 'error', error: reason }))).toEqual({
      tone: 'red',
      word: en['editorStatus.word.error'],
      label: `${en['editorStatus.word.error']} — ${en['editorStatus.live.error']}`,
    })
  })

  it('words a failed render of a page whose address a redirect rule covers as a warning in words', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', redirected: '/about', delivery: [entry({ state: 'error', error: 'anything the renderer said' })] } })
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
  ])('says redirected in warning tone when a rule covers the delivered address of a %s entry', async (_name, delivered) => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', redirected: '/about', delivery: [delivered] } })
    expect(wrapper.get('.editor-status-live').attributes('data-tone')).toBe('amber')
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.redirected'])
    wrapper.unmount()
  })

  it.each([
    ['its file stayed', { reason: 'redirected', target: '/team', filesKept: true } as const, 'editorStatus.word.redirected', 'editorStatus.live.redirectedKept'],
    ['its file was removed', { reason: 'redirected', target: '/team', filesKept: false } as const, 'editorStatus.word.redirected', 'editorStatus.live.redirectedRemoved'],
    ['the address is gone', { reason: 'gone', filesKept: false } as const, 'editorStatus.word.gone', 'editorStatus.live.gone'],
  ] as const)('words a withheld page in warning tone, not as live or failed, when %s', async (_name, withheld, word, detail) => {
    const delivered = entry({ state: 'withheld', withheld })
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', publicUrl: 'https://example.test/about', redirected: null, delivery: [delivered] } })
    const lamp = wrapper.get('.editor-status-live')
    expect(lamp.attributes('data-tone')).toBe('amber')
    expect(lamp.text()).toBe(en[word])
    expect(lamp.attributes('aria-label')).toBe(`${en[word]} — ${en[detail].replace('{path}', '/about').replace('{target}', '/team')}`)
    expect(wrapper.find('a.editor-status-open').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['redirected', { reason: 'redirected', target: '/team', filesKept: true } as const, 'editorStatus.delivery.redirectedWaiting'],
    ['gone', { reason: 'gone', filesKept: false } as const, 'editorStatus.delivery.goneWaiting'],
  ] as const)('says a re-render is waiting for a marked %s page', async (_name, withheld, detail) => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [entry({ state: 'withheld', withheld, stale: true })] } })
    const lamp = wrapper.get('.editor-status-live')
    expect(lamp.attributes('data-tone')).toBe('amber')
    expect(lamp.text()).toBe(en['editorStatus.word.waiting'])
    expect(lamp.attributes('aria-label')).toBe(`${en['editorStatus.word.waiting']} — ${en[detail]}`)
    wrapper.unmount()
  })

  it('keeps saying redirected, and that the last attempt failed, for a withheld page whose re-render failed', async () => {
    const withheld = { reason: 'redirected', target: '/team', filesKept: true } as const
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [entry({ state: 'withheld', withheld, stale: true, staleFailed: true, staleError: 'x' })] } })
    const lamp = wrapper.get('.editor-status-live')
    expect(lamp.attributes('data-tone')).toBe('amber')
    expect(lamp.text()).toBe(en['editorStatus.word.redirected'])
    expect(lamp.attributes('aria-label')).toContain(en['editorStatus.delivery.staleFailed'])
    wrapper.unmount()
  })

  it('names the redirected address in the detail, which need not be the delivered one', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', redirected: '/new-address', delivery: [entry({ state: 'error', path: '/old-address', error: 'x' })] } })
    expect(wrapper.get('.editor-status-live').attributes('aria-label')).toBe(`${en['editorStatus.word.redirected']} — A redirect rule redirects this address. Changes to this page do not appear at /new-address.`)
    wrapper.unmount()
  })

  it('keeps a draft not live although a rule covers its former address', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', redirected: '/about', delivery: [entry({ state: 'draft' })] } })
    expect(wrapper.get('.editor-status-live').text()).toBe(en['editorStatus.word.notLive'])
    wrapper.unmount()
  })

  it('keeps the error for a failed render when no rule covers the address', async () => {
    expect((await liveLamp(entry({ state: 'error', error: 'renderer/nuxt: /about responded 301, redirecting to /new' }))).word).toBe(en['editorStatus.word.error'])
  })

  it('keeps the plain error detail for any other publish failure', async () => {
    expect((await liveLamp(entry({ state: 'error', error: 'renderer/nuxt: /about responded 404' }))).label).toBe(`${en['editorStatus.word.error']} — ${en['editorStatus.live.error']}`)
  })

  it('offers the page while a failed publish leaves the previous version online, and not before a first publish', async () => {
    const props = { dirty: false, deliveryEnabled: true, locale: 'en', publicUrl: 'https://example.test/about' }
    const kept = await mountSuspended(EditorStatus, { props: { ...props, delivery: [entry({ state: 'error', error: 'x' })] } })
    expect(kept.find('a.editor-status-open').exists()).toBe(true)
    kept.unmount()
    const none = await mountSuspended(EditorStatus, { props: { ...props, delivery: [entry({ state: 'error', error: 'x', publishedAt: null })] } })
    expect(none.find('a.editor-status-open').exists()).toBe(false)
    none.unmount()
  })

  it('stays live without a mark', async () => {
    expect((await liveLamp(entry())).word).toBe(en['editorStatus.word.live'])
  })

  it('reads a page without an entry by its stored status, and shows no lamp while the status could not be loaded', async () => {
    const props = { dirty: false, deliveryEnabled: true, locale: 'en', workflow: CUSTOM }
    const lamp = async (extra: { status: string, delivery: DeliveryEntry[] | null }) => {
      const wrapper = await mountSuspended(EditorStatus, { props: { ...props, ...extra } })
      const node = wrapper.find('.editor-status-live')
      const seen = node.exists() ? { tone: node.attributes('data-tone'), label: node.attributes('aria-label') } : null
      wrapper.unmount()
      return seen
    }
    expect(await lamp({ status: 'live', delivery: [] })).toEqual({ tone: 'neutral', label: `${en['editorStatus.word.notDelivered']} — ${en['editorStatus.delivery.firstPending']}` })
    expect(await lamp({ status: 'entwurf', delivery: [] })).toEqual({ tone: 'blue', label: `${en['editorStatus.word.notLive']} — ${en['editorStatus.live.draft']}` })
    expect(await lamp({ status: 'live', delivery: null })).toBeNull()
  })
})

describe('EditorStatus while the queue still owes the delivery', () => {
  it('shows the amber waiting lamp instead of Live, whatever the old entry says', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, deliveryWait: 'pending', locale: 'en', delivery: [entry()] } })
    const node = wrapper.find('.editor-status-live')
    expect(node.attributes('data-tone')).toBe('amber')
    expect(node.find('.editor-status-live__word').text()).toBe(en['editorStatus.word.waiting'])
    expect(node.attributes('aria-label')).toContain(en['editorStatus.delivery.pending'])
    wrapper.unmount()
  })

  it('shows the waiting lamp for a page with no entry yet, and Live again once it is no longer pending', async () => {
    const first = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, deliveryWait: 'pending', locale: 'en', delivery: [] } })
    expect(first.find('.editor-status-live').attributes('data-tone')).toBe('amber')
    first.unmount()
    expect(await liveLamp(entry())).toMatchObject({ tone: 'green', word: en['editorStatus.word.live'] })
  })

  it('keeps the waiting lamp, with the longer-than-expected detail, once the delivery is overdue', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, deliveryWait: 'overdue', locale: 'en', delivery: [entry()] } })
    const node = wrapper.find('.editor-status-live')
    expect(node.attributes('data-tone')).toBe('amber')
    expect(node.find('.editor-status-live__word').text()).toBe(en['editorStatus.word.waiting'])
    expect(node.attributes('aria-label')).toContain(en['editorStatus.delivery.overdueAdmin'])
    wrapper.unmount()
  })

  describe('the popover of a refused publish or a failed re-render', () => {
    const HERO_THREW = '/about: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message'

    async function opened(delivery: DeliveryEntry, extra: { blockName?: FailedBlockName, collection?: string, recordId?: string } = {}) {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [delivery], ...extra }, attachTo: document.body })
      await wrapper.find('.editor-status-live').trigger('click')
      await vi.waitFor(() => expect(document.body.querySelector('.editor-status-detail__text')).not.toBeNull())
      return wrapper
    }

    async function popoverOf(delivery: DeliveryEntry): Promise<{ text: string, copyLabel: string | null, idText: string | null }> {
      const wrapper = await opened(delivery)
      const text = [...document.body.querySelectorAll('.editor-status-detail')].map((node) => node.textContent ?? '').join(' ')
      const copyLabel = document.body.querySelector('.editor-status-detail__id button')?.getAttribute('aria-label') ?? null
      const idText = document.body.querySelector('.editor-status-detail__id code')?.textContent ?? null
      wrapper.unmount()
      return { text, copyLabel, idText }
    }

    it.each([
      ['the wording of today', 'renderer/nuxt: /about rendered without 2 part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them'],
      ['the wording older stored errors carry', 'renderer/nuxt: /about rendered without 2 block(s) that threw or have no component in app/blocks/; the server log names them'],
    ])('counts the left-out parts of a reason that names none, in %s', async (_name, error) => {
      const { text } = await popoverOf(entry({ state: 'error', error }))
      expect(text).toContain(en['editorStatus.failure.parts'].replace('{count}', '2'))
      expect(text).toContain(en['editorStatus.live.keepsPrevious'])
      expect(text).not.toContain('renderer/nuxt')
      expect(text).not.toContain('app/blocks')
    })

    it('says a page refused on its first publish is not online yet', async () => {
      const { text } = await popoverOf(entry({ state: 'error', error: HERO_THREW, publishedAt: null }))
      expect(text).toContain(en['editorStatus.live.notOnlineYet'])
    })

    it.each([
      ['a refused publish', { state: 'error' as const, error: HERO_THREW }],
      ['a render that is tried again', { state: 'error' as const, error: HERO_THREW, stale: true, staleError: HERO_THREW }],
      ['a re-render that is not tried again', { stale: true, staleFailed: true, staleError: HERO_THREW }],
      ['a re-render of a redirected address', { state: 'withheld' as const, withheld: { reason: 'redirected' as const, target: '/team', filesKept: true }, stale: true, staleFailed: true, staleError: HERO_THREW }],
    ])('names the failed block after %s, without the stored message', async (_name, failed) => {
      const { text } = await popoverOf(entry(failed))
      expect(text).toContain('“Hero”')
      expect(text).toContain(en['editorStatus.failure.block'])
      expect(text).toContain(`${en['fix.label']}: ${en['editorStatus.failure.fixBlock'].replace('{step}', en['editorStatus.failure.step.save'])}`)
      expect(text).toContain(en['editorStatus.failure.adminOne'])
      expect(text).not.toContain('TypeError')
    })

    it('keeps what visitors see apart from the fix', async () => {
      const wrapper = await opened(entry({ state: 'error', error: 'renderer/nuxt: /about responded 404' }))
      const fix = document.body.querySelector('.fix-line')?.textContent ?? ''
      expect(fix).toBe(`${en['fix.label']}: ${en['editorStatus.delivery.askAdmin']}`)
      expect(document.body.querySelector('.editor-status-detail')?.textContent).toContain(en['editorStatus.live.keepsPrevious'])
      expect(fix).not.toContain(en['editorStatus.live.keepsPrevious'])
      wrapper.unmount()
    })

    it('offers to render again once the attempts are used up, to a person who may', async () => {
      const failed = entry({ stale: true, staleFailed: true, staleError: HERO_THREW })
      const labels = () => [...document.body.querySelectorAll('button')].map((node) => node.textContent?.trim())
      const record = { collection: 'pages', recordId: 'p1' }
      const without = await opened(failed, record)
      expect(labels()).not.toContain(en['editorStatus.rerender'])
      without.unmount()
      rights.all = true
      onTestFinished(() => { rights.all = false })
      const wrapper = await opened(failed, record)
      expect(labels()).toContain(en['editorStatus.rerender'])
      wrapper.unmount()
    })

    it.each(['publishStatus', 'rerender'])('does not offer it without the right to %s, since the outcome would stay unknown or the render refused', async (verb) => {
      Object.assign(rights, { all: true, without: verb })
      onTestFinished(() => { Object.assign(rights, { all: false, without: '' }) })
      const wrapper = await opened(entry({ stale: true, staleFailed: true, staleError: HERO_THREW }), { collection: 'pages', recordId: 'p1' })
      expect([...document.body.querySelectorAll('button')].map((node) => node.textContent?.trim())).not.toContain(en['editorStatus.rerender'])
      wrapper.unmount()
    })

    it('moves the focus to the status once the button to render again leaves', async () => {
      rights.all = true
      onTestFinished(() => { rights.all = false })
      const wrapper = await opened(entry({ stale: true, staleFailed: true, staleError: HERO_THREW }), { collection: 'pages', recordId: 'p1' })
      const button = [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim() === en['editorStatus.rerender'])
      button?.focus()
      expect(document.activeElement).toBe(button)
      await wrapper.setProps({ delivery: [entry()] })
      await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.editor-status-live').element))
      expect(document.body.querySelector('.editor-status-detail__text')).not.toBeNull()
      wrapper.unmount()
    })

    it.each([
      ['an unknown block type', '/about: Block "hero" (position 1, id b1) has no component in app/blocks/'],
      ['the layout', '/about: Page layout failed to render: TypeError; the server log has the message'],
    ])('does not offer to render again for %s, which a new attempt cannot repair', async (_name, staleError) => {
      rights.all = true
      onTestFinished(() => { rights.all = false })
      const wrapper = await opened(entry({ stale: true, staleFailed: true, staleError }), { collection: 'pages', recordId: 'p1' })
      expect(document.body.querySelector('.editor-status-detail button')).toBeNull()
      expect(document.body.querySelector('.fix-line')).not.toBeNull()
      wrapper.unmount()
    })

    it('keeps the number of further failures outside the list that scrolls', async () => {
      const lines = Array.from({ length: 10 }, (_, index) => `Block "hero" (position ${index + 1}, id b${index}) failed to render: TypeError`)
      const wrapper = await opened(entry({ state: 'error', error: `/about: ${lines.join('\n')}\n15 more; the server log has the message` }))
      const more = document.body.querySelector('.render-failure__more')
      expect(more?.textContent).toBe(en['editorStatus.failure.more'].replace('{count}', '15'))
      expect(more?.closest('.render-failure__list')).toBeNull()
      expect(document.body.querySelectorAll('.render-failure__list > li')).toHaveLength(10)
      expect(document.body.querySelectorAll('.render-failure .fix-line')).toHaveLength(1)
      wrapper.unmount()
    })

    it('leads to a failed block the form holds: closes, then asks for it', async () => {
      const blockName = failedBlockName(catalogTranslate('en'), 'en', [{ id: 'b1', type: 'hero', props: {} }], {})
      const wrapper = await opened(entry({ state: 'error', error: HERO_THREW }), { blockName })
      const row = document.body.querySelector<HTMLButtonElement>('.render-failure__jump')
      expect(row?.textContent?.trim()).toBe('“Hero” (position 1)')
      row?.click()
      await vi.waitFor(() => expect(wrapper.emitted('showBlock')).toEqual([['b1']]))
      expect(document.body.querySelector('.render-failure')).toBeNull()
      wrapper.unmount()
    })

    it('shows no English reason for any other failure, and the id it names under the support reference label with a copy action', async () => {
      const { text, copyLabel, idText } = await popoverOf(entry({ state: 'error', error: 'renderer/nuxt: /about responded 502 (66d8c99e-3469-43c5-a883-c9749681133c)' }))
      expect(text).toContain(en['editorStatus.live.error'])
      expect(text).toContain(en['editorStatus.live.referenceLabel'])
      expect(idText).toBe('66d8c99e-3469-43c5-a883-c9749681133c')
      expect(copyLabel).toBe(en['editorStatus.live.referenceCopy'])
      expect(text).not.toContain('responded 502')
    })

    it('shows the run id a failed re-render names as the support reference, and not its error text', async () => {
      const { text, idText } = await popoverOf(entry({ staleFailed: true, staleError: 'renderer/nuxt: render timed out (run 3f9a2c7b1e04)' }))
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
      onTestFinished(() => { Reflect.deleteProperty(navigator, 'clipboard') })
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [entry({ state: 'error', error: 'failed (3f9a2c7b1e04)' })] }, attachTo: document.body })
      await wrapper.find('.editor-status-live').trigger('click')
      await vi.waitFor(() => expect(document.body.querySelector('.editor-status-detail__id button')).not.toBeNull())
      document.body.querySelector<HTMLButtonElement>('.editor-status-detail__id button')?.click()
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('3f9a2c7b1e04'))
      wrapper.unmount()
    })
  })

  describe('the waiting entry', () => {
    it('asks for attention with a warning icon once the delivery is overdue, and keeps the dot while it is merely pending', async () => {
      const overdue = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, deliveryWait: 'overdue', locale: 'en', delivery: [entry()] } })
      expect(overdue.get('.editor-status-live svg').attributes('data-icon')).toBe('triangle-alert')
      overdue.unmount()
      const pending = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, deliveryWait: 'pending', locale: 'en', delivery: [entry()] } })
      expect(pending.find('.editor-status-live svg').exists()).toBe(false)
      expect(pending.find('.editor-status-live__dot').exists()).toBe(true)
      pending.unmount()
    })
  })

  describe('the status entries', () => {
    it('are buttons that open nothing by themselves, not even on an error', async () => {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [entry({ state: 'error', error: 'x' })] }, attachTo: document.body })
      const live = wrapper.get('.editor-status-live')
      expect(live.element.tagName).toBe('BUTTON')
      expect(live.attributes('aria-expanded')).toBe('false')
      expect(wrapper.get('.editor-status').element.tagName).toBe('BUTTON')
      expect(document.body.querySelector('.editor-status-detail')).toBeNull()
      wrapper.unmount()
    })

    it('keep the busy mark and aria-busy while saving', async () => {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, saving: true }, attachTo: document.body })
      expect(wrapper.get('.editor-status').attributes('aria-busy')).toBe('true')
      expect(wrapper.get('.editor-status .ui-mark').classes()).toContain('ui-mark--busy')
      wrapper.unmount()
    })
  })
})

describe('a steady save status', () => {
  it('says the form shows an older version than the stored one instead of calling it saved, and an own edit still reads as unsaved', async () => {
    const behind = await mountSuspended(EditorStatus, { props: { dirty: false, behind: true, steady: true } })
    expect(behind.get('.editor-status').attributes('aria-label')).toBe(`${en['editorStatus.word.behind']} — ${en['editorStatus.detail.behind']}`)
    behind.unmount()
    const edited = await mountSuspended(EditorStatus, { props: { dirty: true, behind: true, steady: true } })
    expect(edited.get('.editor-status').attributes('aria-label')).toBe(`${en['editorStatus.word.unsaved']} — ${en['editorStatus.detail.unsaved']}`)
    edited.unmount()
  })

  it('reserves the width of every save word it can show, hidden from assistive technology', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, steady: true, workflow: CUSTOM, status: 'entwurf', workingCopy: true } })
    const word = wrapper.get('.editor-status__word')
    const ghosts = word.findAll('.editor-status__ghost')
    const ago = (time: string) => en['editorStatus.word.savedAgo'].replace('{time}', time)
    const texts = ghosts.map((ghost) => ghost.text())
    expect(texts).toEqual([
      en['editorStatus.word.saving'], en['editorStatus.word.unsaved'], en['editorStatus.word.behind'], en['editorStatus.word.saved'],
      en['workingCopy.word.saved'], ago('59 min. ago'), ago('23 hr. ago'), ago('6 days ago'),
    ])
    expect(ghosts.every((ghost) => ghost.attributes('aria-hidden') === 'true')).toBe(true)
    expect(wrapper.get('.editor-status').attributes('aria-label')).toBe(`${en['editorStatus.word.unsaved']} — ${en['editorStatus.detail.unsaved']}`)
    wrapper.unmount()
  })

  it('keeps no room for the working copy word on an entry whose saves do not go into one', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, steady: true, workflow: CUSTOM, status: 'entwurf' } })
    const texts = wrapper.get('.editor-status__word').findAll('.editor-status__ghost').map((ghost) => ghost.text())
    expect(texts).toContain(en['editorStatus.word.unsaved'])
    expect(texts).not.toContain(en['workingCopy.word.saved'])
    wrapper.unmount()
  })
})

describe('a steady save status of a form without a working copy', () => {
  it('reserves no room for the working copy word', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, steady: true } })
    const texts = wrapper.findAll('.editor-status__ghost').map((ghost) => ghost.text())
    expect(texts).toContain(en['editorStatus.word.unsaved'])
    expect(texts).not.toContain(en['workingCopy.word.saved'])
    wrapper.unmount()
  })
})

describe('EditorStatus with a working copy', () => {
  const live: Workflow = { field: 'status', live: 'published', draft: 'draft' }

  async function word(props: { dirty?: boolean, workingCopy?: boolean }) {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, workflow: live, status: 'published', ...props } })
    const text = wrapper.get('.editor-status__word').text()
    wrapper.unmount()
    return text
  }

  it('says only that the changes are not live, also right after a save, and announces the save', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: true, saving: true, workflow: live, status: 'published' } })
    await wrapper.setProps({ saving: false, dirty: false, workingCopy: true })
    expect(wrapper.get('.editor-status').attributes('data-state')).toBe('rest')
    expect(wrapper.get('.editor-status').attributes('data-tone')).toBe('neutral')
    expect(wrapper.get('.editor-status__word').text()).toBe(en['workingCopy.word.saved'])
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['workingCopy.detail.saved'])
    wrapper.unmount()
  })

  it('says the saved changes are not live while the page shows the published version', async () => {
    expect(await word({ workingCopy: true })).toBe(en['workingCopy.word.saved'])
  })

  it('shows the same word on a phone', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    expect(await word({ workingCopy: true })).toBe(en['workingCopy.word.saved'])
  })

  it('reserves the width of the live words around the lamp and the i button, so the button follows the lamp', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, steady: true, workflow: live, status: 'published', deliveryEnabled: true, delivery: [], copyInfo: 'why' } })
    const room = wrapper.get('.editor-status-live-room')
    expect(wrapper.get('.editor-status-live').findAll('.editor-status__ghost')).toHaveLength(0)
    expect(room.findAll('.editor-status-live-room__ghost').length).toBeGreaterThan(0)
    expect(wrapper.get('.editor-status-live').element.nextElementSibling?.classList.contains('ui-field-help')).toBe(true)
    wrapper.unmount()
  })

  it('still reports unsaved edits first, and the ordinary saved word without a copy', async () => {
    expect(await word({ workingCopy: true, dirty: true })).toBe(en['editorStatus.word.unsaved'])
    expect(await word({})).toBe(en['editorStatus.word.saved'])
  })
})

describe('EditorStatus without the delivery word', () => {
  const states = [
    { delivery: [] as DeliveryEntry[], word: 'editorStatus.word.notLive' },
    { delivery: null, word: 'editorStatus.word.loading' },
  ] as const

  it('marks each state by a shape of its own and not by the colour of a dot', async () => {
    const icons: string[] = []
    for (const state of states) {
      const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, delivery: state.delivery, deliveryLoading: state.delivery === null, locale: 'en', hideLiveWord: true } })
      const mark = wrapper.get('.editor-status-live')
      expect(mark.find('.editor-status-live__dot').exists()).toBe(false)
      expect(mark.attributes('aria-label')).toContain(en[state.word])
      icons.push(mark.get('svg').html())
      wrapper.unmount()
    }
    expect(new Set(icons).size).toBe(states.length)
  })
})

describe('EditorStatus after a save whose page did not get online', () => {
  const workflow = { field: 'status', live: 'published', draft: 'draft' }
  const said = async (delivery: DeliveryEntry, status = 'published') => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', workflow, status, savedAt: 10, delivery: [delivery] } })
    const result = [wrapper.get('.editor-status-sr').text(), wrapper.get('.editor-status').attributes('aria-label')?.split(' — ')[1]]
    wrapper.unmount()
    return result
  }

  it.each([
    ['is refused', entry({ state: 'error', error: 'x', publishedAt: null }), 'published'],
    ['is tried again', entry({ state: 'error', error: 'x', stale: true, staleError: 'x' }), 'published'],
    ['is given up', entry({ stale: true, staleFailed: true, staleError: 'x' }), 'published'],
    ['cannot be taken offline', entry({ stale: true, staleSince: 11, staleError: 'x' }), 'draft'],
  ])('says only that it is saved while the page %s', async (_case, delivery, status) => {
    expect(await said(delivery, status)).toEqual([en['editorStatus.detail.savedOnly'], en['editorStatus.detail.savedOnly']])
  })

  it('says published once the page is delivered', async () => {
    expect(await said(entry())).toEqual([en['editorStatus.detail.published'], en['editorStatus.detail.published']])
  })
})

describe('EditorStatus after a render or withdrawal that failed', () => {
  async function open(delivery: DeliveryEntry, over: Record<string, unknown> = {}) {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, deliveryEnabled: true, locale: 'en', delivery: [delivery], ...over }, attachTo: document.body })
    const label = wrapper.get('.editor-status-live').attributes('aria-label') ?? ''
    const tone = wrapper.get('.editor-status-live').attributes('data-tone')
    await wrapper.get('.editor-status-live').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.editor-status-detail')).not.toBeNull())
    const text = document.body.querySelector('.editor-status-detail')?.textContent ?? ''
    wrapper.unmount()
    return { label, tone, text }
  }

  it.each([
    ['a re-render that gave up', entry({ stale: true, staleFailed: true, staleError: 'x' }), 'editorStatus.live.keepsPrevious'],
    ['a first render that failed', entry({ state: 'error', error: 'x', publishedAt: null }), 'editorStatus.live.notOnlineYet'],
    ['a render that is tried again', entry({ state: 'error', error: 'x', stale: true, staleError: 'x' }), 'editorStatus.live.keepsPrevious'],
  ] as const)('says what visitors see after %s', async (_case, delivered, key) => {
    expect((await open(delivered)).text).toContain(en[key])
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
    ['gave up', entry({ state: 'error', error: 'x', stale: true, staleFailed: true, staleError: 'x' }), 'editorStatus.delivery.withdrawFailed'],
  ] as const)('says a withdrawn page is still online when withdrawing it failed and %s', async (_case, delivered, key) => {
    const lamp = await open({ ...delivered, staleSince: 11 }, { workflow, status: 'draft', savedAt: 10 })
    expect(lamp.tone).toBe('red')
    expect(lamp.label).toContain(en[key])
    expect(lamp.text).not.toContain(en['editorStatus.live.keepsPrevious'])
  })

  it('says overdue without naming a tab the person cannot open', async () => {
    expect((await open(entry(), { deliveryWait: 'overdue' })).label).toContain(en['editorStatus.delivery.overdueAdmin'])
  })

  it('does not blame a withdrawal for a failure marked before the page was saved', async () => {
    const lamp = await open(entry({ stale: true, staleSince: 9, staleError: 'x' }), { workflow, status: 'draft', savedAt: 10 })
    expect(lamp.label).not.toContain(en['editorStatus.delivery.withdrawRetrying'])
  })

  it('names the events tab in the overdue text to someone who may open it', async () => {
    rights.all = true
    onTestFinished(() => { rights.all = false })
    expect((await open(entry(), { deliveryWait: 'overdue' })).label).toContain(en['editorStatus.delivery.overdue'].replace('{tab}', en['system.tabs.events']))
  })
})

describe('EditorStatus beside a save button and before a first working copy', () => {
  it('keeps the room of the word that the first save will show, out of the accessibility tree, until the word is there', async () => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, besideSave: true, reserveWorkingCopy: true } })
    expect(wrapper.find('.editor-status__word').exists()).toBe(false)
    const room = wrapper.get('.editor-status-room')
    expect(room.text()).toBe(en['workingCopy.word.saved'])
    expect(room.attributes('aria-hidden')).toBe('true')
    await wrapper.setProps({ workingCopy: true })
    expect(wrapper.find('.editor-status-room').exists()).toBe(false)
    expect(wrapper.get('.editor-status__word').text()).toBe(en['workingCopy.word.saved'])
    wrapper.unmount()
  })
})

describe('EditorStatus beside a save button', () => {
  const beside = async (props: Record<string, unknown>) => {
    const wrapper = await mountSuspended(EditorStatus, { props: { dirty: false, besideSave: true, ...props } })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }
  const word = (wrapper: Awaited<ReturnType<typeof beside>>) => wrapper.find('.editor-status__word').exists() ? wrapper.get('.editor-status__word').text() : null

  it('shows no save word, only the way to the details', async () => {
    for (const props of [{}, { dirty: true }, { saving: true }, { savedAt: Date.now() - 60_000 }, { neverSaved: true }]) {
      const wrapper = await beside(props)
      expect(word(wrapper)).toBeNull()
      expect(wrapper.find('.editor-status svg').exists()).toBe(true)
      expect(wrapper.get('.editor-status').attributes('aria-label')?.startsWith(en['editorStatus.details'])).toBe(true)
    }
  })

  it('keeps announcing the save through its own live region', async () => {
    const wrapper = await beside({ dirty: true })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.unsaved'])

    await wrapper.setProps({ dirty: false })
    expect(wrapper.get('.editor-status-sr').text()).toBe(en['editorStatus.detail.saved'])
  })

  it('names the older version, with the unsaved edits beside it', async () => {
    const wrapper = await beside({ dirty: true, behind: true })

    expect(word(wrapper)).toBe(en['editorStatus.word.behind'])
    expect(wrapper.get('.editor-status').attributes('data-state')).toBe('behind')
    expect(wrapper.get('.editor-status').attributes('data-tone')).toBe('amber')
  })

  it('names changes that are not live, also right after a save', async () => {
    const wrapper = await beside({ workingCopy: true, saving: true })
    expect(word(wrapper)).toBe(en['workingCopy.word.saved'])

    await wrapper.setProps({ saving: false })
    expect(word(wrapper)).toBe(en['workingCopy.word.saved'])
    expect(wrapper.get('.editor-status').attributes('data-tone')).toBe('neutral')
  })

  it('reserves no width for words it does not show', async () => {
    const wrapper = await beside({ steady: true })
    expect(wrapper.findAll('.editor-status__ghost')).toEqual([])
  })
})

