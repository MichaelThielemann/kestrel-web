import { computed } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdminSchema, ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import DashReplicationAlert from './DashReplicationAlert.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { replicationStatus: { method: 'GET', path: '/admin/replication/status' } },
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const status: ReplicationStatusWithNote = {
  generation: '3',
  lineage: 1,
  shippedFrames: 42,
  lastSyncAt: Date.UTC(2026, 8, 19, 9, 0, 0),
  lastSnapshotAt: Date.UTC(2026, 8, 19, 8, 0, 0),
  lastCheckpointAt: Date.UTC(2026, 8, 19, 9, 30, 0),
  walBytes: 1024,
  pendingRestore: null,
  note: null,
  segmentsSinceSnapshot: 0,
}

describe('DashReplicationAlert', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })

  it('links the fixed line to System › Replication and describes it with a summary in the admin language, with an icon', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({
          ...status,
          note: 'replication/sqlite: no sync has succeeded since 2026-09-19T09:00:00.000Z',
        }),
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    const link = wrapper.get('a')
    expect(link.attributes('href')).toBe('/admin/system?tab=replication')
    expect(link.text()).toBe(en['replication.dashTitle'].replace('{title}', en['replication.noteTitle_one']))
    const detail = wrapper.get(`#${link.attributes('aria-describedby') ?? 'missing'}`)
    expect(detail.text()).toBe(`${en['replication.noteAction']}${en['fix.label']}: ${en['replication.fix.support']}`)
    expect(link.element.contains(detail.element)).toBe(false)
    expect(wrapper.find('svg').exists()).toBe(true)
    wrapper.unmount()
  })

  it('keeps the server text closed behind a details toggle with a copy action', async () => {
    const note = 'replication/sqlite: no sync has succeeded since 2026-09-19T09:00:00.000Z'
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => ({ ...status, note }) }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    const details = wrapper.get('details')
    expect(details.attributes('open')).toBeUndefined()
    expect(details.get('summary').text()).toBe(en['reason.serverMessage'])
    expect(details.get('code').text()).toBe(note)
    expect(details.get('button').attributes('aria-label')).toBe(en['reason.serverMessageCopy'])
    wrapper.unmount()
  })

  it.each([
    ['a stalled sync', 'replication/sqlite: no sync has succeeded since 2026-09-19T09:00:00.000Z'],
    [
      'an empty first start',
      'replication/sqlite: the replica under replica/gen/ held no snapshot at start, so the database started empty; that is expected on a first start',
    ],
  ])('shows %s as a warning with the same summary, never as information', async (_name, note) => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => ({ ...status, note }) }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.get('.dash-replication').classes()).not.toContain('dash__alert--info')
    expect(wrapper.get('a').text()).toBe(
      en['replication.dashTitle'].replace('{title}', en['replication.noteTitle_one']),
    )
    expect(wrapper.get('svg').attributes('data-icon')).toBe('triangle-alert')
    expect(wrapper.get('.replication-note__summary').text()).toBe(en['replication.noteAction'])
    wrapper.unmount()
  })

  it('describes the link with the translated summary of every coded note', async () => {
    const notes = [
      { code: 'empty-start', text: 'first' },
      { code: 'not-yet-known', text: 'second' },
    ]
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, note: 'first; second', notes }),
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    const ids = (wrapper.get('a').attributes('aria-describedby') ?? '').split(' ')
    expect(ids.map((id) => wrapper.get(`[id="${id}"]`).text())).toEqual([
      `${en['replication.notes.empty-start']}${en['fix.label']}: ${en['replication.fix.empty-start']}`,
      `${en['replication.notes.unknown']}${en['fix.label']}: ${en['replication.fix.support']}`,
    ])
    expect(wrapper.findAll('details code').map((c) => c.text())).toEqual(['first', 'second'])
    expect(wrapper.get('svg').attributes('data-icon')).toBe('triangle-alert')
    expect(wrapper.get('.dash-replication').classes()).not.toContain('dash__alert--error')
    expect(wrapper.get('a').text()).toBe(
      en['replication.dashTitle'].replace('{title}', en['replication.noteTitle_other'].replace('{n}', '2')),
    )
    wrapper.unmount()
  })

  it('shows a lost instance lock as an error', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({
          ...status,
          note: 'big; lost',
          notes: [
            { code: 'database-size', text: 'big' },
            { code: 'lock-lost', text: 'lost' },
          ],
        }),
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.get('.dash-replication').classes()).toContain('dash__alert--error')
    expect(wrapper.get('svg').attributes('data-icon')).toBe('circle-x')
    expect(wrapper.get('a').text()).toBe(
      en['replication.dashTitle'].replace('{title}', en['replication.errorTitle_one']),
    )
    expect(wrapper.findAll('.replication-note__summary').map((p) => p.text())).toEqual([
      en['replication.notes.lock-lost'],
      en['replication.notes.database-size'],
    ])
    wrapper.unmount()
  })

  it('shows of an unused replica the first sentence and how long it is kept, and nothing to act on here', async () => {
    const text =
      'the database file x was missing; the backup holds the data of 2026-03-04T05:06:07.000Z; run kestrel restore --generation 20261223T104816Z-ab of kestrel-ops; retention keeps it at least until 2026-03-07T00:00:00.000Z'
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, note: text, notes: [{ code: 'replica-unused', text }] }),
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    const detail = wrapper.get(`[id="${wrapper.get('a').attributes('aria-describedby') ?? 'missing'}"]`)
    expect(detail.text()).toContain(en['replication.note.untilRestart'])
    expect(wrapper.find('dl').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('20261223T104816Z-ab')
    for (const selector of ['ol', 'h3', 'details', 'button']) expect(wrapper.find(selector).exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows what a note says about stored content here too', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, note: 'x', notes: [{ code: 'restore-rejected', text: 'x' }] }),
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.text()).toContain(en['replication.effect.restore-rejected'])
    wrapper.unmount()
  })

  it('renders nothing for an empty list of notes', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, note: null, notes: [] }),
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.find('a').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['a null note', { ...status, note: null }],
    ['a status from a kestrel without the field', status],
  ])('renders nothing for %s', async (_name, body) => {
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => body }))

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.find('p').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders nothing when a consumer excluded the pipeline', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 404
          return { error: 'not found', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.find('p').exists()).toBe(false)
    wrapper.unmount()
  })

  it('reports any other load error as an alert', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(DashReplicationAlert)
    expect(wrapper.get('[role="alert"]').text()).toMatch(/Error ID\s[0-9a-f]{12}/)
    expect(wrapper.get('[role="alert"]').classes()).toEqual(
      expect.arrayContaining(['ui-alert--error', 'ui-alert--band']),
    )
    wrapper.unmount()
  })
})
