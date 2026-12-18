import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ApiRequestOptions } from '../actions/types'
import type { ApiRoute } from '../utils/capabilities'
import { PRESENCE_IDLE_MS, PRESENCE_TOUCH_MS, usePresence } from './usePresence'

interface Call { method: string, path: string, background: boolean }

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

function harness(options: { verbs?: boolean, answer?: (call: Call) => Promise<unknown> } = {}) {
  const calls: Call[] = []
  const verbs = ref(options.verbs ?? true)
  const answer = options.answer ?? (() => Promise.resolve({ present: ['Ada'] }))
  const api = <T>(route: ApiRoute, request: ApiRequestOptions = {}): Promise<T> => {
    const call = { method: route.method, path: route.path, background: request.background === true }
    calls.push(call)
    return answer(call).then((value) => boundaryCast<T>(value, 'json'))
  }
  const capabilities = {
    hasVerb: (_collection: string, verb: string) => verbs.value && (verb === 'presence' || verb === 'leavePresence'),
    verbRoute: (collection: string, verb: string, params?: Record<string, string>): ApiRoute => ({
      method: verb === 'presence' ? 'POST' : 'DELETE',
      path: `/${collection}/${params?.id ?? ''}/presence`,
    }),
  }
  return { calls, verbs, api, capabilities }
}

async function mountProbe(setup: ReturnType<typeof harness>, id = 'p1') {
  let state: ReturnType<typeof usePresence> | undefined
  const root = ref<HTMLElement | null>(null)
  const Probe = defineComponent({
    setup() {
      state = usePresence({ collection: 'pages', id, root, api: setup.api, capabilities: setup.capabilities })
      return () => h('section', { ref: root }, [h('input', { 'data-field': '' })])
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  if (!state) throw new Error('expected usePresence to run during setup')
  return { wrapper, state }
}

function touches(calls: Call[]): Call[] {
  return calls.filter((call) => call.method === 'POST')
}

describe('usePresence', () => {
  afterEach(() => {
    setHidden(false)
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('touches the record on opening and every 30 seconds in the background, and keeps the names it answers', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper, state } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    expect(touches(setup.calls)).toEqual([{ method: 'POST', path: '/pages/p1/presence', background: true }])
    expect(state.present.value).toEqual(['Ada'])
    await vi.advanceTimersByTimeAsync(PRESENCE_TOUCH_MS - 1)
    expect(touches(setup.calls)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(touches(setup.calls)).toHaveLength(2)
    wrapper.unmount()
  })

  it('stops touching and forgets the names five minutes after the last input or click, and touches at once on the next', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper, state } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(PRESENCE_IDLE_MS)
    const sent = touches(setup.calls).length
    expect(sent).toBe(PRESENCE_IDLE_MS / PRESENCE_TOUCH_MS)
    expect(state.present.value).toEqual([])
    await vi.advanceTimersByTimeAsync(PRESENCE_IDLE_MS)
    expect(touches(setup.calls)).toHaveLength(sent)

    wrapper.find('input').element.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(0)
    expect(touches(setup.calls)).toHaveLength(sent + 1)
    expect(state.present.value).toEqual(['Ada'])
    wrapper.unmount()
  })

  it('counts a click in the editor as activity that keeps the touches going', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(PRESENCE_IDLE_MS - PRESENCE_TOUCH_MS)
    wrapper.find('input').element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    const before = touches(setup.calls).length
    await vi.advanceTimersByTimeAsync(PRESENCE_IDLE_MS - PRESENCE_TOUCH_MS)
    expect(touches(setup.calls).length - before).toBe((PRESENCE_IDLE_MS - PRESENCE_TOUCH_MS) / PRESENCE_TOUCH_MS)
    wrapper.unmount()
  })

  it('sends nothing while the tab is hidden and touches again when it shows', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    setHidden(true)
    await vi.advanceTimersByTimeAsync(4 * PRESENCE_TOUCH_MS)
    expect(touches(setup.calls)).toHaveLength(1)
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(touches(setup.calls)).toHaveLength(2)
    wrapper.unmount()
  })

  it('stops for good after a 401 and leaves nothing behind', async () => {
    vi.useFakeTimers()
    const setup = harness({ answer: () => Promise.reject(new ApiError(401, 'Not signed in', 'UNAUTHENTICATED', false)) })
    const { wrapper, state } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(4 * PRESENCE_TOUCH_MS)
    wrapper.find('input').element.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(0)
    expect(setup.calls).toHaveLength(1)
    expect(state.present.value).toEqual([])
    wrapper.unmount()
    expect(setup.calls).toHaveLength(1)
  })

  it('keeps touching after a failure that may pass, such as a lost connection', async () => {
    vi.useFakeTimers()
    let call = 0
    const setup = harness({ answer: () => (call++ === 0 ? Promise.reject(new ApiError(0, 'Request failed', 'HTTP', true)) : Promise.resolve({ present: ['Ada'] })) })
    const { wrapper, state } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(PRESENCE_TOUCH_MS)
    expect(touches(setup.calls)).toHaveLength(2)
    expect(state.present.value).toEqual(['Ada'])
    wrapper.unmount()
  })

  it('leaves the record in the background when the editor closes', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    wrapper.unmount()
    expect(setup.calls.at(-1)).toEqual({ method: 'DELETE', path: '/pages/p1/presence', background: true })
    await vi.advanceTimersByTimeAsync(4 * PRESENCE_TOUCH_MS)
    expect(touches(setup.calls)).toHaveLength(1)
  })

  it('sends nothing without the presence verbs, nor for a record not created yet', async () => {
    vi.useFakeTimers()
    const off = harness({ verbs: false })
    const first = await mountProbe(off)
    await vi.advanceTimersByTimeAsync(2 * PRESENCE_TOUCH_MS)
    first.wrapper.unmount()
    expect(off.calls).toEqual([])
    expect(first.state.present.value).toEqual([])

    const fresh = harness()
    const second = await mountProbe(fresh, 'new')
    await vi.advanceTimersByTimeAsync(2 * PRESENCE_TOUCH_MS)
    second.wrapper.unmount()
    expect(fresh.calls).toEqual([])
  })

  it('starts once the verbs arrive with the schema', async () => {
    vi.useFakeTimers()
    const setup = harness({ verbs: false })
    const { wrapper, state } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    setup.verbs.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(touches(setup.calls)).toHaveLength(1)
    expect(state.present.value).toEqual(['Ada'])
    wrapper.unmount()
  })
})
