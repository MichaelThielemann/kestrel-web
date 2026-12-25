import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getRequestHeader, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { clearNuxtState } from '#imports'
import { nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import UserNewDialog from './UserNewDialog.vue'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { createUser: { method: 'POST', path: '/users' }, listAssignableRoles: { method: 'GET', path: '/users/roles' } },
}

function setInputValue(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}


function pressEnter(el: Element) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

function submit() {
  document.body.querySelector('form.user-new')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

function roleBox(name: string): HTMLInputElement | undefined {
  const label = [...document.body.querySelectorAll('label')].find((candidate) => candidate.textContent?.trim() === name)
  return label?.querySelector('input') ?? undefined
}

async function fillNewUser(password: string) {
  await vi.waitFor(() => expect(document.body.querySelector('form.user-new')).not.toBeNull())
  const inputs = document.body.querySelectorAll<HTMLInputElement>('form.user-new input[type="text"], form.user-new input[type="password"]')
  setInputValue(inputs[0]!, 'carla')
  setInputValue(inputs[1]!, password)
  setInputValue(inputs[2]!, password)
  await nextTick()
}

describe('UserNewDialog', () => {
  const unregisterAll: (() => void)[] = []
  let served: AdminSchema = schema

  beforeEach(async () => {
    clearNuxtState(['kestrel-min-password-length', 'kestrel-min-password-length-fetched', 'kestrel-min-password-length-settled'])
    served = schema
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => served }))
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('says that a create answered by a proxy page did not reach the server, with the status and the error id it was sent with', async () => {
    let sentId: string | undefined
    unregisterAll.push(registerEndpoint('/api/users', {
      method: 'POST',
      handler: (event) => {
        sentId = getRequestHeader(event, 'x-request-id')
        setResponseStatus(event, 502)
        setResponseHeader(event, 'content-type', 'text/html')
        return '<html><body><h1>502 Bad Gateway</h1></body></html>'
      },
    }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('form.user-new')).not.toBeNull())
    const inputs = document.body.querySelectorAll<HTMLInputElement>('form.user-new input')
    setInputValue(inputs[0]!, 'carla')
    setInputValue(inputs[1]!, 'long-enough-phrase')
    setInputValue(inputs[2]!, 'long-enough-phrase')
    await nextTick()
    submit()

    await vi.waitFor(() => expect(sentId).toMatch(/^[0-9a-f]{12}$/))
    await vi.waitFor(() => expect(document.body.querySelector('.ui-message-lines__part--id')?.textContent?.trim()).toBe(en['error.idSegment'].replace('{id}', sentId!)))
    expect(document.body.textContent).toContain(`${en['error.unavailable']} ${en['outcome.userCreate']}`)
    expect(document.body.textContent).not.toContain('Bad Gateway')
    expect(document.body.textContent).not.toContain('Request failed')
  })

  it('names a missing user name itself instead of leaving the empty form to the browser', async () => {
    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('form.user-new')).not.toBeNull())

    document.body.querySelector<HTMLButtonElement>('button[type="submit"]')!.click()

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.usernameRequired']))
  })

  it('offers exactly the roles the server lists, with no role name of its own, and creates the user with the ticked ones', async () => {
    let received: Record<string, unknown> | null = null
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: ['admin', 'redaktion', 'reviewer'] }) }))
    unregisterAll.push(registerEndpoint('/api/users', {
      method: 'POST',
      handler: async (event) => {
        received = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        return { id: 'u9', username: 'carla', roles: ['reviewer'], active: true, createdAt: 0 }
      },
    }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelectorAll('.ui-checkbox-group__item')).toHaveLength(3))
    const labels = [...document.body.querySelectorAll('.ui-checkbox-group__item')].map((item) => item.textContent?.trim())
    expect(labels).toEqual(['admin', 'redaktion', 'reviewer'])
    expect(document.body.textContent).not.toContain(en['users.rolesUnavailableNew'])

    await fillNewUser('long-enough-phrase')
    roleBox('reviewer')!.click()
    await nextTick()
    submit()

    await vi.waitFor(() => expect(received).not.toBeNull())
    expect(received).toEqual({ username: 'carla', password: 'long-enough-phrase', roles: ['reviewer'] })
  })

  it('keeps the browser from capitalizing, correcting or spell-checking the username', async () => {
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: ['admin'] }) }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('form.user-new input[autocomplete="username"]')).not.toBeNull())
    const input = document.body.querySelector('form.user-new input[autocomplete="username"]')!
    expect([input.getAttribute('autocapitalize'), input.getAttribute('autocorrect'), input.getAttribute('spellcheck')]).toEqual(['none', 'off', 'false'])
  })

  it('names the role group and links its hint to the group', async () => {
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: ['admin'] }) }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('.ui-checkbox-group__item')).not.toBeNull())
    const fieldset = document.body.querySelector('fieldset.ui-fieldset')
    expect(fieldset?.querySelector('legend')?.textContent?.trim()).toBe(en['users.colRoles'])
    const describedby = fieldset?.querySelector('[role="group"]')?.getAttribute('aria-describedby')
    expect(describedby).toBeTruthy()
    expect(document.getElementById(describedby!)?.textContent).toBe(en['users.rolesHint'])
  })

  it('opens without role checkboxes and says so when the schema has no role listing', async () => {
    served = { ...schema, capabilities: { createUser: { method: 'POST', path: '/users' } } }
    useSchema().clear()
    await useSchema().load()

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.rolesUnavailableNew']))
    expect(document.body.querySelectorAll('.ui-checkbox-group__item')).toHaveLength(0)
  })

  it('opens without role checkboxes and says so when the role listing fails, and still creates the user', async () => {
    let received: Record<string, unknown> | null = null
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: (event) => { setResponseStatus(event, 500); return { error: 'boom' } } }))
    unregisterAll.push(registerEndpoint('/api/users', {
      method: 'POST',
      handler: async (event) => {
        received = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        return { id: 'u9', username: 'carla', roles: [], active: true, createdAt: 0 }
      },
    }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.rolesUnavailableNew']))
    expect(document.body.querySelectorAll('.ui-checkbox-group__item')).toHaveLength(0)

    await fillNewUser('long-enough-phrase')
    submit()

    await vi.waitFor(() => expect(received).not.toBeNull())
    expect(received).toEqual({ username: 'carla', password: 'long-enough-phrase', roles: [] })
  })

  it('rejects a password one character short of the server minimum and names that minimum', async () => {
    let posts = 0
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: [] }) }))
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }) }))
    unregisterAll.push(registerEndpoint('/api/users', { method: 'POST', handler: () => { posts += 1; return {} } }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.passwordHint'].replace('{n}', '16')))
    await fillNewUser('fifteen-chars-x')
    submit()

    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(en['users.passwordTooShort'].replace('{n}', '16')))
    expect(posts).toBe(0)
  })

  it('counts 12 characters when the limits request fails, without showing an error', async () => {
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: [] }) }))
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: (event) => { setResponseStatus(event, 500); return { error: 'boom' } } }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.passwordHint'].replace('{n}', '12')))
    await fillNewUser('elevenchars')
    submit()

    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(en['users.passwordTooShort'].replace('{n}', '12')))
  })

  it('shows a loading line in the role group until the roles arrive, and the hint without a number until the limits arrive', async () => {
    let releaseRoles: () => void = () => {}
    let releaseLimits: () => void = () => {}
    const rolesGate = new Promise<void>((resolve) => { releaseRoles = resolve })
    const limitsGate = new Promise<void>((resolve) => { releaseLimits = resolve })
    unregisterAll.push(registerEndpoint('/api/users/roles', { method: 'GET', handler: async () => { await rolesGate; return { roles: ['admin'] } } }))
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: async () => { await limitsGate; return { maxUploadBytes: null, minPasswordLength: 16 } } }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.rolesLoading']))
    expect(document.body.textContent).toContain(en['users.passwordHintPending'])
    expect(document.body.textContent).not.toMatch(/At least \d+ characters/)

    releaseRoles()
    releaseLimits()
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.passwordHint'].replace('{n}', '16')))
    await vi.waitFor(() => expect(document.body.querySelectorAll('.ui-checkbox-group__item')).toHaveLength(1))
    expect(document.body.textContent).not.toContain(en['users.rolesLoading'])
    expect(document.body.textContent).not.toContain(en['users.passwordHintPending'])
  })

  it('creates once for Enter pressed twice while the request runs, and once for a click on the footer button', async () => {
    let posts = 0
    let release: () => void = () => {}
    let gate = new Promise<void>((resolve) => { release = resolve })
    unregisterAll.push(registerEndpoint('/api/users', {
      method: 'POST',
      handler: async () => { posts += 1; await gate; return { id: 'u9', username: 'carla', roles: [], active: true, createdAt: 0 } },
    }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fillNewUser('long-enough-phrase')
    const inputs = document.body.querySelectorAll<HTMLInputElement>('form.user-new input[type="text"], form.user-new input[type="password"]')
    pressEnter(inputs[0]!)
    await vi.waitFor(() => expect(posts).toBe(1))
    pressEnter(inputs[0]!)
    pressEnter(inputs[2]!)
    await new Promise((resolve) => setTimeout(resolve, 30))
    release()
    await vi.waitFor(() => expect(wrapper.emitted('created')).toHaveLength(1))
    expect(posts).toBe(1)

    posts = 0
    gate = Promise.resolve()
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await fillNewUser('long-enough-phrase')
    const save = document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button[type="submit"]')
    expect(save?.getAttribute('form')).toBe(document.body.querySelector('form.user-new')?.id)
    save!.click()
    await vi.waitFor(() => expect(posts).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(posts).toBe(1)
  })

  it('says at the username field that it is missing, moves focus there and shows no banner', async () => {
    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fillNewUser('long-enough-phrase')
    const name = document.body.querySelector<HTMLInputElement>('form.user-new input[type="text"]')!
    setInputValue(name, ' ')
    await nextTick()
    submit()

    await vi.waitFor(() => expect(document.body.querySelector('.ui-field[data-invalid="true"] .ui-field__error')?.textContent).toBe(en['users.usernameRequired']))
    expect(name.getAttribute('aria-invalid')).toBe('true')
    await vi.waitFor(() => expect(document.activeElement).toBe(name))
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
  })

  it('puts a taken username on the username field in the catalogue wording, without status or error id, and moves focus there', async () => {
    unregisterAll.push(registerEndpoint('/api/users', {
      method: 'POST',
      handler: (event) => { setResponseStatus(event, 409); return { error: 'username already exists', code: 'CONFLICT', retryable: false } },
    }))

    const wrapper = await mountSuspended(UserNewDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await fillNewUser('long-enough-phrase')
    const name = document.body.querySelector<HTMLInputElement>('form.user-new input[type="text"]')!
    pressEnter(name)

    const field = await vi.waitFor(() => {
      const found = document.body.querySelector('.ui-field[data-invalid="true"]')
      if (!found) throw new Error('the username field shows no error yet')
      return found
    })
    expect(field.querySelector('.ui-field__error')?.textContent).toBe(en['users.nameTaken'])
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(name.getAttribute('aria-describedby')).toBe(field.querySelector('.ui-field__error')?.id)
    await vi.waitFor(() => expect(document.activeElement).toBe(name))
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
    expect(document.body.textContent).not.toMatch(/HTTP 409|error ID/)

    setInputValue(name, 'carla2')
    await nextTick()
    expect(document.body.querySelector('.ui-field[data-invalid="true"]')).toBeNull()
  })
})

describe('UserNewDialog and leaving', () => {
  it('asks before a navigation or its own cancel drops what was typed', async () => {
    const wrapper = await mountOnPage(UserNewDialog, { open: true })
    await vi.waitFor(() => expect(document.body.querySelector('form.user-new input')).not.toBeNull())
    expect(tabCloseWarns()).toBe(false)
    setInputValue(document.body.querySelector<HTMLInputElement>('form.user-new input')!, 'carla')
    await nextTick()

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.input.title'])
    Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === en['common.cancel'])!.click()
    expect((await replyToQuestion(false)).title).toBe(en['ask.input.title'])
    expect(wrapper.findComponent(UserNewDialog).emitted('update:open')).toBeUndefined()
  })
})
