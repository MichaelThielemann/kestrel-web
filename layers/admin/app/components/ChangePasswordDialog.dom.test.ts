import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { clearNuxtState } from '#imports'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import ChangePasswordDialog from './ChangePasswordDialog.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { changePassword: { method: 'POST', path: '/me/password' } },
}

function setInputValue(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function fill(next: string) {
  await vi.waitFor(() => expect(document.body.querySelectorAll('input[type="password"]')).toHaveLength(3))
  const inputs = document.body.querySelectorAll<HTMLInputElement>('input[type="password"]')
  setInputValue(inputs[0]!, 'current-password')
  setInputValue(inputs[1]!, next)
  setInputValue(inputs[2]!, next)
  await nextTick()
  document.body.querySelector('form.change-password')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

describe('ChangePasswordDialog', () => {
  const unregisterAll: (() => void)[] = []
  let posts = 0

  beforeEach(async () => {
    posts = 0
    clearNuxtState(['kestrel-min-password-length', 'kestrel-min-password-length-fetched'])
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/me/password', { method: 'POST', handler: () => { posts += 1; return { ok: true } } }))
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('rejects a new password one character short of the server minimum and names that minimum', async () => {
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }) }))

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fill('fifteen-chars-x')

    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(en['account.password.tooShort'].replace('{n}', '16')))
    expect(posts).toBe(0)
  })

  it('sends a password of exactly the server minimum', async () => {
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }) }))

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fill('sixteen-chars-xx')

    await vi.waitFor(() => expect(posts).toBe(1))
  })

  it('counts 12 characters when the limits answer has no minimum', async () => {
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fill('elevenchars')

    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(en['account.password.tooShort'].replace('{n}', '12')))
    expect(posts).toBe(0)
  })
})
