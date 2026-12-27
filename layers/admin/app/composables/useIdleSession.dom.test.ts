import { computed, defineComponent, h, reactive } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { SessionTimes } from '../utils/idle-session'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useIdleSession, useIdleSessionEnded } from './useIdleSession'
import { idleMinutesReached, useIdleLimit } from './useIdleLimit'
import { useUnsavedGuard } from './useUnsavedGuard'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const { schema, calls, answers, config } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { sessionTimes: { method: 'GET', path: '/me/session' } },
  }
  const calls: { path: string; background: boolean }[] = []
  const answers: { next: () => Promise<unknown> } = { next: () => Promise.resolve(null) }
  const config = { activity: 'interaction' }
  return { schema, calls, answers, config }
})

const liveSchema = reactive(schema)

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => liveSchema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { path: string }, options?: { background?: boolean }) => {
  calls.push({ path: route.path, background: options?.background === true })
  return answers.next()
})

mockNuxtImport('useRuntimeConfig', () => () => ({
  public: { kestrelSessionActivity: config.activity },
  app: { baseURL: '/' },
}))

const CAPABILITIES = schema.capabilities

function times(idleRemainingSeconds: number | null, idleTimeoutSeconds: number | null = 900): SessionTimes {
  return { remainingSeconds: 80_000, idleTimeoutSeconds, idleRemainingSeconds }
}

function answering(...list: unknown[]): void {
  let call = 0
  answers.next = () => {
    const next = list[Math.min(call++, list.length - 1)]
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  }
}

const ENDED = new ApiError(401, 'not authenticated', 'UNAUTHENTICATED')

async function mountProbe(options: { dirty?: boolean } = {}) {
  let idle: ReturnType<typeof useIdleSession> | undefined
  const Probe = defineComponent({
    setup() {
      if (options.dirty)
        useUnsavedGuard(
          () => true,
          () => ({ title: 'Discard?', text: '', confirm: 'Discard' }),
        )
      idle = useIdleSession()
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  if (!idle) throw new Error('expected useIdleSession to run during setup')
  return { wrapper, idle }
}

describe('useIdleSession', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    calls.splice(0)
    liveSchema.capabilities = CAPABILITIES
    config.activity = 'interaction'
    vi.useRealTimers()
  })

  it('sends nothing and never warns when the preset routes no session times', async () => {
    liveSchema.capabilities = {}
    const { wrapper, idle } = await mountProbe()
    document.dispatchEvent(new Event('keydown'))
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(calls).toEqual([])
    expect(idle.noticeOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('stays quiet when the backend answers no idle limit', async () => {
    answering(times(null, null))
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(calls).toHaveLength(1)
    expect(idle.state.value).toBe('active')
    wrapper.unmount()
  })

  it('reads the times on mount, checks them in the background two minutes before the limit, and then warns with a countdown', async () => {
    answering(times(900), times(120))
    const delays = spyOnTimer('setInterval')
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toEqual([{ path: '/me/session', background: false }])
    await vi.advanceTimersByTimeAsync(779_000)
    expect(idle.noticeOpen.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(calls[1]).toEqual({ path: '/me/session', background: true })
    expect(idle.state.value).toBe('warning')
    expect(delays()).toContain(1000)
    expect(idle.noticeOpen.value).toBe(true)
    expect(idle.secondsLeft.value).toBe(120)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(idle.secondsLeft.value).toBe(90)
    wrapper.unmount()
  })

  it('moves the warning on when another tab kept the session alive', async () => {
    answering(times(900), times(700))
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(780_000)
    expect(calls).toHaveLength(2)
    expect(idle.state.value).toBe('active')
    expect(idle.noticeOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('extends with an ordinary request and closes the warning', async () => {
    answering(times(900), times(120), times(900))
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(780_000)
    expect(idle.state.value).toBe('warning')
    await idle.extend()
    expect(calls[2]).toEqual({ path: '/me/session', background: false })
    expect(idle.state.value).toBe('active')
    expect(idle.noticeOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('keeps the countdown running when extending fails, names the failure, and clears it with the next answer', async () => {
    const failure = new ApiError(503, 'unavailable', 'INTERNAL')
    answering(times(900), times(120), failure, times(900))
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(780_000)
    expect(idle.extendFailure.value).toBeNull()
    await idle.extend()
    expect(idle.state.value).toBe('warning')
    expect(idle.noticeOpen.value).toBe(true)
    expect(idle.extendFailure.value?.error).toBe(failure)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(idle.secondsLeft.value).toBe(90)
    await idle.extend()
    expect(idle.extendFailure.value).toBeNull()
    expect(idle.state.value).toBe('active')
    wrapper.unmount()
  })

  it('takes an answer of the wrong shape for a failed extension, without an error to name', async () => {
    answering(times(900), times(120), { unexpected: true })
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(780_000)
    await idle.extend()
    expect(idle.state.value).toBe('warning')
    expect(idle.extendFailure.value).toEqual({ error: undefined })
    wrapper.unmount()
  })

  it('keeps the idle limit where a 401 on any request can read it, and drops it with the component', async () => {
    answering(times(900))
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    const limit = useIdleLimit()
    expect(limit.value?.minutes).toBe(15)
    expect(idleMinutesReached(limit.value, Date.now())).toBeUndefined()
    expect(idleMinutesReached(limit.value, Date.now() + 900_000)).toBe(15)
    wrapper.unmount()
    expect(limit.value).toBeNull()
  })

  it('names no idle limit when the fixed session length ends first', async () => {
    answering({ remainingSeconds: 900, idleTimeoutSeconds: 900, idleRemainingSeconds: 900 })
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    expect(useIdleLimit().value).toBeNull()
    wrapper.unmount()
  })

  it('signals human input at most once a minute, and not while the warning is open', async () => {
    answering(times(900))
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    document.dispatchEvent(new Event('pointermove'))
    await vi.advanceTimersByTimeAsync(30_000)
    document.dispatchEvent(new Event('keydown'))
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(30_000)
    document.dispatchEvent(new Event('focusin'))
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toEqual([
      { path: '/me/session', background: false },
      { path: '/me/session', background: false },
    ])
    wrapper.unmount()
  })

  it('counts no human input when the activity setting is requests', async () => {
    config.activity = 'requests'
    answering(times(900))
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(61_000)
    document.dispatchEvent(new Event('keydown'))
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toHaveLength(1)
    wrapper.unmount()
  })

  it('ends in expired with the notice open when the limit passed while an editor holds unsaved changes', async () => {
    answering(times(900), times(120), ENDED)
    const { wrapper, idle } = await mountProbe({ dirty: true })
    await vi.advanceTimersByTimeAsync(900_000)
    expect(calls.map((call) => call.background)).toEqual([false, true, true])
    expect(idle.state.value).toBe('expired')
    expect(idle.noticeOpen.value).toBe(true)
    idle.dismiss()
    expect(idle.noticeOpen.value).toBe(false)
    expect(idle.state.value).toBe('expired')
    expect(useIdleSessionEnded().value).toBe(true)
    wrapper.unmount()
    expect(useIdleSessionEnded().value).toBe(false)
  })

  it('leaves the ended session to the sign-in redirect without opening the notice when nothing is unsaved', async () => {
    answering(times(900), times(120), ENDED)
    const { wrapper, idle } = await mountProbe()
    await vi.advanceTimersByTimeAsync(900_000)
    expect(idle.state.value).toBe('expired')
    expect(idle.noticeOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('follows the session again once a check after signing in elsewhere finds it alive', async () => {
    answering(times(900), times(120), ENDED, times(900))
    const { wrapper, idle } = await mountProbe({ dirty: true })
    await vi.advanceTimersByTimeAsync(900_000)
    expect(idle.state.value).toBe('expired')
    idle.dismiss()
    expect(useIdleSessionEnded().value).toBe(true)
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(calls.at(-1)).toEqual({ path: '/me/session', background: true })
    expect(idle.state.value).toBe('active')
    expect(useIdleSessionEnded().value).toBe(false)
    expect(idle.noticeOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('runs no timer and sends nothing after it unmounts', async () => {
    answering(times(900))
    const { wrapper } = await mountProbe()
    await vi.advanceTimersByTimeAsync(0)
    wrapper.unmount()
    document.dispatchEvent(new Event('keydown'))
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(calls).toHaveLength(1)
  })
})
