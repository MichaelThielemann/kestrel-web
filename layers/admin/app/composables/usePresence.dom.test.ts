import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ApiRequestOptions } from '../actions/types'
import type { ApiRoute } from '../utils/capabilities'
import { PRESENCE_IDLE_MS, PRESENCE_TOUCH_MS } from './presenceActivity'
import { usePresence } from './usePresence'

interface Call {
  method: string
  path: string
  background: boolean
  keepalive: boolean
}

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

function harness(options: { verbs?: boolean; answer?: (call: Call) => Promise<unknown> } = {}) {
  const calls: Call[] = []
  const verbs = ref(options.verbs ?? true)
  const signingOut = ref(false)
  const answer = options.answer ?? (() => Promise.resolve({ present: ['Ada'] }))
  const api = <T>(route: ApiRoute, request: ApiRequestOptions = {}): Promise<T> => {
    const call = {
      method: route.method,
      path: route.path,
      background: request.background === true,
      keepalive: request.keepalive === true,
    }
    calls.push(call)
    return answer(call).then((value) => boundaryCast<T>(value, 'json'))
  }
  const capabilities = {
    hasVerb: (_collection: string, verb: string) => verbs.value && (verb === 'presence' || verb === 'leavePresence'),
    verbRoute: (collection: string, verb: string, params?: Record<string, string>): ApiRoute => ({
      method: verb === 'presence' ? 'POST' : 'DELETE',
      path: params?.id === undefined ? `/${collection}/presence` : `/${collection}/${params.id}/presence`,
    }),
  }
  return { calls, verbs, signingOut, api, capabilities }
}

async function mountProbe(setup: ReturnType<typeof harness>, id = 'p1') {
  let state: ReturnType<typeof usePresence> | undefined
  const root = ref<HTMLElement | null>(null)
  const Probe = defineComponent({
    setup() {
      state = usePresence({
        collection: 'pages',
        id,
        root,
        api: setup.api,
        capabilities: setup.capabilities,
        signingOut: () => setup.signingOut.value,
      })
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
    expect(touches(setup.calls)).toEqual([
      { method: 'POST', path: '/pages/p1/presence', background: true, keepalive: false },
    ])
    expect(state.present.value).toEqual(['Ada'])
    await vi.advanceTimersByTimeAsync(PRESENCE_TOUCH_MS - 1)
    expect(touches(setup.calls)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(touches(setup.calls)).toHaveLength(2)
    wrapper.unmount()
  })

  it('stops touching and forgets the names five minutes after the last input or click, and touches at once on the next', async () => {
    vi.useFakeTimers()
    expect(PRESENCE_IDLE_MS).toBe(5 * 60_000)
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
    const setup = harness({
      answer: () => Promise.reject(new ApiError(401, 'Not signed in', 'UNAUTHENTICATED', false)),
    })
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

  it.each([403, 404])(
    'stops for good after a %i, such as lost write access or a presence route the server does not serve',
    async (status) => {
      vi.useFakeTimers()
      let call = 0
      const setup = harness({
        answer: () =>
          call++ === 0
            ? Promise.resolve({ present: ['Ada'] })
            : Promise.reject(new ApiError(status, 'Refused', 'REFUSED', true)),
      })
      const { wrapper, state } = await mountProbe(setup)
      await vi.advanceTimersByTimeAsync(0)
      expect(state.present.value).toEqual(['Ada'])
      await vi.advanceTimersByTimeAsync(PRESENCE_TOUCH_MS)
      expect(state.present.value).toEqual([])
      await vi.advanceTimersByTimeAsync(4 * PRESENCE_TOUCH_MS)
      wrapper.find('input').element.dispatchEvent(new Event('input', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(0)
      wrapper.unmount()
      expect(setup.calls).toHaveLength(2)
    },
  )

  it('does not touch on an input while the tab is hidden after the editor went idle, and touches once it shows', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(PRESENCE_IDLE_MS + PRESENCE_TOUCH_MS)
    const idle = touches(setup.calls).length
    setHidden(true)
    wrapper.find('input').element.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(2 * PRESENCE_TOUCH_MS)
    expect(touches(setup.calls)).toHaveLength(idle)
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(touches(setup.calls)).toHaveLength(idle + 1)
    wrapper.unmount()
  })

  it('keeps touching after a failure that may pass, such as a lost connection', async () => {
    vi.useFakeTimers()
    let call = 0
    const setup = harness({
      answer: () =>
        call++ === 0
          ? Promise.reject(new ApiError(0, 'Request failed', 'HTTP', true))
          : Promise.resolve({ present: ['Ada'] }),
    })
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
    expect(setup.calls.at(-1)).toEqual({
      method: 'DELETE',
      path: '/pages/p1/presence',
      background: true,
      keepalive: false,
    })
    await vi.advanceTimersByTimeAsync(4 * PRESENCE_TOUCH_MS)
    expect(touches(setup.calls)).toHaveLength(1)
  })

  it('leaves the record with a request that outlives the page when the tab closes, and only once', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event('pagehide'))
    expect(setup.calls.at(-1)).toEqual({
      method: 'DELETE',
      path: '/pages/p1/presence',
      background: true,
      keepalive: true,
    })
    await vi.advanceTimersByTimeAsync(2 * PRESENCE_TOUCH_MS)
    wrapper.unmount()
    expect(setup.calls.filter((call) => call.method === 'DELETE')).toHaveLength(1)
    expect(touches(setup.calls)).toHaveLength(1)
  })

  it('sends nothing more once a sign-out is under way, which leaves every record itself', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const { wrapper } = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    setup.signingOut.value = true
    await vi.advanceTimersByTimeAsync(2 * PRESENCE_TOUCH_MS)
    window.dispatchEvent(new Event('pagehide'))
    wrapper.unmount()
    expect(setup.calls).toEqual([{ method: 'POST', path: '/pages/p1/presence', background: true, keepalive: false }])
  })

  it('waits with the first touch until a leave of the same record still under way has arrived', async () => {
    vi.useFakeTimers()
    let leaveArrived: () => void = () => undefined
    const setup = harness({
      answer: (call) =>
        call.method === 'DELETE'
          ? new Promise((resolve) => {
              leaveArrived = () => resolve({ ok: true })
            })
          : Promise.resolve({ present: [] }),
    })
    const first = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    first.wrapper.unmount()
    const second = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    expect(setup.calls.map((call) => call.method)).toEqual(['POST', 'DELETE'])

    leaveArrived()
    await vi.advanceTimersByTimeAsync(0)
    expect(setup.calls.map((call) => call.method)).toEqual(['POST', 'DELETE', 'POST'])
    second.wrapper.unmount()
    leaveArrived()
    await vi.advanceTimersByTimeAsync(0)
  })

  it('sends no leave when the old editor goes after a new one of the same record has mounted, as on a language switch', async () => {
    vi.useFakeTimers()
    const setup = harness()
    const first = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    const second = await mountProbe(setup)
    await vi.advanceTimersByTimeAsync(0)
    first.wrapper.unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(setup.calls.map((call) => call.method)).toEqual(['POST', 'POST'])
    expect(second.state.present.value).toEqual(['Ada'])

    second.wrapper.unmount()
    expect(setup.calls.map((call) => call.method)).toEqual(['POST', 'POST', 'DELETE'])
  })

  it('touches a single collection by its name alone', async () => {
    vi.useFakeTimers()
    const setup = harness()
    let state: ReturnType<typeof usePresence> | undefined
    const root = ref<HTMLElement | null>(null)
    const Probe = defineComponent({
      setup() {
        state = usePresence({
          collection: 'footer',
          root,
          api: setup.api,
          capabilities: setup.capabilities,
          signingOut: () => false,
        })
        return () => h('section', { ref: root })
      },
    })
    const wrapper = await mountSuspended(Probe, { attachTo: document.body })
    await vi.advanceTimersByTimeAsync(0)
    expect(state?.present.value).toEqual(['Ada'])
    wrapper.unmount()
    expect(setup.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'POST /footer/presence',
      'DELETE /footer/presence',
    ])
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
