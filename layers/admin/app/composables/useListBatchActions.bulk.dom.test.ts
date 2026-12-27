import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { bulkStartRequest } from '#kestrel-core/pipelines/__fixtures__/bulk-start-request'
import type { AdminSchema, BulkJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ApiRequestOptions } from '../actions/types'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { en } from '../i18n/en'
import { capabilityResolver, type ApiRoute } from '../utils/capabilities'
import { fixOf, messageOf } from '../utils/display-text'
import { clearBulkJobs, useBulkJobs } from './useBulkJobs'
import { useListBatchActions } from './useListBatchActions'

type Actions = ReturnType<typeof useListBatchActions>
interface Sent {
  path: string
  method: string
  options: ApiRequestOptions
}

const { world } = vi.hoisted(() => ({
  world: {
    schema: {},
    api: (_route: unknown, _options?: unknown): Promise<unknown> => Promise.resolve({}),
    success: (_text: unknown) => {},
  },
}))
const start = (collection: string, action: string) => ({
  method: 'POST' as const,
  path: `/admin/${collection}/bulk/${action}`,
})
const workflow = { field: 'status', draft: 'draft', live: 'published' }

function schemaWith(bulk: boolean): AdminSchema {
  const verbs = (name: string) => ({
    delete: { method: 'DELETE', path: `/${name}/:id` },
    update: { method: 'PATCH', path: `/${name}/:id` },
    trash: { method: 'GET', path: `/admin/${name}/trash` },
  })
  return boundaryCast<AdminSchema>(
    {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [
        {
          name: 'pages',
          fields: {},
          workflow,
          capabilities: verbs('pages'),
          ...(bulk
            ? {
                bulk: {
                  publish: start('pages', 'publish'),
                  unpublish: start('pages', 'unpublish'),
                  delete: start('pages', 'delete'),
                },
              }
            : {}),
        },
        {
          name: 'news',
          fields: {},
          workflow,
          capabilities: verbs('news'),
          transitions: ['approve', 'delete'].map((name) => ({
            name,
            from: ['review'],
            to: 'published',
            comment: 'optional',
            run: { method: 'POST', path: `/admin/news/:id/transitions/${name}` },
            ...(bulk ? { bulk: start('news', `transition-${name}`) } : {}),
          })),
          ...(bulk ? { bulk: { delete: start('news', 'delete') } } : {}),
        },
      ],
      features: [],
      capabilities: bulk ? { listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' } } : {},
    },
    'json',
  )
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => world.schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({
  useAdminApi: () => (route: unknown, options?: unknown) => world.api(route, options),
}))
vi.mock('#kestrel-admin/composables/useActionDeps', () => ({
  useActionDeps: () => ({
    api: (route: unknown, options?: unknown) => world.api(route, options),
    t: catalogTranslate('en'),
    toast: { success: (text: unknown) => world.success(text), error: vi.fn(), info: vi.fn() },
    capabilities: capabilityResolver(boundaryCast<AdminSchema>(world.schema, 'host')),
  }),
}))

const sent: Sent[] = []
const job: BulkJob = {
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 21,
  done: 0,
  failed: 0,
  open: 21,
  retryable: 0,
  state: 'running',
}
let answer: (path: string) => unknown
const success = vi.fn()
const started = vi.fn()
let unmount = () => {}

beforeEach(() => {
  sent.length = 0
  success.mockClear()
  started.mockClear()
  answer = () => job
  world.schema = schemaWith(true)
  world.success = success
  world.api = (route, options) => {
    const { path, method } = boundaryCast<ApiRoute>(route, 'host')
    sent.push({ path, method, options: boundaryCast<ApiRequestOptions>(options ?? {}, 'host') })
    if (path.includes('/bulk/')) {
      const { success: valid, error } = bulkStartRequest.safeParse(
        boundaryCast<ApiRequestOptions>(options ?? {}, 'host').body,
      )
      if (!valid) return Promise.reject(new ApiError(400, error.message, 'VALIDATION', false))
    }
    return Promise.resolve().then(() => answer(path))
  }
})
afterEach(() => {
  unmount()
  clearBulkJobs()
})

const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`)

async function list(collection: string, state = 'draft', updatedAt: (id: string) => number | null = () => 7) {
  let actions: ReturnType<typeof useListBatchActions> | undefined
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        actions = useListBatchActions(
          computed(() => collection),
          () => {},
          computed(() => workflow),
          { nameOf: (id) => `Entry ${id}`, updatedAtOf: updatedAt, stateOf: () => state },
          { onStarted: started },
        )
        return () => h('div')
      },
    }),
  )
  unmount = () => wrapper.unmount()
  if (actions === undefined) throw new Error('not set up')
  return actions
}

const bodyOf = (call: Sent | undefined) =>
  boundaryCast<{ requestKey: string; selection: { entries: unknown[] } } & Record<string, unknown>>(
    call?.options.body,
    'host',
  )

describe('an action on more than twenty entries', () => {
  it('publishes them as one job with the version each was listed with, and hands the dialog over to the notice', async () => {
    const actions = await list('pages')
    await actions.setStatus(ids(21), true, 'en')
    await actions.confirmPublish()

    expect(sent.map((call) => [call.method, call.path])).toEqual([['POST', '/admin/pages/bulk/publish']])
    expect(bodyOf(sent[0])).toMatchObject({
      body: { locale: 'en' },
      selection: { kind: 'entries', entries: ids(21).map((id) => ({ id, updatedAt: 7 })) },
    })
    expect(actions.publishOpen.value).toBe(false)
    expect(started).toHaveBeenCalledOnce()
    expect(useBulkJobs().jobs.value).toEqual([job])
    expect(useBulkJobs().origin('j1')).toEqual({ names: Object.fromEntries(ids(21).map((id) => [id, `Entry ${id}`])) })
    expect(success).not.toHaveBeenCalled()
  })

  it('runs a step of the workflow with its comment and the language', async () => {
    const actions = await list('news', 'review')
    await actions.askStep(ids(21), 'approve', 'en')
    await actions.confirmPublish('checked')

    expect(sent.map((call) => call.path)).toEqual(['/admin/news/bulk/transition-approve'])
    expect(bodyOf(sent[0])).toMatchObject({ body: { comment: 'checked' }, query: { locale: 'en' } })
  })

  it('runs a step named delete as that step, and deletes nothing', async () => {
    const actions = await list('news', 'review')
    await actions.askStep(ids(21), 'delete', 'en')
    await actions.confirmPublish()

    expect(sent.map((call) => call.path)).toEqual(['/admin/news/bulk/transition-delete'])
  })

  it('deletes them as one job', async () => {
    const actions = await list('pages')
    await actions.askDelete(ids(21), 'en')
    await actions.confirmDelete()

    expect(sent.map((call) => call.path)).toEqual(['/admin/pages/bulk/delete'])
    expect(bodyOf(sent[0]).selection.entries).toHaveLength(21)
    expect(actions.deleteOpen.value).toBe(false)
    expect(useBulkJobs().origin('j1')).toMatchObject({ locale: 'en', names: { e20: 'Entry e20' } })
  })

  it.each([
    [
      'publish',
      'e3',
      'e5',
      (actions: Actions) => actions.setStatus(ids(203), true),
      (actions: Actions) => actions.confirmPublish(),
    ],
    [
      'delete',
      'e3',
      'e5',
      (actions: Actions) => actions.askDelete(ids(203)),
      (actions: Actions) => actions.confirmDelete(),
    ],
  ] as const)(
    '%s: leaves entries of unknown version out of a job for more than the browser takes, and names them',
    async (action, one, other, ask, confirm) => {
      const actions = await list('pages', 'draft', (id) => (id === one || id === other ? null : 7))
      await ask(actions)
      expect(actions.leftOut.value).toEqual([
        { id: one, name: `Entry ${one}` },
        { id: other, name: `Entry ${other}` },
      ])
      expect(action === 'publish' ? actions.publishIds.value : actions.deleteReport.value?.order).toHaveLength(201)

      await confirm(actions)
      expect(actions.startError.value).toBeNull()
      expect(sent.filter((call) => call.method !== 'GET').map((call) => call.path)).toEqual([
        `/admin/pages/bulk/${action}`,
      ])
      expect(bodyOf(sent.at(-1)).selection.entries).toEqual(
        ids(203)
          .filter((id) => id !== one && id !== other)
          .map((id) => ({ id, updatedAt: 7 })),
      )
    },
  )

  it('names no entry as left out where the browser runs the action', async () => {
    const actions = await list('pages', 'draft', (id) => (id === 'e3' ? null : 7))
    await actions.setStatus(ids(200), true)
    expect(actions.leftOut.value).toEqual([])
    expect(actions.publishIds.value).toHaveLength(200)
  })

  describe('for an account that does not see when an entry was stored', () => {
    const flagged = (flags: object) => {
      world.schema = {
        ...schemaWith(true),
        collections: schemaWith(true).collections.map((entry) => ({ ...entry, ...flags })),
      }
    }
    const writes = () => sent.filter((call) => call.method !== 'GET')

    it.each([
      ['publish', (actions: Actions) => actions.setStatus(ids(3), true)],
      ['step', (actions: Actions) => actions.askStep(ids(3), 'publish')],
      ['delete', (actions: Actions) => actions.askDelete(ids(3))],
    ] as const)('names the missing right before anything is asked, and asks and sends nothing (%s)', async (_, ask) => {
      flagged({ versionHidden: true })
      const actions = await list('pages', 'draft', () => null)
      expect(actions.locked.value).toEqual({ message: en['error.versionHidden'], fix: en['error.versionHidden.fix'] })
      await ask(actions)
      expect([actions.publishOpen.value, actions.deleteOpen.value]).toEqual([false, false])
      expect(sent).toEqual([])
    })

    it('locks nothing where the account sees it', async () => {
      expect((await list('pages', 'draft', () => null)).locked.value).toBeUndefined()
    })

    it('does not name a right for a version that could not be read, also where fields are hidden', async () => {
      flagged({
        partial: true,
        capabilities: {
          delete: { method: 'DELETE', path: '/pages/:id' },
          readAny: { method: 'GET', path: '/admin/pages/:id' },
        },
      })
      answer = () => {
        throw new ApiError(503, 'down', 'INTERNAL', true)
      }
      const actions = await list('pages', 'draft', () => null)
      await actions.askDelete(ids(2))
      await actions.confirmDelete()
      expect(actions.deleteFailures.value).toHaveLength(2)
      for (const { reason } of actions.deleteFailures.value)
        expect(`${messageOf(reason)} ${fixOf(reason)}`).not.toContain(en['error.versionHidden'])
      expect(writes()).toEqual([])
    })
  })

  it('has nothing to do where no version is known', async () => {
    const actions = await list('pages', 'draft', () => null)
    await actions.askDelete(ids(201))
    expect(actions.deleteOpen.value).toBe(true)
    expect(actions.leftOut.value).toHaveLength(201)
    await actions.confirmDelete()
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([])
  })

  it.each([
    [
      'the feature is off',
      () => {
        world.schema = schemaWith(false)
      },
      21,
      () => 7,
    ],
    ['there are twenty', () => {}, 20, () => 7],
    ['the version of one is unknown', () => {}, 21, (id: string) => (id === 'e3' ? null : 7)],
  ])('sends one request for each where %s', async (_case, arrange, count, updatedAt) => {
    arrange()
    const actions = await list('pages', 'draft', updatedAt)
    await actions.setStatus(ids(count), true)
    await actions.confirmPublish()

    expect(sent.every((call) => call.method === 'PATCH')).toBe(true)
    expect(sent.length).toBeGreaterThanOrEqual(20)
    expect(useBulkJobs().jobs.value).toEqual([])
  })

  it('keeps the dialog open with cause and fix when the job is refused, and asks anew with a new key', async () => {
    const actions = await list('pages')
    await actions.setStatus(ids(21), true)
    answer = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    await actions.confirmPublish()

    const failure = actions.startError.value
    expect([failure?.signedOut, failure?.refused]).toEqual([false, true])
    expect(messageOf(failure?.text ?? '')).toBe(`${en['bulkJob.startFailed']} ${en['reason.bulk.too-many-jobs']}`)
    expect(fixOf(failure?.text ?? '')).toBe(en['reason.bulk.too-many-jobs.fix'])
    expect(actions.publishOpen.value).toBe(true)

    answer = () => job
    await actions.confirmPublish()
    expect(bodyOf(sent[1]).requestKey).not.toBe(bodyOf(sent[0]).requestKey)
    expect(actions.startError.value).toBeNull()
    expect(actions.publishOpen.value).toBe(false)
  })

  it('repeats the request under the same key when the answer was lost, so that no second job starts', async () => {
    const actions = await list('pages')
    await actions.setStatus(ids(21), true)
    answer = () => {
      throw new ApiError(0, 'no answer', 'INTERNAL', true, undefined, undefined, undefined, {
        reached: false,
        write: true,
      })
    }
    await actions.confirmPublish()
    expect(messageOf(actions.startError.value?.text ?? '')).toContain(en['outcome.jobStart'])
    expect(fixOf(actions.startError.value?.text ?? '')).toBe(en['outcome.jobStart.fix'])
    expect(actions.startError.value?.refused).toBe(false)
    answer = () => job
    await actions.confirmPublish()

    expect(bodyOf(sent[1]).requestKey).toBe(bodyOf(sent[0]).requestKey)
  })
})

describe('deleting several entries one by one', () => {
  it('sends the version of each, lists every failure with its name and tries again what can go through', async () => {
    const actions = await list('pages')
    const refused = (status: number, code: 'CONFLICT' | 'TRANSIENT', details?: Record<string, unknown>) => () => {
      throw new ApiError(status, 'raw', code, status === 503, undefined, undefined, boundaryCast(details, 'json'))
    }
    const answers: Record<string, () => unknown> = {
      e1: refused(409, 'CONFLICT', { reason: 'stale', updatedAt: 9 }),
      e2: refused(503, 'TRANSIENT'),
    }
    answer = (path) => (answers[path.split('/').pop() ?? ''] ?? (() => ({})))()

    await actions.askDelete(ids(4))
    await actions.confirmDelete()
    expect(sent.map((call) => call.options.query)).toEqual(ids(4).map(() => ({ expectedUpdatedAt: 7 })))
    expect(actions.deleteDone.value).toBe(2)
    expect(
      actions.deleteFailures.value.map((failure) => [
        actions.deleteNameOf(failure.id),
        failure.triable,
        messageOf(failure.reason),
      ]),
    ).toEqual([
      ['Entry e1', false, en['list.statusStale']],
      ['Entry e2', true, en['list.entryBusy']],
    ])

    answers.e2 = () => ({})
    await actions.confirmDelete()
    expect(sent.slice(4).map((call) => call.path)).toEqual(['/pages/e2'])
    expect(actions.deleteFailures.value.map((failure) => failure.id)).toEqual(['e1'])
    expect(success).not.toHaveBeenCalled()
    actions.deleteOpen.value = false
    await vi.waitFor(() => expect(success).toHaveBeenCalledExactlyOnceWith('3 moved to the trash'))
  })

  it('says how many it deleted when all went through', async () => {
    const actions = await list('pages')
    await actions.askDelete(ids(3))
    await actions.confirmDelete()
    expect(actions.deleteOpen.value).toBe(false)
    await vi.waitFor(() => expect(success).toHaveBeenCalledExactlyOnceWith('3 moved to the trash'))
  })
})
