import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import SystemMigrations from './SystemMigrations.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { listMigrations: { method: 'GET', path: '/admin/migrations' } },
}

describe('SystemMigrations', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  async function appliedAt(lang: string): Promise<string> {
    document.cookie = `kestrel-admin-lang=${lang}; path=/`
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/migrations', {
      method: 'GET',
      handler: () => ({ pending: [], applied: [{ id: '2026-09-02-example', appliedAt: Date.UTC(2026, 10, 20, 10, 15, 3), documents: 3, durationMs: 12 }] }),
    }))
    await useSchema().load()
    const wrapper = await mountSuspended(SystemMigrations)
    const cell = wrapper.findAll('tbody td').find((td) => td.text().includes('2026') && !td.text().includes('2026-09-02'))
    const text = cell?.text() ?? ''
    wrapper.unmount()
    return text
  }

  it('writes the applied date in the admin language', async () => {
    expect(await appliedAt('de')).toMatch(/^20\.11\.2026, /)
  })

  it('writes it in English when that is the admin language', async () => {
    expect(await appliedAt('en')).toMatch(/^Nov 20, 2026, /)
  })
})
