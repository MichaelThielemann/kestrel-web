import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useReauth } from '../composables/useReauth'
import { useSchema } from '../composables/useSchema'
import ReauthDialog from './ReauthDialog.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { confirmPassword: { method: 'POST', path: '/me/confirm-password' } },
}

function setInputValue(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function pressEnter(el: Element) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

describe('ReauthDialog', () => {
  const unregisterAll: (() => void)[] = []
  let confirms = 0
  let gate: Promise<void> = Promise.resolve()

  beforeEach(async () => {
    confirms = 0
    gate = Promise.resolve()
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/me/confirm-password', { method: 'POST', handler: async () => { confirms += 1; await gate; return { ok: true } } }))
    await useSchema().load()
  })

  afterEach(() => {
    useReauth().settle(false)
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function openDialog() {
    const wrapper = await mountSuspended(ReauthDialog, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const answer = useReauth().request()
    await vi.waitFor(() => expect(document.body.querySelector('form.reauth')).not.toBeNull())
    const field = document.body.querySelector<HTMLInputElement>('form.reauth input[type="password"]')!
    setInputValue(field, 'my-password')
    await nextTick()
    return { answer, field }
  }

  it('confirms once for Enter pressed twice while the request runs', async () => {
    let release: () => void = () => {}
    gate = new Promise<void>((resolve) => { release = resolve })
    const { answer, field } = await openDialog()

    pressEnter(field)
    await vi.waitFor(() => expect(confirms).toBe(1))
    pressEnter(field)
    pressEnter(field)
    await new Promise((resolve) => setTimeout(resolve, 30))
    release()

    await expect(answer).resolves.toBe(true)
    expect(confirms).toBe(1)
  })

  it('confirms once for a click on the footer button, which belongs to the form', async () => {
    const { answer } = await openDialog()
    const confirm = document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button[type="submit"]')

    expect(confirm?.getAttribute('form')).toBe(document.body.querySelector('form.reauth')?.id)
    confirm!.click()

    await expect(answer).resolves.toBe(true)
    expect(confirms).toBe(1)
  })

  it('keeps the dialog open and shows the refusal when Enter sends a wrong password', async () => {
    unregisterAll.push(registerEndpoint('/api/me/confirm-password', { method: 'POST', handler: (event) => { setResponseStatus(event, 401); return { error: 'wrong password', code: 'UNAUTHENTICATED' } } }))
    const { field } = await openDialog()

    pressEnter(field)

    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--error')).not.toBeNull())
    expect(useReauth().isOpen()).toBe(true)
  })
})
