import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ApiRequestOptions } from '../actions/types'
import type { ApiRoute } from '../utils/capabilities'
import { PRESENCE_PEEK_BATCH } from '#kestrel-core/app/utils/presence-peek'
import { PRESENCE_IDLE_MS, PRESENCE_TOUCH_MS } from './presenceActivity'
import { useAccountEpoch } from './useAccountReset'
import { usePresenceMarks, type PresenceTarget } from './usePresenceMarks'

interface Call {
  path: string
  background: boolean
  ids: string | undefined
}

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

function answerAll(call: Call): Promise<unknown> {
  const ids = call.ids === undefined ? [''] : call.ids.split(',')
  return Promise.resolve({ present: Object.fromEntries(ids.map((id) => [id, [`Ada ${id}`]])) })
}

function harness(options: { allowed?: string[]; answer?: (call: Call) => Promise<unknown> } = {}) {
  const calls: Call[] = []
  const signingOut = ref(false)
  const answer = options.answer ?? answerAll
  const api = <T>(route: ApiRoute, request: ApiRequestOptions = {}): Promise<T> => {
    const ids: unknown = request.query?.ids
    const call = {
      path: route.path,
      background: request.background === true,
      ids: typeof ids === 'string' ? ids : undefined,
    }
    calls.push(call)
    return answer(call).then((value) => boundaryCast<T>(value, 'json'))
  }
  const allowed = options.allowed ?? ['pages', 'news', 'settings']
  const capabilities = {
    hasVerb: (collection: string, verb: string) => verb === 'peekPresence' && allowed.includes(collection),
    verbRoute: (collection: string): ApiRoute => ({ method: 'GET', path: `/admin/${collection}/presence` }),
  }
  return { calls, signingOut, api, capabilities }
}

async function mountProbe(setup: ReturnType<typeof harness>, targets: () => PresenceTarget[]) {
  let marks: ReturnType<typeof usePresenceMarks> | undefined
  const Probe = defineComponent({
    setup() {
      marks = usePresenceMarks(targets, {
        api: setup.api,
        capabilities: setup.capabilities,
        signingOut: () => setup.signingOut.value,
      })
      return () => h('section')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  await flushPromises()
  if (!marks) throw new Error('expected usePresenceMarks to run during setup')
  return { wrapper, marks }
}

async function tick(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

const SETTLE = 250

describe('usePresenceMarks', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    setHidden(false)
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('asks for the rows shown in the background and names who is there', async () => {
    const setup = harness()
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1', 'p2'] }])
    expect(setup.calls).toEqual([{ path: '/admin/pages/presence', background: true, ids: 'p1,p2' }])
    expect(marks.enabled('pages')).toBe(true)
    expect(marks.of('pages', 'p1')).toEqual(['Ada p1'])
    expect(marks.of('pages', 'p3')).toEqual([])
    expect(marks.countOpen('pages', ['p1', 'p2', 'p3', 'p4'])).toEqual({ seen: 2, unasked: 2 })
    expect(setup.calls).toHaveLength(1)
    wrapper.unmount()
  })

  it('asks for a single document without ids and keeps it under the empty id', async () => {
    const setup = harness()
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'settings' }])
    expect(setup.calls).toEqual([{ path: '/admin/settings/presence', background: true, ids: undefined }])
    expect(marks.of('settings')).toEqual(['Ada '])
    wrapper.unmount()
  })

  it('asks no collection the account may not peek at', async () => {
    const setup = harness({ allowed: ['news'] })
    const { marks, wrapper } = await mountProbe(setup, () => [
      { collection: 'pages', ids: ['p1'] },
      { collection: 'news', ids: ['n1'] },
    ])
    expect(setup.calls.map((call) => call.path)).toEqual(['/admin/news/presence'])
    expect(marks.enabled('pages')).toBe(false)
    expect(marks.countOpen('pages', ['p1'])).toBeUndefined()
    wrapper.unmount()
  })

  it('splits many rows into batches', async () => {
    const setup = harness()
    const ids = Array.from({ length: 2 * PRESENCE_PEEK_BATCH + 1 }, (_, i) => `p${String(i)}`)
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids }])
    expect(setup.calls.map((call) => call.ids?.split(',').length)).toEqual([
      PRESENCE_PEEK_BATCH,
      PRESENCE_PEEK_BATCH,
      1,
    ])
    expect(marks.of('pages', ids.at(-1))).toEqual([`Ada ${ids.at(-1) ?? ''}`])
    wrapper.unmount()
  })

  it('leaves out an id the step cannot be asked for', async () => {
    const setup = harness()
    const { wrapper } = await mountProbe(setup, () => [
      { collection: 'pages', ids: ['a,b', 'x'.repeat(201), 'new', 'p1', 'p1'] },
    ])
    expect(setup.calls.map((call) => call.ids)).toEqual(['p1'])
    wrapper.unmount()
  })

  it('asks again every 30 seconds', async () => {
    const setup = harness()
    const { wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    await tick(PRESENCE_TOUCH_MS)
    await tick(PRESENCE_TOUCH_MS)
    expect(setup.calls).toHaveLength(3)
    wrapper.unmount()
    await tick(PRESENCE_TOUCH_MS)
    expect(setup.calls).toHaveLength(3)
  })

  it('stops while the tab is hidden, forgets the names and asks at once on return', async () => {
    const setup = harness()
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    setHidden(true)
    expect(marks.of('pages', 'p1')).toEqual([])
    await tick(3 * PRESENCE_TOUCH_MS)
    expect(setup.calls).toHaveLength(1)
    setHidden(false)
    await tick(SETTLE)
    expect(setup.calls).toHaveLength(2)
    expect(marks.of('pages', 'p1')).toEqual(['Ada p1'])
    wrapper.unmount()
  })

  it('stops after five minutes without input, forgets the names and asks at once on the next input', async () => {
    const setup = harness()
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    await tick(PRESENCE_IDLE_MS + PRESENCE_TOUCH_MS)
    expect(marks.of('pages', 'p1')).toEqual([])
    const sent = setup.calls.length
    await tick(5 * PRESENCE_TOUCH_MS)
    expect(setup.calls).toHaveLength(sent)
    document.body.dispatchEvent(new Event('pointerdown'))
    await tick(SETTLE)
    expect(setup.calls).toHaveLength(sent + 1)
    wrapper.unmount()
  })

  it('drops an answer for rows that are no longer shown', async () => {
    const held: ((value: unknown) => void)[] = []
    const setup = harness({
      answer: (call) =>
        call.ids === 'p1'
          ? new Promise((resolve) => {
              held.push(resolve)
            })
          : answerAll(call),
    })
    const ids = ref(['p1'])
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ids.value }])
    ids.value = ['p2']
    await tick(SETTLE)
    held[0]?.({ present: { p1: ['Late'], p2: ['Late'] } })
    await flushPromises()
    expect(marks.of('pages', 'p1')).toEqual([])
    expect(marks.of('pages', 'p2')).toEqual(['Ada p2'])
    wrapper.unmount()
  })

  it('removes the marks of a collection whose request fails and keeps asking', async () => {
    let fail = false
    const setup = harness({
      answer: (call) =>
        fail && call.path === '/admin/pages/presence' ? Promise.reject(new ApiError(503, '', 'x')) : answerAll(call),
    })
    const { marks, wrapper } = await mountProbe(setup, () => [
      { collection: 'pages', ids: ['p1'] },
      { collection: 'news', ids: ['n1'] },
    ])
    fail = true
    await tick(PRESENCE_TOUCH_MS)
    expect(marks.of('pages', 'p1')).toEqual([])
    expect(marks.of('news', 'n1')).toEqual(['Ada n1'])
    fail = false
    await tick(PRESENCE_TOUCH_MS)
    expect(marks.of('pages', 'p1')).toEqual(['Ada p1'])
    wrapper.unmount()
  })

  it('stops for good after a refusal that will not change', async () => {
    const setup = harness({ answer: () => Promise.reject(new ApiError(403, '', 'x')) })
    const { wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    await tick(3 * PRESENCE_TOUCH_MS)
    expect(setup.calls).toHaveLength(1)
    wrapper.unmount()
  })

  it('asks nothing while a sign-out is under way', async () => {
    const setup = harness()
    setup.signingOut.value = true
    const { wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    await tick(2 * PRESENCE_TOUCH_MS)
    expect(setup.calls).toEqual([])
    wrapper.unmount()
  })

  it('drops a name 90 seconds after the answer that brought it, also when no later answer arrives', async () => {
    let hang = false
    const setup = harness({ answer: (call) => (hang ? new Promise(() => {}) : answerAll(call)) })
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    hang = true
    await tick(89_000)
    expect(marks.of('pages', 'p1')).toEqual(['Ada p1'])
    await tick(1_000)
    expect(marks.of('pages', 'p1')).toEqual([])
    wrapper.unmount()
  })

  it('forgets the names of rows that are gone, so that they do not come back with the rows', async () => {
    let hang = false
    const setup = harness({ answer: (call) => (hang ? new Promise(() => {}) : answerAll(call)) })
    const ids = ref(['p1'])
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ids.value }])
    ids.value = []
    await tick(SETTLE)
    expect(marks.of('pages', 'p1')).toEqual([])
    hang = true
    ids.value = ['p1']
    await tick(SETTLE)
    expect(marks.of('pages', 'p1')).toEqual([])
    wrapper.unmount()
  })

  it('forgets the names when a sign-out starts and asks again when it falls back', async () => {
    const setup = harness()
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    setup.signingOut.value = true
    await flushPromises()
    expect(marks.of('pages', 'p1')).toEqual([])
    await tick(2 * PRESENCE_TOUCH_MS)
    expect(setup.calls).toHaveLength(1)
    setup.signingOut.value = false
    await tick(SETTLE)
    expect(setup.calls).toHaveLength(2)
    expect(marks.of('pages', 'p1')).toEqual(['Ada p1'])
    wrapper.unmount()
  })

  it('forgets the names at once when the page is reset for another account', async () => {
    let hang = false
    const setup = harness({ answer: (call) => (hang ? new Promise(() => {}) : answerAll(call)) })
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    hang = true
    useAccountEpoch().value++
    await flushPromises()
    expect(marks.of('pages', 'p1')).toEqual([])
    wrapper.unmount()
  })

  it('asks once for rows that change in quick succession, and only for the new ones', async () => {
    const setup = harness()
    const ids = ref(['p1'])
    const { marks, wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ids.value }])
    for (const next of ['p2', 'p3', 'p4', 'p5']) {
      ids.value = [...ids.value, next]
      await tick(100)
    }
    await tick(SETTLE)
    expect(setup.calls.map((call) => call.ids)).toEqual(['p1', 'p2,p3,p4,p5'])
    expect(marks.of('pages', 'p1')).toEqual(['Ada p1'])
    expect(marks.of('pages', 'p5')).toEqual(['Ada p5'])
    wrapper.unmount()
  })

  it('asks once after the tab is left and shown several times in a row', async () => {
    const setup = harness()
    const { wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ['p1'] }])
    for (let i = 0; i < 5; i++) {
      setHidden(true)
      await tick(50)
      setHidden(false)
      await tick(50)
    }
    await tick(SETTLE)
    expect(setup.calls).toHaveLength(2)
    wrapper.unmount()
  })

  it('goes on with the other collections after one of them is refused', async () => {
    const setup = harness({
      answer: (call) =>
        call.path === '/admin/pages/presence' ? Promise.reject(new ApiError(403, '', 'x')) : answerAll(call),
    })
    const { marks, wrapper } = await mountProbe(setup, () => [
      { collection: 'pages', ids: ['p1'] },
      { collection: 'news', ids: ['n1'] },
    ])
    await tick(PRESENCE_TOUCH_MS)
    expect(setup.calls.map((call) => call.path.split('/').at(-2))).toEqual(['pages', 'news', 'news'])
    expect(marks.of('news', 'n1')).toEqual(['Ada n1'])
    wrapper.unmount()
  })

  it('does not ask a slow server again for the rows it is already asking about, until the next round', async () => {
    const setup = harness({ answer: () => new Promise(() => {}) })
    const ids = ref(['p1'])
    const { wrapper } = await mountProbe(setup, () => [{ collection: 'pages', ids: ids.value }])
    ids.value = ['p1', 'p2']
    await tick(SETTLE)
    expect(setup.calls.map((call) => call.ids)).toEqual(['p1', 'p2'])
    await tick(PRESENCE_TOUCH_MS)
    expect(setup.calls.map((call) => call.ids)).toEqual(['p1', 'p2', 'p1,p2'])
    wrapper.unmount()
  })
})
