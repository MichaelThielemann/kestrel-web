import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import SystemMigrations from './SystemMigrations.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMigrations: { method: 'GET', path: '/admin/migrations' },
    applyMigrations: { method: 'POST', path: '/admin/migrations/apply' },
  },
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
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', {
        method: 'GET',
        handler: () => ({
          pending: [],
          applied: [
            { id: '2026-09-02-example', appliedAt: Date.UTC(2026, 10, 20, 10, 15, 3), documents: 3, durationMs: 12 },
          ],
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemMigrations)
    const cell = wrapper
      .findAll('tbody td')
      .find((td) => td.text().includes('2026') && !td.text().includes('2026-09-02'))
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

  async function mountPending(pending: { id: string; collection: string }[]) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', { method: 'GET', handler: () => ({ pending, applied: [] }) }),
    )
    await useSchema().load()
    return mountSuspended(SystemMigrations, { attachTo: document.body })
  }

  it('names the collection of a pending migration as the rest of the admin names it', async () => {
    const labelled = {
      ...schema,
      collections: [{ name: 'pages', label: { singular: 'Page', plural: 'Pages' }, mode: 'multi', fields: {} }],
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => labelled }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', {
        method: 'GET',
        handler: () => ({ pending: [{ id: 'a', collection: 'pages' }], applied: [] }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemMigrations)
    expect(wrapper.findAll('tbody td').map((td) => td.text())).toEqual(['a', 'Pages'])
    wrapper.unmount()
  })

  it('counts the pending migrations in the head of their panel and offers applying them as its primary action', async () => {
    const wrapper = await mountPending([
      { id: 'a', collection: 'pages' },
      { id: 'b', collection: 'blog' },
    ])
    const head = wrapper.get('.ui-panel__head')
    expect(head.get('.ui-badge').text()).toBe('2 pending')
    expect(head.get('.ui-badge').attributes('data-variant')).toBe('warning')
    expect(head.get('button.ui-button--primary').text()).toBe(en['migrations.apply'])
    wrapper.unmount()
  })

  it('says it is up to date when nothing is pending and disables both actions', async () => {
    const wrapper = await mountPending([])
    const head = wrapper.get('.ui-panel__head')
    expect(head.get('.ui-badge').text()).toBe(en['migrations.pillCurrent'])
    expect(wrapper.text()).not.toContain(en['migrations.applyEffect'])
    expect(head.findAll('button').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    wrapper.unmount()
  })

  it('prints that applying cannot be undone and confirms with a danger button', async () => {
    const wrapper = await mountPending([{ id: 'a', collection: 'pages' }])
    expect(wrapper.text()).toContain(en['migrations.applyEffect'])
    await wrapper.get('.ui-panel__head button.ui-button--primary').trigger('click')
    await vi.waitFor(() =>
      expect(document.querySelector('.ui-dialog__content .ui-button--danger-primary')).not.toBeNull(),
    )
    wrapper.unmount()
  })

  it.each([
    [
      'names how many migrations it applies',
      [
        { id: 'a', collection: 'pages' },
        { id: 'b', collection: 'blog' },
      ],
      'Apply 2 migrations',
    ],
    ['says only the verb for one migration', [{ id: 'a', collection: 'pages' }], 'Apply'],
  ])('%s on the confirming button', async (_case, pending, label) => {
    const wrapper = await mountPending(pending)
    await wrapper.get('.ui-panel__head button.ui-button--primary').trigger('click')

    await vi.waitFor(() =>
      expect(document.querySelector('.ui-dialog__content .ui-button--danger-primary')?.textContent?.trim()).toBe(label),
    )
    wrapper.unmount()
  })

  it('shows an empty state instead of an empty table when nothing is pending', async () => {
    const wrapper = await mountPending([])
    expect(wrapper.find('.ui-empty').text()).toContain(en['migrations.noPending'])
    wrapper.unmount()
  })

  it('offers to try again when the migrations could not be loaded, and shows them once it can', async () => {
    let failing = true
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return { pending: [], applied: [] }
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemMigrations, { attachTo: document.body })
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])

    failing = false
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('ui-panel__title')).toBe(true))
    wrapper.unmount()
  })

  it('keeps the focus on the retry button through a second failure', async () => {
    let asked = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', {
        method: 'GET',
        handler: (event) => {
          asked += 1
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemMigrations, { attachTo: document.body })
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')

    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(asked).toBe(2))
    await vi.waitFor(() => expect(retry.attributes('aria-disabled')).toBeUndefined())
    expect(document.activeElement).toBe(retry.element)
    wrapper.unmount()
  })

  it('takes migrations it finds applied out of the areas the rail counts', async () => {
    const { useSystemAttention } = await import('../composables/useSystemAttention')
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', { method: 'GET', handler: () => ({ pending: [], applied: [] }) }),
    )
    await useSchema().load()
    useSystemAttention()
      .begin('migrations')
      .answer({ applied: [], pending: [{ id: 'a', collection: 'pages' }] })
    expect(useSystemAttention().areas.value).toEqual(['migrations'])

    const wrapper = await mountSuspended(SystemMigrations)
    await vi.waitFor(() => expect(useSystemAttention().areas.value).toEqual([]))
    wrapper.unmount()
  })

  it.each([
    [404, []],
    [500, ['migrations']],
  ] as const)('reports a load that answers %i to the areas the rail counts', async (status, left) => {
    const { useSystemAttention } = await import('../composables/useSystemAttention')
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = status
          return { error: 'boom', code: status === 404 ? 'NOT_FOUND' : 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()
    useSystemAttention()
      .begin('migrations')
      .answer({ applied: [], pending: [{ id: 'a', collection: 'pages' }] })

    const wrapper = await mountSuspended(SystemMigrations)
    await vi.waitFor(() => expect(wrapper.find('.ui-alert').exists()).toBe(true))
    expect(useSystemAttention().areas.value).toEqual([...left])
    if (status === 500)
      expect(
        useState<{ migrations?: { failures: number } }>('kestrel-admin-system-order').value.migrations?.failures,
      ).toBe(1)
    wrapper.unmount()
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })
})
