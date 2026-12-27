import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useRouter } from '#imports'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import { messageOf } from '../utils/display-text'
import SystemUsers from './SystemUsers.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listUsers: { method: 'GET', path: '/admin/users' },
    secondFactorUsers: { method: 'GET', path: '/admin/users/second-factor' },
  },
}

const users = [
  { id: 'u1', username: 'ada', roles: ['editor'], active: true, createdAt: Date.UTC(2026, 0, 5) },
  { id: 'u2', username: 'grace', roles: ['editor'], active: false, createdAt: Date.UTC(2026, 0, 6) },
  { id: 'u3', username: 'linus', roles: ['editor'], active: true, createdAt: Date.UTC(2026, 0, 7) },
]

describe('SystemUsers status columns', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('shows the active and second-factor state of every row as a pill with a dot, the normal state included', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => ['u3'] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    const rows = wrapper.findAll('tbody tr')
    const pills = (row: (typeof rows)[number]) =>
      row.findAll('.ui-badge').map((pill) => [pill.text(), pill.attributes('data-variant')])

    expect(pills(rows[0]!)).toEqual([
      [en['users.active'], 'success'],
      [en['users.secondFactorOff'], 'muted'],
    ])
    expect(pills(rows[1]!)).toEqual([
      [en['users.inactive'], 'muted'],
      [en['users.secondFactorOff'], 'muted'],
    ])
    expect(pills(rows[2]!)).toEqual([
      [en['users.active'], 'success'],
      [en['users.secondFactorOn'], 'success'],
    ])
    expect(wrapper.findAll('tbody .ui-badge__dot')).toHaveLength(6)
    wrapper.unmount()
  })

  it('has no column and no action for what the account does not see', async () => {
    const cut = {
      ...schema,
      userFields: ['id', 'username'],
      capabilities: {
        ...schema.capabilities,
        updateUser: { method: 'PATCH', path: '/users/:id' },
        deactivateUser: { method: 'POST', path: '/users/:id/deactivate' },
      },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => cut }))
    unregisterAll.push(
      registerEndpoint('/api/admin/users', {
        method: 'GET',
        handler: () => users.map(({ id, username }) => ({ id, username })),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(3))
    expect(wrapper.findAll('th').map((cell) => cell.text())).toEqual([
      en['users.colUsername'],
      en['users.colSecondFactor'],
      en['a11y.rowActions'],
    ])
    expect(wrapper.findAll('tbody tr')[0]?.findAll('td')).toHaveLength(3)
  })

  it('opens the account a link names and leaves the address at the list', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: { ...schema.capabilities, updateUser: { method: 'PATCH', path: '/users/:id' } },
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers, { route: '/?tab=users&account=u2', attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLInputElement>('form.user-edit input')?.value).toBe('grace'),
    )
    await vi.waitFor(() => expect(useRouter().currentRoute.value.fullPath).toBe('/?tab=users'))
  })

  it('says that the account a link names is gone', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: { ...schema.capabilities, updateUser: { method: 'PATCH', path: '/users/:id' } },
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers, { route: '/?account=u9', attachTo: document.body })
    onTestFinished(() => {
      wrapper.unmount()
      useToast().clear()
    })
    await vi.waitFor(() =>
      expect(useToast().items.map(({ message }) => messageOf(message))).toEqual([en['users.notFound']]),
    )
    expect(document.body.querySelector('form.user-edit')).toBeNull()
  })

  it('names the control characters of an account name, which show nothing', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: { ...schema.capabilities, updateUser: { method: 'PATCH', path: '/users/:id' } },
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/users', { method: 'GET', handler: () => [{ ...users[0], username: 'a\u0007da' }] }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    expect(wrapper.get('tbody tr td').text()).toBe('a[U+0007]da')
    expect(wrapper.get('tbody button').attributes('aria-label')).toBe(
      en['users.rowActions'].replace('{username}', 'a[U+0007]da'),
    )
    wrapper.unmount()
  })

  it('reads the state of each factor from secondFactorStates and marks a factor that is set up but not confirmed as pending', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: {
            ...schema.capabilities,
            secondFactorStates: { method: 'GET', path: '/admin/users/second-factor/states' },
          },
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(
      registerEndpoint('/api/admin/users/second-factor/states', {
        method: 'GET',
        handler: () => ({ u2: 'pending', u3: 'confirmed' }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    const rows = wrapper.findAll('tbody tr')
    const factor = (row: (typeof rows)[number]) =>
      row.findAll('.ui-badge').map((pill) => [pill.text(), pill.attributes('data-variant')])[1]

    expect(factor(rows[0]!)).toEqual([en['users.secondFactorOff'], 'muted'])
    expect(factor(rows[1]!)).toEqual([en['users.secondFactorPending'], 'warning'])
    expect(factor(rows[2]!)).toEqual([en['users.secondFactorOn'], 'success'])
    wrapper.unmount()
  })

  it('shows the list when secondFactorStates fails, with the confirmed accounts from secondFactorUsers and no state for the others', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: {
            ...schema.capabilities,
            secondFactorStates: { method: 'GET', path: '/admin/users/second-factor/states' },
          },
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(
      registerEndpoint('/api/admin/users/second-factor/states', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'broken', code: 'INTERNAL' }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => ['u3'] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(wrapper.find('.ui-alert').exists()).toBe(false)
    expect(rows[2]!.findAll('.ui-badge').map((pill) => pill.text())).toEqual([
      en['users.active'],
      en['users.secondFactorOn'],
    ])
    expect(rows[0]!.findAll('.ui-badge').map((pill) => pill.text())).toEqual([
      en['users.active'],
      en['users.secondFactorUnknown'],
    ])
    expect(rows[1]!.findAll('.ui-badge').map((pill) => pill.text())).toEqual([
      en['users.inactive'],
      en['users.secondFactorUnknown'],
    ])
    expect(wrapper.text()).not.toContain(en['users.secondFactorLoadFailed'])
    wrapper.unmount()
  })

  it('shows the list without a second-factor column but with a hint when no state can be read at all', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: {
            ...schema.capabilities,
            secondFactorStates: { method: 'GET', path: '/admin/users/second-factor/states' },
          },
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(
      registerEndpoint('/api/admin/users/second-factor/states', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'broken', code: 'INTERNAL' }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/users/second-factor', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'broken', code: 'INTERNAL' }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
    expect(wrapper.find('.ui-alert').text()).toContain(en['users.secondFactorLoadFailed'])
    expect(wrapper.find('.ui-alert').text()).toContain(en['error.idSegment'].split('{')[0])
    expect(wrapper.text()).not.toContain(en['users.colSecondFactor'])
    wrapper.unmount()
  })

  it('keeps the table in a region that can scroll and shows each username whole', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/users', { method: 'GET', handler: () => users }))
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers)
    expect(
      wrapper.findAll('.ui-table-scroll tbody tr > td:first-child .record-name--file').map((name) => name.text()),
    ).toEqual(['ada', 'grace', 'linus'])
    expect(wrapper.find('tbody tr > td:first-child .ui-clipped').exists()).toBe(false)
    expect(
      wrapper
        .findAll('tbody .users__date')
        .map((date) => date.element.closest('td')?.classList.contains('ui-table__cell--meta')),
    ).toEqual([true, true, true])
    wrapper.unmount()
  })

  it('offers to try again where the list could not be loaded, and shows it once it can', async () => {
    let failing = true
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/users', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return users
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/users/second-factor', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemUsers, { attachTo: document.body })
    const retry = wrapper.get('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])
    failing = false
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(3))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['system.tabs.users']))
    wrapper.unmount()
  })
})
