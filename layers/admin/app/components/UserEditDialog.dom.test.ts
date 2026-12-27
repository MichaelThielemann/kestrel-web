import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { clearNuxtState } from '#imports'
import { nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, User } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import UserEditDialog from './UserEditDialog.vue'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const user: User = { id: 'u1', username: 'bob', roles: ['editor'], active: true, createdAt: 0, _changeable: true }

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listAssignableRoles: { method: 'GET', path: '/users/roles' },
    updateUser: { method: 'PATCH', path: '/users/:id' },
    setPassword: { method: 'PUT', path: '/users/:id/password' },
    activateUser: { method: 'POST', path: '/users/:id/activate' },
    deactivateUser: { method: 'POST', path: '/users/:id/deactivate' },
  },
}

function setInputValue(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function pressEnter(el: Element) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

function submitForm() {
  const form = document.body.querySelector('form')
  if (!form) throw new Error('expected the dialog to render a form')
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

function roleLabels(): (string | undefined)[] {
  return [...document.body.querySelectorAll('.ui-checkbox-group .ui-checkbox-group__item')].map((item) =>
    item.textContent?.trim(),
  )
}

function roleBox(name: string): HTMLInputElement {
  const label = [...document.body.querySelectorAll('.ui-checkbox-group .ui-checkbox-group__item')].find(
    (item) => item.querySelector('span')?.textContent?.trim() === name,
  )
  const box = label?.querySelector('input')
  if (!box) throw new Error(`expected a checkbox for the role ${name}`)
  return box
}

describe('UserEditDialog', () => {
  const unregisterAll: (() => void)[] = []
  let served: AdminSchema = schema

  beforeEach(async () => {
    clearNuxtState([
      'kestrel-min-password-length',
      'kestrel-min-password-length-fetched',
      'kestrel-min-password-length-settled',
    ])
    served = schema
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => served }))
    unregisterAll.push(
      registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: ['admin', 'editor'] }) }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('offers every role the server lists as a checkbox and patches the ones that are ticked', async () => {
    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return user
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(roleLabels()).toEqual(['admin', 'editor']))
    expect(roleBox('admin').checked).toBe(false)
    expect(roleBox('editor').checked).toBe(true)

    roleBox('admin').click()
    await nextTick()
    submitForm()

    await vi.waitFor(() => expect(receivedBody).not.toBeNull())
    expect(receivedBody).toEqual({ roles: ['editor', 'admin'] })
  })

  it('shows and sends only what the account sees', async () => {
    let received: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: async (event) => {
          received = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { id: 'u1', username: 'bobby' }
        },
      }),
    )
    served = { ...schema, userFields: ['id', 'username'] }
    useSchema().clear()
    await useSchema().load()

    const wrapper = await mountSuspended(UserEditDialog, {
      props: { user: boundaryCast<User>({ id: 'u1', username: 'bob' }, 'json') },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('input[autocomplete="username"]')).not.toBeNull())
    expect(document.body.querySelectorAll('input[type="checkbox"]')).toHaveLength(0)
    setInputValue(document.body.querySelector<HTMLInputElement>('input[autocomplete="username"]')!, 'bobby')
    await nextTick()
    submitForm()

    await vi.waitFor(() => expect(received).not.toBeNull())
    expect(received).toEqual({ username: 'bobby' })
  })

  it('offers the configured roles of a project without editor, plus the roles the user holds that are no longer configured', async () => {
    unregisterAll.push(
      registerEndpoint('/api/users/roles', {
        method: 'GET',
        handler: () => ({ roles: ['admin', 'redaktion', 'reviewer'] }),
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, {
      props: { user: { ...user, roles: ['redaktion', 'legacy'] } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() =>
      expect(roleLabels()).toEqual(['admin', 'redaktion', 'reviewer', `legacy${en['users.rolesNotConfigured']}`]),
    )
    expect(roleBox('legacy').checked).toBe(true)
    expect(roleBox('reviewer').checked).toBe(false)
    const badges = [...document.body.querySelectorAll('.ui-checkbox-group__item .ui-badge')]
    expect(badges.map((badge) => badge.textContent)).toEqual([en['users.rolesNotConfigured']])
    expect(badges[0]?.closest('.ui-checkbox-group__item')?.textContent).toContain('legacy')
    expect(document.body.textContent).toContain(en['users.rolesNotConfiguredHint'])
    expect(roleLabels()).not.toContain('editor')
    expect(document.body.querySelectorAll('input[type="text"]')).toHaveLength(1)
    expect(document.body.textContent).not.toContain('Role name')
  })

  it('keeps the browser from capitalizing, correcting or spell-checking the username', async () => {
    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('input[autocomplete="username"]')).not.toBeNull())
    const input = document.body.querySelector('input[autocomplete="username"]')!
    expect([
      input.getAttribute('autocapitalize'),
      input.getAttribute('autocorrect'),
      input.getAttribute('spellcheck'),
    ]).toEqual(['none', 'off', 'false'])
  })

  it('names the role group and links its hint to the group', async () => {
    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(roleLabels()).toEqual(['admin', 'editor']))
    expect(document.body.querySelector('.ui-badge')).toBeNull()
    expect(document.body.textContent).not.toContain(en['users.rolesNotConfiguredHint'])
    const fieldset = document.body.querySelector('.ui-fieldset[role="group"]')
    expect(fieldset?.querySelector('.ui-fieldset__legend')?.textContent?.trim()).toBe(en['users.colRoles'])
    const describedby = fieldset?.querySelector('[role="group"]')?.getAttribute('aria-describedby')
    expect(describedby).toBeTruthy()
    expect(document.getElementById(describedby!)?.textContent).toBe(en['users.rolesHint'])
  })

  it('shows only the roles the user holds and says why when the schema has no role listing, and still saves', async () => {
    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return user
        },
      }),
    )
    served = {
      ...schema,
      capabilities: Object.fromEntries(
        Object.entries(schema.capabilities).filter(([name]) => name !== 'listAssignableRoles'),
      ),
    }
    useSchema().clear()
    await useSchema().load()

    const wrapper = await mountSuspended(UserEditDialog, {
      props: { user: { ...user, roles: ['editor', 'legacy'] } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.rolesUnavailable']))
    expect(roleLabels()).toEqual(['editor', 'legacy'])
    expect(document.body.querySelector('.ui-badge')).toBeNull()

    roleBox('legacy').click()
    await nextTick()
    submitForm()

    await vi.waitFor(() => expect(receivedBody).not.toBeNull())
    expect(receivedBody).toEqual({ roles: ['editor'] })
  })

  it('shows only the roles the user holds and says why when the role listing fails', async () => {
    unregisterAll.push(
      registerEndpoint('/api/users/roles', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'boom' }
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.rolesUnavailable']))
    expect(roleLabels()).toEqual(['editor'])
  })

  it('rejects a new password one character short of the server minimum and names that minimum', async () => {
    let passwordCalls = 0
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: () => ({ maxUploadBytes: null, minPasswordLength: 16 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/users/u1/password', {
        method: 'PUT',
        handler: () => {
          passwordCalls += 1
          return {}
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(en['users.passwordOptionalHint'].replace('{n}', '16')),
    )
    const passwords = document.body.querySelectorAll<HTMLInputElement>('input[type="password"]')
    setInputValue(passwords[0]!, 'fifteen-chars-x')
    setInputValue(passwords[1]!, 'fifteen-chars-x')
    await nextTick()
    submitForm()

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(
        en['users.passwordTooShort'].replace('{n}', '16'),
      ),
    )
    expect(passwordCalls).toBe(0)
  })

  it('shows the taken-username message from the i18n table and makes no further request', async () => {
    let passwordCalls = 0
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: (event) => {
          event.node.res.statusCode = 409
          return { error: 'username already exists', code: 'CONFLICT', retryable: false }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/users/u1/password', {
        method: 'PUT',
        handler: () => {
          passwordCalls += 1
          return {}
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelectorAll('input[type="password"]')).toHaveLength(2))
    const texts = document.body.querySelectorAll<HTMLInputElement>('input[type="text"]')
    setInputValue(texts[0]!, 'ada')
    const passwords = document.body.querySelectorAll<HTMLInputElement>('input[type="password"]')
    setInputValue(passwords[0]!, 'long-enough-phrase')
    setInputValue(passwords[1]!, 'long-enough-phrase')
    await nextTick()

    submitForm()

    const field = await vi.waitFor(() => {
      const found = document.body.querySelector('.ui-field[data-invalid="true"]')
      if (!found) throw new Error('the username field shows no error yet')
      return found
    })
    expect(field.querySelector('.ui-field__error')?.textContent).toBe(en['users.nameTaken'])
    const input = field.querySelector('input')
    expect(input?.getAttribute('aria-invalid')).toBe('true')
    expect(input?.getAttribute('aria-describedby')).toBe(field.querySelector('.ui-field__error')?.id)
    await vi.waitFor(() => expect(document.activeElement).toBe(input))
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
    expect(document.body.textContent).not.toMatch(/HTTP 409|error ID/)
    expect(passwordCalls).toBe(0)
  })

  it('names an unknown role in the localized banner, not the backend step text', async () => {
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: (event) => {
          event.node.res.statusCode = 400
          return {
            error: 'authz.validateRoles:roles: unknown role name(s)',
            code: 'VALIDATION',
            retryable: false,
            step: 'authz.validateRoles:roles',
            details: { unknown: ['typo'] },
          }
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, {
      props: { user: { ...user, roles: ['editor', 'typo'] } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(roleLabels()).toEqual(['admin', 'editor', `typo${en['users.rolesNotConfigured']}`]))
    roleBox('editor').click()
    await nextTick()
    submitForm()

    const banner = await vi.waitFor(() => {
      const alert = document.body.querySelector('.ui-alert--warning')
      if (!alert) throw new Error('the error banner is not shown yet')
      return alert
    })
    expect(banner.textContent).toContain(en['users.unknownRoles_one'].replace('{names}', 'typo').replace(/\.$/, ''))
    expect(banner.textContent).not.toContain('authz.validateRoles')
  })

  it('shows a refusal of the server as a warning', async () => {
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: (event) => {
          setResponseStatus(event, 409)
          return {
            error: 'x',
            code: 'LAST_GRANTOR',
            retryable: false,
            step: 'authn.updateUser',
            details: { roles: ['editor'] },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(roleBox('editor')).toBeDefined())
    setInputValue(document.body.querySelector<HTMLInputElement>('form.user-edit input')!, 'bobby')
    await nextTick()
    submitForm()

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--warning')?.textContent).toContain(
        en['users.lastGrantor_one'].replace('{roles}', 'editor'),
      ),
    )
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
  })

  it('keeps the active checkbox disabled for the signed-in user and names the reason', async () => {
    const wrapper = await mountSuspended(UserEditDialog, { props: { user, self: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelectorAll('input[type="checkbox"]').length).toBeGreaterThan(0))
    const boxes = [...document.body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    const activeBox = boxes.find((box) => box.disabled)
    if (!activeBox) throw new Error('expected the active checkbox to be disabled')
    const describedby = activeBox.getAttribute('aria-describedby')
    const hint = describedby ? document.getElementById(describedby) : null
    expect(hint?.textContent).toBe(en['users.selfActiveHint'])
    expect(activeBox.closest('label')?.textContent?.trim()).toBe(en['users.accountActive'])
    expect(activeBox.closest('.ui-field')?.querySelector('.ui-field__label')).toBeNull()
  })

  it("shows the account's own roles with a loading line while the role listing is pending, and the hint without a number", async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/users/roles', {
        method: 'GET',
        handler: async () => {
          await gate
          return { roles: ['admin', 'editor'] }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/limits', {
        method: 'GET',
        handler: async () => {
          await gate
          return { maxUploadBytes: null, minPasswordLength: 16 }
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.rolesLoading']))
    expect(roleLabels()).toEqual(['editor'])
    expect(document.body.textContent).toContain(en['users.passwordOptionalHintPending'])
    expect(document.body.textContent).not.toMatch(/at least \d+ characters/)

    release()
    await vi.waitFor(() => expect(roleLabels()).toEqual(['admin', 'editor']))
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(en['users.passwordOptionalHint'].replace('{n}', '16')),
    )
    expect(document.body.textContent).not.toContain(en['users.rolesLoading'])
  })

  it('patches once for Enter pressed twice while the request runs, and once for a click on the footer button', async () => {
    let patches = 0
    let release: () => void = () => {}
    let gate = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: async () => {
          patches += 1
          await gate
          return user
        },
      }),
    )

    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('form')).not.toBeNull())
    const name = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    setInputValue(name, 'ada')
    await nextTick()
    pressEnter(name)
    await vi.waitFor(() => expect(patches).toBe(1))
    pressEnter(name)
    pressEnter(name)
    await new Promise((resolve) => setTimeout(resolve, 30))
    release()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(patches).toBe(1)

    patches = 0
    gate = Promise.resolve()
    await wrapper.setProps({ user: { ...user, username: 'carl' } })
    await nextTick()
    setInputValue(document.body.querySelector<HTMLInputElement>('input[type="text"]')!, 'ada')
    await nextTick()
    const save = document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button[type="submit"]')
    expect(save?.getAttribute('form')).toBe(document.body.querySelector('form.user-edit')?.id)
    save!.click()
    await vi.waitFor(() => expect(patches).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(patches).toBe(1)
  })

  it('shows an account the caller may not change without a way to change it, and says why', async () => {
    const wrapper = await mountSuspended(UserEditDialog, {
      props: { user: { ...user, _changeable: false } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() =>
      expect(
        [...document.body.querySelectorAll('.ui-value-chips__item')].map((chip) => chip.textContent?.trim()),
      ).toEqual(['editor', en['field.boolean.yes']]),
    )

    expect(document.body.textContent).toContain(en['users.view'])
    expect(document.body.textContent).toContain(en['users.viewOnly'])
    const controls = [...document.body.querySelectorAll<HTMLInputElement>('form.user-edit input')]
    expect(controls.map((control) => [control.value, control.readOnly, control.disabled])).toEqual([
      ['bob', true, false],
    ])
    expect(document.body.querySelector('.ui-field__counter')).toBeNull()
    expect(document.body.querySelector('form.user-edit input[type="password"]')).toBeNull()
    expect(document.body.querySelector('button[type="submit"]')).toBeNull()
  })

  it('offers only the roles the caller can give and keeps a held one it cannot, which it marks', async () => {
    let sent: unknown
    unregisterAll.push(
      registerEndpoint('/api/users/roles', {
        method: 'GET',
        handler: () => ({ roles: ['admin', 'editor', 'writer'], grantableRoles: ['writer'] }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'PATCH',
        handler: async (event) => {
          sent = await readBody(event)
          return {}
        },
      }),
    )
    const wrapper = await mountSuspended(UserEditDialog, { props: { user }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(roleLabels()).toEqual([`editor${en['users.roleNotGrantable']}`, 'writer']))
    expect(document.body.textContent).toContain(en['users.rolesBeyondHint_one'].replace('{roles}', 'admin'))
    expect(document.body.textContent).toContain(en['users.roleNotGrantableHint'])
    expect(roleBox('editor').checked).toBe(true)

    roleBox('writer').click()
    await nextTick()
    submitForm()
    await vi.waitFor(() => expect(sent).toEqual({ roles: ['editor', 'writer'] }))
  })
})

describe('UserEditDialog own-role refresh', () => {
  const unregisterAll: (() => void)[] = []
  let schemaRequests = 0

  beforeEach(async () => {
    schemaRequests = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => {
          schemaRequests += 1
          return schema
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/users/u1', { method: 'PATCH', handler: () => user }))
    await useSchema().load()
    schemaRequests = 0
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it("refetches the schema after saving the signed-in user's own roles", async () => {
    const wrapper = await mountSuspended(UserEditDialog, { props: { user, self: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('form')).toBeTruthy())
    submitForm()

    await vi.waitFor(() => expect(schemaRequests).toBe(1))
  })

  it("does not refetch the schema after saving a different user's roles", async () => {
    const wrapper = await mountSuspended(UserEditDialog, { props: { user, self: false }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.querySelector('form')).toBeTruthy())
    submitForm()

    await vi.waitFor(() => expect(wrapper.emitted('update:user')).toBeTruthy())
    expect(schemaRequests).toBe(0)
  })
})

describe('UserEditDialog and leaving', () => {
  it('asks before a navigation or its own cancel drops a change', async () => {
    const wrapper = await mountOnPage(UserEditDialog, { user })
    await vi.waitFor(() => expect(document.body.querySelector('form input')).not.toBeNull())
    expect(tabCloseWarns()).toBe(false)
    setInputValue(document.body.querySelector<HTMLInputElement>('form input')!, 'robert')
    await nextTick()

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.input.title'])
    Array.from(document.body.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === en['common.cancel'])!
      .click()
    expect((await replyToQuestion(false)).title).toBe(en['ask.input.title'])
    expect(wrapper.findComponent(UserEditDialog).emitted('update:user')).toBeUndefined()
  })
})
