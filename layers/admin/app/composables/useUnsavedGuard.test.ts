import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const registered = vi.hoisted(() => ({ leave: [] as (() => unknown)[], update: [] as (() => unknown)[] }))

vi.mock('vue-router', () => ({
  onBeforeRouteLeave: (guard: () => unknown) => { registered.leave.push(guard) },
  onBeforeRouteUpdate: (guard: () => unknown) => { registered.update.push(guard) },
}))

type GuardModule = typeof import('./useUnsavedGuard')

let answer = true
let asked = 0

async function load(): Promise<GuardModule> {
  registered.leave.length = 0
  registered.update.length = 0
  vi.resetModules()
  return import('./useUnsavedGuard')
}

function leaveGuard(): () => unknown {
  const guard = registered.leave[0]
  if (!guard) throw new Error('no leave guard registered')
  return guard
}

beforeEach(() => {
  answer = true
  asked = 0
  vi.stubGlobal('onUnmounted', () => {})
  vi.stubGlobal('confirm', () => { asked++; return answer })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useUnsavedGuard', () => {
  it('stops counting the editor as unsaved once leaving it was granted, while it is still mounted', async () => {
    const { hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')
    expect(hasUnsavedChanges()).toBe(true)

    expect(leaveGuard()()).toBeUndefined()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('keeps counting the editor as unsaved when leaving it was refused or the route only updated', async () => {
    const { hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    answer = false
    expect(leaveGuard()()).toBe(false)
    expect(hasUnsavedChanges()).toBe(true)

    answer = true
    const update = registered.update[0]
    if (!update) throw new Error('no update guard registered')
    expect(update()).toBeUndefined()
    expect(hasUnsavedChanges()).toBe(true)
  })

  it('lets the navigation that follows a confirmed discard pass without asking again', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    expect(confirmDiscard('discard?')).toBe(true)
    expect(asked).toBe(1)

    expect(leaveGuard()()).toBeUndefined()
    expect(asked).toBe(1)
  })

  it('lets the next navigation pass without asking after allowDiscard, and only that one', async () => {
    const { allowDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    allowDiscard()
    expect(leaveGuard()()).toBeUndefined()
    expect(asked).toBe(0)

    answer = false
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(1)
  })

  it('consumes the bypass once, so a second navigation asks again', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    confirmDiscard('discard?')
    leaveGuard()()

    answer = false
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(2)
  })

  it('asks again on a second navigation even inside the old two second window', async () => {
    vi.useFakeTimers()
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    confirmDiscard('discard?')
    leaveGuard()()

    vi.advanceTimersByTime(100)
    answer = false
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(2)
  })

  it('expires an unused bypass, so a later navigation asks again', async () => {
    vi.useFakeTimers()
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    confirmDiscard('discard?')
    vi.advanceTimersByTime(2001)

    answer = false
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(2)
  })

  it('sets no bypass when the discard was cancelled', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')

    answer = false
    expect(confirmDiscard('discard?')).toBe(false)
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(2)
  })

  it('sets no bypass when nothing is dirty', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    let dirty = false
    useUnsavedGuard(() => dirty, () => 'discard?')

    expect(confirmDiscard('discard?')).toBe(true)
    expect(asked).toBe(0)

    dirty = true
    answer = false
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(1)
  })

  it('asks on a route update as it does on a leave', async () => {
    const { useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, () => 'discard?')
    const update = registered.update[0]
    if (!update) throw new Error('no update guard registered')

    answer = false
    expect(update()).toBe(false)
    expect(leaveGuard()()).toBe(false)
    expect(asked).toBe(2)
  })
})

describe('hasUnsavedChanges', () => {
  it('reports true while any registered form is dirty', async () => {
    const { hasUnsavedChanges, useUnsavedGuard } = await load()
    let dirty = false
    useUnsavedGuard(() => dirty, () => 'discard?')

    expect(hasUnsavedChanges()).toBe(false)
    dirty = true
    expect(hasUnsavedChanges()).toBe(true)
  })
})
