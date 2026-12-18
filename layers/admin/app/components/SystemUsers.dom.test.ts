import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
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
    const pills = (row: (typeof rows)[number]) => row.findAll('.ui-badge').map((pill) => [pill.text(), pill.attributes('data-variant')])

    expect(pills(rows[0]!)).toEqual([[en['users.active'], 'success'], [en['users.secondFactorOff'], 'muted']])
    expect(pills(rows[1]!)).toEqual([[en['users.inactive'], 'muted'], [en['users.secondFactorOff'], 'muted']])
    expect(pills(rows[2]!)).toEqual([[en['users.active'], 'success'], [en['users.secondFactorOn'], 'success']])
    expect(wrapper.findAll('tbody .ui-badge__dot')).toHaveLength(6)
    wrapper.unmount()
  })
})
