import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, User } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { chooseOption, selectOptionLabels } from '../utils/__fixtures__/select'
import UserDeleteDialog from './UserDeleteDialog.vue'

const doomed: User = { id: 'u1', username: 'bob', roles: ['editor'], active: true, createdAt: 0, _changeable: true }

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { deleteUser: { method: 'DELETE', path: '/users/:id' } },
}
const berta: User = { id: 'u2', username: 'berta', roles: ['editor'], active: true, createdAt: 0, _changeable: true }
const retired: User = {
  id: 'u3',
  username: 'retired',
  roles: ['editor'],
  active: false,
  createdAt: 0,
  _changeable: true,
}

const users = [doomed, berta, retired]

function selects(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>('[role="combobox"]')]
}

function clickDelete() {
  const button = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === en['trash.purge'],
  )
  if (!button) throw new Error('expected a delete button')
  button.click()
}

describe('UserDeleteDialog', () => {
  const unregisterAll: (() => void)[] = []

  beforeEach(async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('opens with the focus on the button that deletes nothing', async () => {
    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['common.cancel']))
  })

  it('keeps the dialog open against the title bar close and Escape while the delete request runs', async () => {
    let release: () => void = () => {}
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'DELETE',
        handler: async () => {
          await new Promise<void>((resolve) => {
            release = resolve
          })
          return { ok: true, reassignTo: null }
        },
      }),
    )
    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(selects().length).toBe(1))
    const close = () => document.body.querySelector<HTMLButtonElement>('[data-test="dialog-close"]')
    expect(close()?.disabled).toBe(false)

    clickDelete()

    await vi.waitFor(() => expect(close()?.disabled).toBe(true))
    document.body
      .querySelector('.ui-dialog__content')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(wrapper.emitted('update:user')).toBeUndefined()
    release()
    await vi.waitFor(() => expect(close()?.disabled).toBe(false))
  })

  it('anonymises by default and says that the content stays', async () => {
    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'DELETE',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { ok: true, reassignTo: null }
        },
      }),
    )

    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(selects().length).toBe(1))
    expect(document.body.textContent).toContain(en['users.deleteKeepsContent'])
    expect(selects()[0]?.textContent?.trim()).toBe(en['users.deleteAnonymize'])

    clickDelete()
    await vi.waitFor(() => expect(receivedBody).not.toBeNull())
    expect(receivedBody).toEqual({ reassignTo: null })
  })

  it('offers the active users except the one being deleted and sends the chosen id', async () => {
    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'DELETE',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { ok: true, reassignTo: { id: 'u2', name: 'berta' } }
        },
      }),
    )

    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(selects().length).toBe(1))
    await chooseOption(selects()[0]!, en['users.deleteTransfer'])

    await vi.waitFor(() => expect(selects().length).toBe(2))
    expect(await selectOptionLabels(selects()[1]!)).toEqual(['berta'])

    clickDelete()
    await vi.waitFor(() => expect(receivedBody).not.toBeNull())
    expect(receivedBody).toEqual({ reassignTo: 'u2' })
  })

  it('shows a localized message when the backend rejects the target', async () => {
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'DELETE',
        handler: (event) => {
          event.node.res.statusCode = 404
          return { error: 'user u2 not found', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(selects().length).toBe(1))
    await chooseOption(selects()[0]!, en['users.deleteTransfer'])
    await vi.waitFor(() => expect(selects().length).toBe(2))

    clickDelete()
    const unknown = en['users.reassignUnknown'].replace(/\.$/, '')
    await vi.waitFor(() => expect(document.body.textContent).toContain(unknown))
    expect(document.body.textContent).not.toMatch(/error ID|HTTP 404/)
  })

  it('offers no choice and no request for the signed-in user', async () => {
    const wrapper = await mountSuspended(UserDeleteDialog, {
      props: { user: doomed, users, self: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.body.textContent).toContain(en['users.selfDelete']))
    expect(selects()).toHaveLength(0)
  })
  it('shows a refusal of the server as a warning', async () => {
    unregisterAll.push(
      registerEndpoint('/api/users/u1', {
        method: 'DELETE',
        handler: (event) => {
          setResponseStatus(event, 403)
          return {
            error: 'x',
            code: 'FORBIDDEN',
            retryable: false,
            step: 'authn.deleteUser',
            details: { reason: 'account-beyond-rights' },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(selects().length).toBe(1))
    clickDelete()

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--warning')?.textContent).toContain(
        en['reason.authn.account-beyond-rights'],
      ),
    )
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
  })
})

describe('UserDeleteDialog with a consumer trigger list', () => {
  const unregisterAll: (() => void)[] = []
  const consumerSchema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: { deleteUser: { method: 'POST', path: '/staff/:id/remove' } },
  }

  beforeEach(async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => consumerSchema }))
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('deletes a user through the route the schema names, not a hard-coded one', async () => {
    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/staff/u1/remove', {
        method: 'POST',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { ok: true, reassignTo: null }
        },
      }),
    )

    const wrapper = await mountSuspended(UserDeleteDialog, { props: { user: doomed, users }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(selects().length).toBe(1))
    clickDelete()
    await vi.waitFor(() => expect(receivedBody).not.toBeNull())
    expect(receivedBody).toEqual({ reassignTo: null })
  })
})
