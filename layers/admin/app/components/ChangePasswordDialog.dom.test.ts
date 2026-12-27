import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { clearNuxtState } from '#imports'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import ChangePasswordDialog from './ChangePasswordDialog.vue'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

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
  document.body
    .querySelector('form.change-password')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

function pressEnter(el: Element) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

describe('ChangePasswordDialog', () => {
  const unregisterAll: (() => void)[] = []
  let posts = 0
  let gate: Promise<void> = Promise.resolve()

  beforeEach(async () => {
    posts = 0
    gate = Promise.resolve()
    clearNuxtState([
      'kestrel-min-password-length',
      'kestrel-min-password-length-fetched',
      'kestrel-min-password-length-settled',
    ])
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/me/password', {
        method: 'POST',
        handler: async () => {
          posts += 1
          await gate
          return { ok: true }
        },
      }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('rejects a new password one character short of the server minimum and names that minimum', async () => {
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }),
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fill('fifteen-chars-x')

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(
        en['account.password.tooShort'].replace('{n}', '16'),
      ),
    )
    expect(posts).toBe(0)
  })

  it('sends a password of exactly the server minimum', async () => {
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }),
      }),
    )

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

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(
        en['account.password.tooShort'].replace('{n}', '12'),
      ),
    )
    expect(posts).toBe(0)
  })

  it('shows the minimum length as a hint linked to the new password field before anything is sent', async () => {
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }),
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.passwordHint'].replace('{n}', '16')))
    const field = document.body.querySelectorAll<HTMLInputElement>('input[type="password"]')[1]!
    const describedby = field.getAttribute('aria-describedby')
    expect(describedby).toBeTruthy()
    expect(document.getElementById(describedby!)?.textContent).toBe(en['users.passwordHint'].replace('{n}', '16'))
  })

  it('shows the hint without a number until the limits arrive', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: async () => {
          await gate
          return { maxUploadBytes: null, minPasswordLength: 16 }
        },
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.passwordHintPending']))
    expect(document.body.textContent).not.toMatch(/At least \d+ characters/)
    release()
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.passwordHint'].replace('{n}', '16')))
  })

  async function fillOnly(next: string) {
    await vi.waitFor(() => expect(document.body.querySelectorAll('input[type="password"]')).toHaveLength(3))
    const inputs = document.body.querySelectorAll<HTMLInputElement>('input[type="password"]')
    setInputValue(inputs[0]!, 'current-password')
    setInputValue(inputs[1]!, next)
    setInputValue(inputs[2]!, next)
    await nextTick()
    return inputs
  }

  it('sends one request for Enter pressed twice while the first is still running', async () => {
    let release: () => void = () => {}
    gate = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 12 }),
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const inputs = await fillOnly('long-enough-phrase')
    pressEnter(inputs[1]!)
    await vi.waitFor(() => expect(posts).toBe(1))
    pressEnter(inputs[1]!)
    pressEnter(inputs[2]!)
    await new Promise((resolve) => setTimeout(resolve, 30))
    release()

    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toBeTruthy())
    expect(posts).toBe(1)
  })

  it('sends one request for a click on the footer button', async () => {
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 12 }),
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fillOnly('long-enough-phrase')
    const save = document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button[type="submit"]')
    expect(save?.getAttribute('form')).toBe(document.body.querySelector('form.change-password')?.id)
    save!.click()

    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toBeTruthy())
    expect(posts).toBe(1)
  })

  it('puts a wrong current password on the current password field, localized and without status or error id, and moves focus there', async () => {
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 12 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/me/password', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 400)
          return { error: 'authn/multi: current password is wrong', code: 'VALIDATION', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const inputs = await fillOnly('long-enough-phrase')
    pressEnter(inputs[2]!)

    const field = await vi.waitFor(() => {
      const found = document.body.querySelector('.ui-field[data-invalid="true"]')
      if (!found) throw new Error('the current password field shows no error yet')
      return found
    })
    expect(field.querySelector('.ui-field__error')?.textContent).toBe(en['account.password.currentWrong'])
    expect(field.querySelector('.ui-field__error')?.getAttribute('role')).toBe('alert')
    expect(inputs[0]!.getAttribute('aria-invalid')).toBe('true')
    expect(inputs[0]!.getAttribute('aria-describedby')).toBe(field.querySelector('.ui-field__error')?.id)
    await vi.waitFor(() => expect(document.activeElement).toBe(inputs[0]))
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
    expect(document.body.textContent).not.toMatch(/HTTP 400|error ID|authn\/multi/)
  })

  it('keeps any other refusal in the banner', async () => {
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 12 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/me/password', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL' }
        },
      }),
    )

    const wrapper = await mountSuspended(ChangePasswordDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const inputs = await fillOnly('long-enough-phrase')
    pressEnter(inputs[2]!)

    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--error')).not.toBeNull())
    expect(document.body.querySelector('.ui-field[data-invalid="true"]')).toBeNull()
  })
})

describe('ChangePasswordDialog and leaving', () => {
  it('asks before a navigation or its own cancel drops a typed password', async () => {
    const wrapper = await mountOnPage(ChangePasswordDialog, { open: true })
    await vi.waitFor(() => expect(document.body.querySelector('input[type="password"]')).not.toBeNull())
    expect(tabCloseWarns()).toBe(false)
    setInputValue(document.body.querySelector<HTMLInputElement>('input[type="password"]')!, 'typed')
    await nextTick()

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.input.title'])
    Array.from(document.body.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === en['common.cancel'])!
      .click()
    expect((await replyToQuestion(false)).title).toBe(en['ask.input.title'])
    expect(wrapper.findComponent(ChangePasswordDialog).emitted('update:open')).toBeUndefined()
  })
})
