import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createToastStore } from './useToast'

describe('toast store', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the positional timeout of push and the shorthands', () => {
    const toasts = createToastStore()
    toasts.success('Saved', 1000)
    toasts.push('info', 'Copied', 2000)

    vi.advanceTimersByTime(1000)
    expect(toasts.items.map((t) => t.message)).toEqual(['Copied'])
    vi.advanceTimersByTime(1000)
    expect(toasts.items).toEqual([])
  })

  it('takes a toast without a timeout away after four seconds', () => {
    const toasts = createToastStore()
    toasts.push('info', 'Copied')

    vi.advanceTimersByTime(3999)
    expect(toasts.items).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(toasts.items).toEqual([])
  })

  it('pushes a warning toast through the shorthand and push', () => {
    const toasts = createToastStore()
    toasts.warning('Not allowed')
    toasts.push('warning', 'Also not allowed')

    expect(toasts.items.map((t) => [t.type, t.message])).toEqual([
      ['warning', 'Not allowed'],
      ['warning', 'Also not allowed'],
    ])
  })

  it('carries an action and runs it once, dismissing the toast', () => {
    const toasts = createToastStore()
    const run = vi.fn()
    const id = toasts.push('success', '3 items moved to the trash', { timeout: 8000, action: { label: 'Undo', run } })

    expect(toasts.items[0]?.action?.label).toBe('Undo')
    toasts.runAction(id)
    toasts.runAction(id)

    expect(run).toHaveBeenCalledTimes(1)
    expect(toasts.items).toEqual([])
  })

  it('stays open for an action that confirms itself, and says so for two seconds', async () => {
    const toasts = createToastStore()
    const run = vi.fn(() => Promise.resolve(null))
    const id = toasts.errorWithAction('Not saved', { label: 'Copy', done: 'Copied', run }, 0)

    toasts.runAction(id)
    await vi.advanceTimersByTimeAsync(1500)
    expect(toasts.items).toMatchObject([{ message: 'Not saved', confirmed: true }])
    toasts.runAction(id)
    await vi.advanceTimersByTimeAsync(1999)
    expect(toasts.items[0]?.confirmed).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(toasts.items).toMatchObject([{ message: 'Not saved', confirmed: false }])

    toasts.runAction(id)
    await vi.advanceTimersByTimeAsync(0)
    toasts.dismiss(id)
    expect(vi.getTimerCount()).toBe(0)
    expect(run).toHaveBeenCalledTimes(3)
  })

  it('shows what such an action answers in place of the message', async () => {
    const toasts = createToastStore()
    const id = toasts.warningWithAction(
      'Not saved',
      { label: 'Copy', done: 'Copied', run: () => Promise.resolve({ message: 'Not saved', lines: ['typed'] }) },
      0,
    )

    toasts.runAction(id)
    await vi.advanceTimersByTimeAsync(0)
    expect(toasts.items).toMatchObject([{ id, message: { message: 'Not saved', lines: ['typed'] } }])
    expect(toasts.items[0]?.confirmed).not.toBe(true)
  })

  it('pauses the timeout while held and resumes with the remaining time', () => {
    const toasts = createToastStore()
    const id = toasts.push('info', 'Moved', { timeout: 8000 })

    vi.advanceTimersByTime(5000)
    toasts.hold(id, 'hover')
    vi.advanceTimersByTime(20000)
    expect(toasts.items).toHaveLength(1)

    toasts.hold(id, 'focus')
    toasts.release(id, 'hover')
    vi.advanceTimersByTime(20000)
    expect(toasts.items).toHaveLength(1)

    toasts.release(id, 'focus')
    vi.advanceTimersByTime(2999)
    expect(toasts.items).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(toasts.items).toEqual([])
  })

  it('clears the pending timer when a toast is dismissed early', () => {
    const toasts = createToastStore()
    const id = toasts.info('Moved', 1000)
    toasts.dismiss(id)

    expect(vi.getTimerCount()).toBe(0)
  })

  it('evicts the oldest toast without an action when over the limit, never an action toast while another can go', () => {
    const toasts = createToastStore({ limit: 2 })
    toasts.push('success', 'Moved', { action: { label: 'Undo', run: () => {} } })
    toasts.info('First')
    toasts.info('Second')

    expect(toasts.items.map((t) => t.message)).toEqual(['Moved', 'Second'])
    expect(vi.getTimerCount()).toBe(2)
  })

  it('evicts the oldest action toast only when every toast carries an action', () => {
    const toasts = createToastStore({ limit: 2 })
    const action = { label: 'Undo', run: () => {} }
    toasts.push('success', 'One', { action })
    toasts.push('success', 'Two', { action })
    toasts.push('success', 'Three', { action })

    expect(toasts.items.map((t) => t.message)).toEqual(['Two', 'Three'])
  })

  it('never puts out a toast that stays, and does not count it towards the limit', () => {
    const toasts = createToastStore({ limit: 2 })
    const kept = { message: 'The restore did not start.', fix: 'Close another result and try again.' }
    toasts.warning(kept)
    toasts.errorWithAction('Not saved', { label: 'Copy', done: 'Copied', run: () => Promise.resolve(null) }, 0)
    for (const message of ['One', 'Two', 'Three', 'Four']) toasts.success(message)

    expect(toasts.items.map((t) => t.message)).toEqual([kept, 'Not saved', 'Three', 'Four'])
  })

  it('shows a new toast beside timed ones that each carry an action, and lets it go for the next', () => {
    const toasts = createToastStore({ limit: 2 })
    const action = { label: 'Undo', run: () => {} }
    toasts.push('success', 'One', { action })
    toasts.push('success', 'Two', { action })
    toasts.info('Three')
    expect(toasts.items.map((t) => t.message)).toEqual(['One', 'Two', 'Three'])

    toasts.info('Four')
    expect(toasts.items.map((t) => t.message)).toEqual(['One', 'Two', 'Four'])
    toasts.push('success', 'Five', { action })
    expect(toasts.items.map((t) => t.message)).toEqual(['Two', 'Five'])
  })

  it('clears every toast and every timer', () => {
    const toasts = createToastStore()
    toasts.info('One')
    toasts.push('success', 'Two', { timeout: 8000, action: { label: 'Undo', run: () => {} } })
    toasts.clear()

    expect(toasts.items).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('toast onClose', () => {
  it('hears every way a toast leaves, once', () => {
    const store = createToastStore({ limit: 1 })
    const closed: string[] = []
    const id = store.push('info', 'a', { timeout: 0, onClose: () => closed.push('a') })
    store.dismiss(id)
    store.dismiss(id)
    store.push('info', 'b', { onClose: () => closed.push('b') })
    store.push('info', 'c', { onClose: () => closed.push('c') })
    expect(closed).toEqual(['a', 'b'])
    store.clear()
    expect(closed).toEqual(['a', 'b', 'c'])
  })

  it.each(['error', 'warning', 'info', 'success'] as const)(
    'keeps a toast of the type %s that says what to do until it is closed, whatever time it was given',
    (type) => {
      vi.useFakeTimers()
      const toasts = createToastStore()
      toasts[type]({ message: 'The restore did not start.', fix: 'Close another result and try again.' })
      toasts[type]({ message: 'The move did not start.', fix: 'Try again in a minute.' }, 2000)
      vi.advanceTimersByTime(600_000)

      expect(toasts.items).toHaveLength(2)
      vi.useRealTimers()
    },
  )

  it('puts a toast that stays in the place of one that says the same', () => {
    const toasts = createToastStore()
    const refused = { message: 'The restore did not start.', fix: 'Close another result and try again.' }
    toasts.warning(refused)
    toasts.warning({ ...refused, message: 'The move did not start.' })
    const last = toasts.warning(refused)

    expect(toasts.items.map((toast) => toast.message)).toEqual([
      { ...refused, message: 'The move did not start.' },
      refused,
    ])
    expect(toasts.items.at(-1)?.id).toBe(last)

    toasts.clear()
    toasts.error('The result is not there any more.', 0)
    toasts.error('The result is not there any more.', 0)
    expect(toasts.items).toHaveLength(1)
  })

  it('keeps a toast that carries a folded text of the server until it is closed', () => {
    vi.useFakeTimers()
    const toasts = createToastStore()
    toasts.error({ message: 'Saving failed.', technical: [{ text: 'the store refuses every call', server: true }] })
    toasts.push('warning', { message: 'Not done.', technical: [{ text: 'refused', server: true }] }, 2000)
    vi.advanceTimersByTime(600_000)

    expect(toasts.items).toHaveLength(2)
    vi.useRealTimers()
  })
})
