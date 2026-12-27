import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccountChange } from '../composables/useAccountChange'
import { beforeAccountLeave, type LeaveItem } from '../utils/account-state'
import AccountChangeDialog from './AccountChangeDialog.vue'

const stops: (() => void)[] = []
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)

async function shown(items: LeaveItem[]) {
  const wrapper = await mountSuspended(AccountChangeDialog, { attachTo: document.body })
  stops.push(() => wrapper.unmount())
  useAccountChange().pending.value = { name: 'editor', previous: 'admin', items, open: true }
  await flushPromises()
}

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))

afterEach(async () => {
  useAccountChange().clear()
  await flushPromises()
  stops.splice(0).forEach((stop) => stop())
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('AccountChangeDialog', () => {
  it('quotes the account and says that nothing more is saved, as its description', async () => {
    await shown([])

    const dialog = q('[role="dialog"]')
    const description = document.getElementById(dialog?.getAttribute('aria-describedby') ?? '')
    expect(description?.textContent).toContain('“editor”')
    expect(description?.textContent).toContain('Nothing more is saved')
    expect(description?.textContent).not.toContain('lost')
  })

  it('keeps reloading the plain main action while nothing is lost', async () => {
    await shown([{ kind: 'kept', what: 'Page' }])

    expect(q('[data-test="account-reload"]')?.textContent?.trim()).toBe('Reload')
    expect(q('[data-test="account-reload"]')?.className).toContain('--primary')
  })

  it('names the loss on the button and makes copying the stronger action', async () => {
    await shown([{ kind: 'lost', what: 'photo.jpg', text: 'typed' }])

    expect(q('[data-test="account-reload"]')?.textContent?.trim()).toBe('Discard and reload')
    expect(q('[data-test="account-reload"]')?.className).toContain('--danger')
    expect(q('[data-test="account-copy"]')?.className).toContain('--primary')
  })

  it('ignores a click that was already on its way when it opened', async () => {
    await shown([])

    q('[data-test="account-later"]')?.click()
    expect(useAccountChange().pending.value?.open).toBe(true)

    await vi.advanceTimersByTimeAsync(600)
    q('[data-test="account-later"]')?.click()
    expect(useAccountChange().pending.value?.open).toBe(false)
  })

  it('gives the focus back to the control used before it opened', async () => {
    const button = document.body.appendChild(document.createElement('button'))
    const wrapper = await mountSuspended(AccountChangeDialog, { attachTo: document.body })
    stops.push(() => wrapper.unmount())
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    const focused = vi.spyOn(button, 'focus')
    useAccountChange().pending.value = { name: 'editor', previous: 'admin', items: [], open: true }
    await flushPromises()

    await vi.advanceTimersByTimeAsync(600)
    q('[data-test="account-later"]')?.click()

    await vi.waitFor(() => expect(focused).toHaveBeenCalled(), { timeout: 1000 })
  })

  it('gives the date of the older local backup and what each choice destroys', async () => {
    await shown([
      {
        kind: 'older-draft',
        what: 'Page',
        text: 'new',
        savedAt: Date.UTC(2026, 0, 5, 12),
        replace: () => Promise.resolve(),
      },
    ])

    const text = q('[data-test="account-older"]')?.textContent ?? ''
    expect(text).toContain('2026')
    expect(text).toContain('Reloading discards the new text')
    expect(text).toContain('deletes the older backup')
  })
})

describe('AccountChangeDialog, what happens while it is open', () => {
  it('drops an upload from those to repeat once it has finished', async () => {
    const finished = ref(false)
    await shown([{ kind: 'upload', what: 'a.png', done: () => finished.value }])
    expect(q('[data-test="account-uploads"]')?.textContent).toContain('a.png')

    finished.value = true
    await flushPromises()

    expect(q('[data-test="account-uploads"]')).toBeNull()
    expect(q('[data-test="account-reload"]')?.textContent).not.toContain('Discard')
  })

  it('keeps the focus on a button once the older copy is replaced', async () => {
    const reports: LeaveItem[] = []
    stops.push(beforeAccountLeave(() => Promise.resolve(reports)))
    await shown([{ kind: 'older-draft', what: 'Page', text: 'new', savedAt: 0, replace: () => Promise.resolve() }])
    await vi.advanceTimersByTimeAsync(600)
    q('[data-test="account-replace"]')?.focus()

    q('[data-test="account-replace"]')?.click()
    await flushPromises()

    expect(document.activeElement).toBe(q('[data-test="account-later"]'))
  })
})

describe('AccountChangeDialog, what it asks to copy', () => {
  it('asks to copy only where there is text to copy', async () => {
    await shown([{ kind: 'lost', what: 'Crop' }])

    expect(q('[data-test="account-lost"]')?.textContent).not.toContain('copy')
  })
})
