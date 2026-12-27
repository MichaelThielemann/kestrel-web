import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import type { VueWrapper } from '@vue/test-utils'
import UiDatePicker from './ui/DatePicker.vue'
import SystemReplication from './SystemReplication.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    replicationStatus: { method: 'GET', path: '/admin/replication/status' },
    replicationPoints: { method: 'GET', path: '/admin/replication/points' },
    replicationSnapshot: { method: 'POST', path: '/admin/replication/snapshot' },
    replicationRestore: { method: 'POST', path: '/admin/replication/restore' },
  },
}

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

async function enterTime(wrapper: VueWrapper, iso: string) {
  await wrapper.getComponent(UiDatePicker).setValue(iso)
}

function findDialogButton(label: string): Promise<HTMLButtonElement> {
  return vi.waitFor(() => {
    const button = [...document.querySelectorAll('.ui-dialog__content button')].find(
      (candidate) => candidate.textContent?.trim() === label,
    )
    if (!(button instanceof HTMLButtonElement)) throw new Error(`the dialog button "${label}" is not open yet`)
    return button
  })
}

function findDialogRestoreButton(): Promise<HTMLButtonElement> {
  return findDialogButton(en['replication.restore'])
}

describe('SystemReplication', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('lists the restore points when the caller has replicationPoints', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/points', {
        method: 'GET',
        handler: () => [{ kind: 'snapshot', key: 's1', generation: 3, at: Date.now() }],
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.find('.ui-table-scroll').exists()).toBe(true)
    expect(wrapper.get('.replication__points table').classes()).toContain('ui-table--stack')
    expect(wrapper.get('.replication__restore .ui-button__icon').attributes('data-icon')).toBe('rotate-ccw')
    expect(wrapper.get('.ui-table__actions .ui-button__icon').attributes('data-icon')).toBe('rotate-ccw')
    wrapper.unmount()
  })

  it('shows the status stats without an error when the caller lacks replicationPoints', async () => {
    const splitSchema: AdminSchema = {
      ...schema,
      capabilities: { replicationStatus: { method: 'GET', path: '/admin/replication/status' } },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => splitSchema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    expect(wrapper.text()).toContain(String(status.generation))
    expect(wrapper.find('.ui-table-scroll').exists()).toBe(false)
    wrapper.unmount()
  })

  it('names the replication state in the head of the status panel and keeps the snapshot as its primary action', async () => {
    let current: ReplicationStatusWithNote = { ...status, note: 'replication/sqlite: no sync has succeeded' }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => current }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const noted = await mountSuspended(SystemReplication)
    const head = noted.get('.ui-panel__head')
    expect(head.get('.ui-badge').text()).toBe(en['replication.pillNote'])
    expect(head.get('button.ui-button--primary').text()).toBe(en['replication.snapshotNow'])
    noted.unmount()

    current = { ...status, note: 'b', notes: [{ code: 'lock-lost', text: 'b' }] }
    const failing = await mountSuspended(SystemReplication)
    expect(failing.get('.ui-panel__head .ui-badge').text()).toBe(en['replication.pillError'])
    expect(failing.get('.ui-panel__head .ui-badge').attributes('data-variant')).toBe('danger')
    failing.unmount()

    current = { ...status, note: null }
    const quiet = await mountSuspended(SystemReplication)
    expect(quiet.get('.ui-panel__head .ui-badge').text()).toBe(en['replication.pillOk'])
    expect(quiet.get('.ui-panel__head .ui-badge').attributes('data-variant')).toBe('success')
    quiet.unmount()
  })

  it('shows the replication note as a warning, and no warning without one', async () => {
    let current: ReplicationStatusWithNote = {
      ...status,
      note: 'replication/sqlite: no sync has succeeded since 2026-09-19T09:00:00.000Z; the last one failed: 503',
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => current }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const noted = await mountSuspended(SystemReplication)
    const alert = noted.get('.replication__note')
    expect(alert.classes()).toContain('ui-alert--warning')
    expect(alert.text()).toContain(en['replication.noteTitle_one'])
    expect(alert.text()).toContain('the last one failed: 503')
    noted.unmount()

    for (const quiet of [{ ...status, note: null }, status]) {
      current = quiet
      const wrapper = await mountSuspended(SystemReplication)
      expect(wrapper.find('.replication__note').exists()).toBe(false)
      wrapper.unmount()
    }
  })

  it('shows a note about an empty first start as a warning with the same title as the overview, never as information', async () => {
    const note =
      'replication/sqlite: the replica under replica/gen/ held no snapshot at start, so the database started empty; that is expected on a first start'
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => ({ ...status, note }) }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)
    const alert = wrapper.get('.replication__note')
    expect(alert.classes()).toContain('ui-alert--warning')
    expect(alert.classes()).not.toContain('ui-alert--info')
    expect(alert.text()).toContain(en['replication.noteTitle_one'])
    expect(alert.text()).toContain(en['replication.noteAction'])
    wrapper.unmount()
  })

  it('shows one warning for a staged restore and a note, the staged restore line above the note', async () => {
    const staged: ReplicationStatusWithNote = {
      ...status,
      pendingRestore: '/data/kestrel.db.restore',
      note: 'replication/sqlite: a restore is prepared',
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => staged }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.findAll('.ui-alert--warning')).toHaveLength(1)
    const text = wrapper.get('.replication__note').text()
    expect(text).toContain(en['replication.noteTitle_other'].replace('{n}', '2'))
    expect(text).toContain('A restore is staged: /data/kestrel.db.restore.')
    expect(text.indexOf('a restore is prepared')).toBeGreaterThan(text.indexOf('A restore is staged'))
    wrapper.unmount()
  })

  it('shows each coded note with its own translated summary in one warning, the server text behind its details', async () => {
    const notes = [
      {
        code: 'empty-start',
        text: 'replication/sqlite: the replica held no snapshot at start, so the database started empty',
      },
      { code: 'sync-behind', text: 'replication/sqlite: no sync has succeeded for 3 intervals' },
      { code: 'disk-on-fire', text: 'replication/sqlite: a hint this admin does not know' },
    ]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, note: notes.map((n) => n.text).join('; '), notes }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)
    const alert = wrapper.get('.replication__note')
    expect(wrapper.findAll('.replication__note')).toHaveLength(1)
    expect(alert.classes()).toContain('ui-alert--warning')
    expect(alert.text()).toContain(en['replication.noteTitle_other'].replace('{n}', '3'))
    expect(alert.findAll('.replication-note__summary').map((p) => p.text())).toEqual([
      en['replication.notes.empty-start'],
      `${en['replication.notes.sync-behind']} ${en['replication.effect.sync-behind']}`,
      en['replication.notes.unknown'],
    ])
    expect(alert.findAll('details code').map((c) => c.text())).toEqual(notes.map((n) => n.text))
    expect(alert.findAll('details').every((d) => d.attributes('open') === undefined)).toBe(true)
    wrapper.unmount()
  })

  it('gives the note of an unused replica headings, the facts to write down, and numbered steps with the command alone', async () => {
    const generation = '20261223T104816Z-ab'
    const text = `the backup holds the data of 2026-03-04T05:06:07.000Z; run kestrel restore --generation ${generation} of kestrel-ops; retention keeps it at least until 2026-03-07T00:00:00.000Z`
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, note: text, notes: [{ code: 'replica-unused', text }] }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)
    const alert = wrapper.get('.replication__note')
    expect(alert.findAll('dt').map((term) => term.text())).toEqual([
      en['replication.generation'],
      en['replication.note.keptUntil'],
    ])
    expect(alert.attributes('role')).toBe('note')
    expect(wrapper.get('.replication__announce[role="status"]').text()).toBe(en['replication.errorTitle_one'])
    expect(alert.get('dd code').text()).toBe(generation)
    const guide = alert.get('details.replication-body__guide')
    expect(guide.attributes('open')).toBeUndefined()
    expect(guide.get('summary').text()).toBe(en['replication.note.guide'])
    expect(guide.get('h3').text()).toBe(en['replication.replicaUnused.title'])
    expect(alert.findAll('h4').map((heading) => heading.text())).toEqual([
      en['replication.note.sameDisk'],
      en['replication.note.ephemeralDisk'],
    ])
    expect(alert.findAll('ol').map((list) => list.findAll('li').length)).toEqual([5, 3])
    expect(alert.get('ol li .replication-command').text()).toBe(`kestrel restore --generation ${generation}`)
    expect(guide.text().indexOf(en['replication.replicaUnused.loses'])).toBeGreaterThanOrEqual(0)
    expect(guide.text().indexOf(en['replication.replicaUnused.loses'])).toBeLessThan(
      guide.text().indexOf(en['replication.note.sameDisk']),
    )
    expect(alert.text().split(en['replication.replicaUnused.loses'])).toHaveLength(2)
    expect(alert.text()).toContain(en['replication.note.untilRestart'])
    expect(guide.text()).not.toContain(en['replication.note.untilRestart'])
    expect(alert.findAll('button').map((button) => button.attributes('aria-label'))).toEqual(
      expect.arrayContaining([
        en['replication.note.copy'].replace('{name}', en['replication.generation']),
        en['replication.note.copy'].replace(
          '{name}',
          en['replication.note.commandFor'].replace('{title}', en['replication.replicaUnused.title']),
        ),
      ]),
    )
    wrapper.unmount()
  })

  it('shows a lost instance lock in an error box above a box with the warnings, each titled for its tone', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({
          ...status,
          note: 'b; a',
          notes: [
            { code: 'database-size', text: 'a' },
            { code: 'lock-lost', text: 'b' },
          ],
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)
    const [error, warning] = wrapper.findAll('.replication__note')
    expect(error!.classes()).toContain('ui-alert--error')
    expect(error!.text()).toContain(en['replication.errorTitle_one'])
    expect(error!.text()).toContain(en['replication.notes.lock-lost'])
    expect(error!.text()).not.toContain(en['replication.notes.database-size'])
    expect(warning!.classes()).toContain('ui-alert--warning')
    expect(warning!.text()).toContain(en['replication.noteTitle_one'])
    expect(warning!.text()).toContain(en['replication.notes.database-size'])
    wrapper.unmount()
  })

  it('shows the staged restore line alone when there is no note', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, pendingRestore: '/data/kestrel.db.restore', note: null }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.findAll('.ui-alert--warning')).toHaveLength(1)
    expect(wrapper.get('.ui-alert--warning').text()).toBe(
      `${en['replication.noteTitle_one']}${en['replication.pendingRestore'].replace('{file}', '/data/kestrel.db.restore').replace('{command}', 'kestrel restore --at <time>')}`,
    )
    expect(wrapper.get('.ui-alert--warning code.replication-command').text()).toBe('kestrel restore --at <time>')
    wrapper.unmount()
  })

  it('still shows the status and its note when only the restore points fail to load', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({
          ...status,
          note: 'replication/sqlite: no sync has succeeded since 2026-09-19T09:00:00.000Z',
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/points', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 500
          return { error: 'store unreachable', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.get('.replication__note').text()).toContain('no sync has succeeded')
    expect(wrapper.get('.ui-alert--error').text()).toContain(en['replication.pointsLoadError'].slice(0, -1))
    expect(wrapper.text()).toContain(String(status.generation))
    expect(wrapper.find('.ui-table-scroll').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each(['status', 'points'] as const)(
    'offers to try again where the %s could not be loaded, and shows them once it can',
    async (part) => {
      let failing = true
      const answer = <T>(value: T, of: 'status' | 'points') => ({
        method: 'GET' as const,
        handler: (event: { node: { res: { statusCode: number } } }) => {
          if (!failing || part !== of) return value
          event.node.res.statusCode = 500
          return { error: 'store unreachable', code: 'INTERNAL', retryable: false }
        },
      })
      unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
      unregisterAll.push(registerEndpoint('/api/admin/replication/status', answer(status, 'status')))
      unregisterAll.push(registerEndpoint('/api/admin/replication/points', answer([], 'points')))
      await useSchema().load()

      const wrapper = await mountSuspended(SystemReplication)
      const retry = wrapper.get('.ui-alert--error .ui-alert__actions button')
      expect(retry.text()).toBe(en['common.retry'])
      failing = false
      await retry.trigger('click')

      await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
      expect(wrapper.text()).toContain(en['replication.noPoints'])
      wrapper.unmount()
    },
  )

  it('restores to no time from before while the typed date does not exist', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()
    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    const locked = () => wrapper.get('.replication__restore').attributes('disabled') !== undefined
    const type = async (part: string, digits: string) => {
      for (const key of digits) await wrapper.get(`[data-date-part="${part}"]`).trigger('keydown', { key })
    }
    await type('day', '29')
    await type('month', '02')
    await type('year', '2028')
    const time = wrapper.get<HTMLInputElement>('.ui-datepicker__clock input')
    await time.setValue('09:30')
    await time.trigger('blur')
    expect(locked()).toBe(false)
    wrapper.get<HTMLElement>('[data-date-part="year"]').element.focus()
    await type('year', '2027')
    expect(locked()).toBe(true)
    wrapper.unmount()
  })

  it('points to the restore command next to Restore to time', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    const hint = wrapper.find('.replication__restore-hint')
    expect(hint.exists()).toBe(true)
    expect(hint.find('code.replication-command').text()).toBe('kestrel restore --at <time>')
    expect(hint.text()).toMatch(/ephemeral disk/i)
    expect(wrapper.get('.replication__restore-row').element.contains(hint.element)).toBe(false)

    expect(wrapper.text()).toContain(en['replication.restoreEffect'])
    expect(wrapper.text()).toContain(en['replication.restoreScope'])
    await wrapper
      .get(`button[aria-label="${en['field.helpFor'].replace('{name}', en['replication.restoreTitle'])}"]`)
      .trigger('click')
    await vi.waitFor(() =>
      expect(document.querySelector('.ui-field-help__text')?.textContent).toContain(en['replication.restoreHintScope']),
    )
    expect(document.querySelector('.ui-field-help__text')?.textContent).toContain(en['replication.restoreHint'])
    wrapper.unmount()
  })

  it('prints that changes after the chosen time are lost, and the empty point list as an empty state', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.get('.replication__effect').text()).toBe(en['replication.restoreEffect'])
    expect(wrapper.get('.ui-empty').text()).toContain(en['replication.noPoints'])
    wrapper.unmount()
  })

  it('shows no restore hint when the caller cannot restore', async () => {
    const readOnly: AdminSchema = {
      ...schema,
      capabilities: {
        replicationStatus: { method: 'GET', path: '/admin/replication/status' },
        replicationPoints: { method: 'GET', path: '/admin/replication/points' },
      },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => readOnly }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.find('.replication__restore-hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('leaves the staged-restore line out while the result of the restore it came from is shown, and words the result without a time when there is none', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: () => ({ ...status, pendingRestore: 'db.snap', note: null }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/restore', {
        method: 'POST',
        handler: () => ({ generation: '3', at: null, file: 'db.snap', restartRequired: true }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    expect(wrapper.findAll('.ui-alert--warning')).toHaveLength(1)
    await enterTime(wrapper, '2026-09-19T09:00')
    await wrapper.find('.replication__restore').trigger('click')
    const confirm = await findDialogRestoreButton()
    confirm.click()
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--success').exists()).toBe(true))

    expect(wrapper.findAll('.ui-alert--warning')).toHaveLength(0)
    const success = wrapper.get('.ui-alert--success').text()
    expect(success).not.toContain('(—)')
    expect(success).toContain('with the time you want: kestrel restore --at <time>')
    wrapper.unmount()
  })

  it('moves focus to the staged restore result so keyboard and screen reader users reach it', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/restore', {
        method: 'POST',
        handler: () => ({
          generation: '3',
          at: Date.UTC(2026, 8, 19, 9, 0, 0),
          file: 'db.snap',
          restartRequired: true,
        }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    await enterTime(wrapper, '2026-09-19T09:00')
    await wrapper.find('.replication__restore').trigger('click')
    const confirm = await findDialogRestoreButton()
    const delays = spyOnTimer('setTimeout', 'revealResult')
    confirm.click()
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--success').exists()).toBe(true))

    const success = wrapper.find('.ui-alert--success')
    expect(success.attributes('tabindex')).toBe('-1')
    expect(success.text()).toContain('On the same disk, restart the server to apply it')
    expect(success.text()).toContain(
      'On an ephemeral disk a restart does not apply it; run this instead: kestrel restore --at 2026-09-19T09:00:00Z',
    )
    expect(success.findAll('code.replication-code').map((code) => code.text())).toEqual(['3', 'db.snap'])
    expect(success.get('code.replication-command').text()).toBe('kestrel restore --at 2026-09-19T09:00:00Z')
    await vi.waitFor(() => expect(document.activeElement).toBe(success.element))
    expect(delays()).toContain(0)
    wrapper.unmount()
  })

  it('writes dates and sizes in the admin language, not in the browser language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })

    expect(wrapper.text()).toContain('1,0 KB')
    expect(wrapper.text()).toContain('19.09.2026')
    wrapper.unmount()
  })

  it('names the time zone of the entered time in the confirmation', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    await enterTime(wrapper, '2026-09-19T09:00')
    await wrapper.find('.replication__restore').trigger('click')
    const dialog = await vi.waitFor(() => {
      const el = document.querySelector('.ui-dialog__content')
      if (!el) throw new Error('the confirmation is not open yet')
      return el
    })
    const zone = new Intl.DateTimeFormat('en', { timeZoneName: 'short' })
      .formatToParts(new Date(2026, 8, 19, 9))
      .find((part) => part.type === 'timeZoneName')?.value
    expect(zone).toBeTruthy()
    expect(dialog.textContent).toContain(`9:00:00 AM ${zone}`)
    expect(dialog.textContent).toContain(en['replication.restoreScope'])
    expect(dialog.textContent).toContain(
      'On the same disk, a restart of the server applies the restore; on an ephemeral disk a restart does not',
    )
    expect(dialog.textContent).toContain(
      `kestrel restore --at ${new Date(2026, 8, 19, 9).toISOString().replace('.000Z', 'Z')}`,
    )
    wrapper.unmount()
  })

  it('opens the picker for the restore time in the admin language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication)

    expect(wrapper.getComponent(UiDatePicker).props('locale')).toBe('de')
    wrapper.unmount()
  })

  it('asks before restoring to an entered time and sends nothing on cancel', async () => {
    const bodies: unknown[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/restore', {
        method: 'POST',
        handler: async (event) => {
          bodies.push(boundaryCast<unknown>(await readBody(event), 'json'))
          return { generation: '3', at: 0, file: 'db.snap', restartRequired: true }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    await enterTime(wrapper, '2026-09-19T09:00')
    await wrapper.find('.replication__restore').trigger('click')

    const dialog = await vi.waitFor(() => {
      const el = document.querySelector('.ui-dialog__content')
      if (!el) throw new Error('the confirmation is not open yet')
      return el
    })
    expect(dialog.textContent).toContain(en['replication.restoreToTime'])
    expect(dialog.textContent).toMatch(/Changes after .+ are lost\./)
    expect(bodies).toEqual([])

    const cancel = await findDialogButton(en['common.cancel'])
    cancel.click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).toBeNull())

    expect(bodies).toEqual([])
    expect(wrapper.find('.ui-alert--success').exists()).toBe(false)
    wrapper.unmount()
  })

  it("restores a table row to that row's point in time, not to the newest state of its generation", async () => {
    const snapshotAt = Date.UTC(2026, 8, 19, 8, 0, 0)
    const walAt = Date.UTC(2026, 8, 19, 8, 30, 0)
    const bodies: unknown[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/points', {
        method: 'GET',
        handler: () => [
          { kind: 'snapshot', key: 's1', generation: '3', at: snapshotAt },
          { kind: 'wal', key: 'w1', generation: '3', at: walAt },
        ],
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/restore', {
        method: 'POST',
        handler: async (event) => {
          bodies.push(boundaryCast<unknown>(await readBody(event), 'json'))
          return { generation: '3', at: snapshotAt, file: 'db.snap', restartRequired: true }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    const rowButtons = wrapper.findAll(`button[aria-label="${en['replication.restoreToPoint']}"]`)
    expect(rowButtons.length).toBe(2)
    await rowButtons[0]!.trigger('click')
    const confirm = await findDialogRestoreButton()
    confirm.click()
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--success').exists()).toBe(true))

    expect(bodies).toEqual([{ generation: '3', at: snapshotAt }])
    wrapper.unmount()
  })

  it('names the exact instant of a picked restore point in the dialog and the command, milliseconds included', async () => {
    const at = Date.UTC(2026, 8, 19, 9, 0, 0, 5)
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => status }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/points', {
        method: 'GET',
        handler: () => [{ kind: 'snapshot', key: 's1', generation: '3', at }],
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    await wrapper.get(`button[aria-label="${en['replication.restoreToPoint']}"]`).trigger('click')
    const dialog = await vi.waitFor(() => {
      const el = document.querySelector('.ui-dialog__content')
      if (!el) throw new Error('the confirmation is not open yet')
      return el
    })
    expect(dialog.textContent).toContain('kestrel restore --at 2026-09-19T09:00:00.005Z')
    expect(dialog.textContent).toMatch(/:00\.005/)
    wrapper.unmount()
  })

  it('puts the focus on the panel when a retry ends in a replication that is not there', async () => {
    let answer = 500
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/replication/status', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = answer
          return answer === 404
            ? { error: 'not found', code: 'NOT_FOUND', retryable: false }
            : { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
    await useSchema().load()
    const wrapper = await mountSuspended(SystemReplication, { attachTo: document.body })
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')

    answer = 404
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['replication.notAvailable']))
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('ui-panel__title')).toBe(true))
    wrapper.unmount()
  })

  describe('a snapshot that would take the place of a newer generation', () => {
    const at = Date.UTC(2026, 8, 19, 9, 45, 0)
    const listedAt = Date.UTC(2026, 8, 19, 10, 0, 0)
    const newer = (generation: string, origin = 'other-process') => ({
      replicaChecked: true,
      listedAt,
      generation,
      at,
      origin,
    })
    const none = { replicaChecked: true, listedAt, generation: null }

    interface Answers {
      status?: object
      later?: () => unknown
      refusals?: { generation: string; at: number; origin: string }[]
    }

    async function ask({ status: fields = {}, later, refusals = [] }: Answers) {
      const sent: unknown[] = []
      let reads = 0
      const pending = [...refusals]
      unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
      unregisterAll.push(
        registerEndpoint('/api/admin/replication/status', {
          method: 'GET',
          handler: () => (reads++ > 0 && later !== undefined ? later() : { ...status, ...fields }),
        }),
      )
      unregisterAll.push(registerEndpoint('/api/admin/replication/points', { method: 'GET', handler: () => [] }))
      unregisterAll.push(
        registerEndpoint('/api/admin/replication/snapshot', {
          method: 'POST',
          handler: async (event) => {
            sent.push(await readBody(event))
            const details = pending.shift()
            if (details === undefined) return { generation: '4', bytes: 10 }
            event.node.res.statusCode = 409
            return {
              error: 'the replica holds a newer generation',
              code: 'NEWER_GENERATION',
              retryable: false,
              details,
            }
          },
        }),
      )
      await useSchema().load()
      const wrapper = await mountSuspended(SystemReplication)
      await wrapper.get('button.ui-button--primary').trigger('click')
      return { wrapper, sent }
    }

    const dialogText = () => document.querySelector('.ui-dialog__content')?.textContent ?? ''

    async function findUnlockedConfirm(): Promise<HTMLButtonElement> {
      await vi.waitFor(() => expect(dialogText()).toContain(en['replication.snapshotArrived']))
      return vi.waitFor(
        async () => {
          const button = await findDialogButton(en['replication.snapshotNow'])
          expect(button.disabled).toBe(false)
          return button
        },
        { timeout: 3000 },
      )
    }

    it.each([
      ['other-process', 'replication.snapshotNewer.other-process', 'replication.snapshotCondition.other-process'],
      ['placed-restore', 'replication.snapshotNewer.placed-restore', 'replication.snapshotCondition.placed-restore'],
      ['something-later', 'replication.snapshotNewer.unknown', 'replication.snapshotCondition.unknown'],
    ] as const)(
      'asks first about a newer generation of origin %s, with its time, and sends its name once confirmed',
      async (origin, lead, condition) => {
        const { wrapper, sent } = await ask({ status: { newerGeneration: newer('g9', origin) } })
        const confirm = await findDialogButton(en['replication.snapshotNow'])

        expect(dialogText()).toContain(en['replication.snapshotConfirmTitle'])
        expect(dialogText()).toContain(en[lead].split('{at}')[0])
        expect(dialogText()).toContain('2026')
        expect(dialogText()).not.toContain('{at}')
        expect(dialogText()).toContain(en['replication.snapshotEffect'])
        expect(dialogText()).toContain(en[condition])
        expect(sent).toEqual([])
        confirm.click()
        await vi.waitFor(() => expect(sent).toEqual([{ expectedNewerGeneration: 'g9' }]))
        wrapper.unmount()
      },
    )

    it('takes none when the question is cancelled', async () => {
      const { wrapper, sent } = await ask({ status: { newerGeneration: newer('g9') } })
      const cancel = await findDialogButton(en['common.cancel'])

      cancel.click()
      await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).toBeNull())
      expect(sent).toEqual([])
      wrapper.unmount()
    })

    it('asks about a generation that came while the page was open', async () => {
      const { wrapper, sent } = await ask({
        status: { newerGeneration: none },
        later: () => ({ ...status, newerGeneration: newer('g9') }),
      })

      await findDialogButton(en['replication.snapshotNow'])
      expect(sent).toEqual([])
      wrapper.unmount()
    })

    it.each([
      ['there is no newer generation', none],
      ['the replica was not checked', { replicaChecked: false, reason: 'listing-slow' }],
    ])('asks nothing and sends null when %s, also with a note about another writer', async (_, newerGeneration) => {
      const { wrapper, sent } = await ask({
        status: { newerGeneration, note: 'x', notes: [{ code: 'restore-elsewhere', text: 'x' }] },
      })

      await vi.waitFor(() => expect(sent).toEqual([{ expectedNewerGeneration: null }]))
      expect(document.querySelector('.ui-dialog__content')).toBeNull()
      wrapper.unmount()
    })

    it('asks with the facts of a refusal, shows no error and sends the newer name once confirmed', async () => {
      const { wrapper, sent } = await ask({
        status: { newerGeneration: none },
        refusals: [{ generation: 'g11', at, origin: 'placed-restore' }],
      })
      const confirm = await findUnlockedConfirm()

      expect(dialogText()).toContain(en['replication.snapshotCondition.placed-restore'])
      expect(document.body.textContent).not.toContain(en['replication.snapshotFailed'])
      confirm.click()
      await vi.waitFor(() =>
        expect(sent).toEqual([{ expectedNewerGeneration: null }, { expectedNewerGeneration: 'g11' }]),
      )
      await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).toBeNull())
      wrapper.unmount()
    })

    it('keeps asking when yet another generation refuses the confirmed one', async () => {
      const { wrapper, sent } = await ask({
        status: { newerGeneration: newer('g9') },
        refusals: [{ generation: 'g12', at, origin: 'placed-restore' }],
      })

      const confirm = await findDialogButton(en['replication.snapshotNow'])
      expect(dialogText()).not.toContain(en['replication.snapshotArrived'])
      confirm.click()
      const again = await findUnlockedConfirm()
      again.click()
      await vi.waitFor(() =>
        expect(sent).toEqual([{ expectedNewerGeneration: 'g9' }, { expectedNewerGeneration: 'g12' }]),
      )
      wrapper.unmount()
    })

    it('lets quick clicks confirm nothing that came with a refusal, and puts the focus on cancel', async () => {
      const { wrapper, sent } = await ask({
        status: { newerGeneration: newer('g9') },
        refusals: [{ generation: 'g12', at, origin: 'other-process' }],
      })
      const confirm = await findDialogButton(en['replication.snapshotNow'])

      confirm.click()
      await vi.waitFor(() => expect(dialogText()).toContain(en['replication.snapshotArrived']))
      const again = await findDialogButton(en['replication.snapshotNow'])
      again.click()
      again.click()
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(sent).toEqual([{ expectedNewerGeneration: 'g9' }])
      expect(again.disabled).toBe(true)
      await vi.waitFor(async () => expect(document.activeElement).toBe(await findDialogButton(en['common.cancel'])))
      wrapper.unmount()
    })

    it('asks nothing and expects nothing while this process has written no generation', async () => {
      const { wrapper, sent } = await ask({ status: { generation: null, newerGeneration: newer('g9') } })

      await vi.waitFor(() => expect(sent).toHaveLength(1))
      expect(sent[0]).toBeUndefined()
      expect(document.querySelector('.ui-dialog__content')).toBeNull()
      wrapper.unmount()
    })

    it('takes no snapshot and shows the load error when the status cannot be read again', async () => {
      const { wrapper, sent } = await ask({
        later: () => {
          throw new Error('down')
        },
      })

      await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
      expect(wrapper.get('.ui-alert--error').text()).toContain(en['replication.loadError'])
      expect(wrapper.find('.ui-alert--error .ui-alert__actions button').text()).toBe(en['common.retry'])
      expect(document.querySelector('.ui-dialog__content')).toBeNull()
      expect(sent).toEqual([])
      wrapper.unmount()
    })
  })
})
