import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h, nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useListBatchActions } from './useListBatchActions'
import type { ShownFacts } from '../utils/selection-facts'
import { en } from '../i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'

const { current } = vi.hoisted((): { current: { deps: unknown } } => ({ current: { deps: null } }))
mockNuxtImport('useActionDeps', () => () => current.deps)
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() =>
    boundaryCast<AdminSchema>(
      {
        locales: { all: ['en'], primary: 'en', prefixPrimary: false },
        collections: [
          {
            name: 'pages',
            fields: {
              kind: { type: 'text', label: 'Kind', required: false },
              date: { type: 'date', label: 'Date', required: true, condition: { field: 'kind', is: 'event' } },
            },
            workflow: { field: 'status', draft: 'draft', live: 'published' },
            capabilities: { referrersMany: { method: 'GET', path: '/admin/references/to/pages' } },
          },
          {
            name: 'news',
            capabilities: {},
            fields: {},
            workflow: { field: 'status', draft: 'draft', live: 'published' },
            transitions: [
              {
                name: 'approve',
                from: ['review'],
                to: 'published',
                comment: 'none',
                run: { method: 'POST', path: '/admin/news/:id/approve' },
              },
              {
                name: 'unpublish',
                from: ['published'],
                to: 'draft',
                comment: 'none',
                run: { method: 'POST', path: '/admin/news/:id/unpublish' },
              },
            ],
          },
        ],
        features: [],
        capabilities: {},
      },
      'json',
    ),
  ),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('useListBatchActions', () => {
  it('sends the delete only for the entries the preview did not block', async () => {
    const refusal = { reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }
    const { deps, calls } = fakeDeps([{ referrers: {}, refusals: { a: [refusal], b: [], c: [] } }, {}, {}])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {},
            computed(() => undefined),
            { updatedAtOf: () => 1 },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    await actions?.askDelete(['a', 'b', 'c'])
    await actions?.confirmDelete()

    expect(
      calls.filter((call) => call.route.method === 'DELETE').map((call) => call.route.path.split('/').pop()),
    ).toEqual(['b', 'c'])
  })

  it('counts what the dialog says anew once the server is ready again', async () => {
    const pause = new ApiError(503, 'rebuilding', 'TRANSIENT', true, undefined, 'references.referrersMany:pages', {
      reason: 'reference-index-building',
      retryAfterSeconds: 60,
    })
    const refusal = { reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }
    const { deps } = fakeDeps([pause, { referrers: {}, refusals: { a: [refusal], b: [], c: [] } }])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {},
            computed(() => undefined),
            { updatedAtOf: () => 1, stateOf: () => 'draft', shownFacts: (going) => ({ elsewhere: going.length }) },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    await actions?.askDelete(['a', 'b', 'c'])
    await actions?.recheckDelete()

    expect(actions?.deleteFacts.value).toMatchObject({ elsewhere: 2, chosen: 3 })
  })

  it('reads the state of each entry it is about to delete from a collection with a publishing step', async () => {
    const { deps, calls } = fakeDeps([{ referrers: {}, refusals: { n1: [] } }, { status: 'published' }])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {},
            computed(() => workflow),
            { updatedAtOf: () => 1 },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    await actions?.askDelete(['n1'])

    expect(calls.map((call) => call.route.path)).toContain('/admin/pages/n1')
    expect(actions?.deleteReport.value?.offline).toBe(1)
  })

  const workflow = { field: 'status', draft: 'draft', live: 'published' }

  type Actions = ReturnType<typeof useListBatchActions>
  async function listOf(collection: string, states: Record<string, string | undefined>, shown?: ShownFacts) {
    const { deps, calls } = fakeDeps(Array.from({ length: 10 }, () => ({})))
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => collection),
            () => {},
            computed(() => workflow),
            {
              updatedAtOf: () => 1,
              stateOf: (id) => states[id],
              ...(shown === undefined ? {} : { shownFacts: () => shown }),
            },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    return { actions: actions!, calls, ids: Object.keys(states) }
  }

  const filled = (key: keyof typeof en, params: Record<string, string | number>): string =>
    Object.entries(params).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), en[key])
  const published = en['editorStatus.word.published']
  const draft = en['editorStatus.word.draft']
  const review = en['workflow.state.review']
  const approve = en['workflow.transition.approve']
  const inReview = filled('list.stateQuoted', { state: review })

  it.each([
    [
      'entries in the target state',
      ['published', 'published', 'review'],
      [['list.stepAlready_other', { n: 2, state: published }]],
    ],
    [
      'entries in another state',
      ['draft', 'draft'],
      [['list.stepElsewhere_other', { n: 2, state: draft, action: approve, from: inReview }]],
    ],
    [
      'both',
      ['published', 'draft', 'review'],
      [
        ['list.stepAlready_one', { n: 1, state: published }],
        ['list.stepElsewhere_one', { n: 1, state: draft, action: approve, from: inReview }],
      ],
    ],
    [
      'two other states',
      ['draft', 'archived', 'draft'],
      [
        ['list.stepElsewhere_other', { n: 2, state: draft, action: approve, from: inReview }],
        ['list.stepElsewhere_one', { n: 1, state: 'archived', action: approve, from: inReview }],
      ],
    ],
  ] as const)('says why %s stay as they are, by their own state', async (_name, states, expected) => {
    const { actions, ids } = await listOf('news', Object.fromEntries(states.map((state, i) => [`n${i}`, state])))
    await actions.askStep(ids, 'approve')
    expect(actions.notes.value).toEqual(expected.map(([key, params]) => filled(key, params)))
    expect(actions.publishIds.value).toEqual(ids.filter((_id, i) => states[i] === 'review'))
  })

  it('leaves an entry of unknown state to the server', async () => {
    const { actions, ids } = await listOf('news', { a: undefined, b: 'review' })
    await actions.askStep(ids, 'approve')
    expect(actions.publishIds.value).toEqual(['a', 'b'])
    expect(actions.notes.value).toEqual([])
  })

  it.each([true, false])(
    'asks before changing several entries (live: %s), counting only those that change',
    async (live) => {
      const { actions, calls, ids } = await listOf('pages', { a: 'published', b: 'draft', c: 'published' })
      await actions.setStatus(ids, live)
      expect(calls).toEqual([])
      expect(actions.publishOpen.value).toBe(true)
      expect(actions.publishLive.value).toBe(live)
      expect(actions.publishIds.value).toEqual(live ? ['b'] : ['a', 'c'])
      expect(actions.offline.value).toBe(live ? 0 : 2)
      expect(actions.notes.value).toEqual([
        filled(live ? 'list.alreadyPublished_other' : 'list.alreadyWithdrawn_one', { n: live ? 2 : 1 }),
      ])
      await actions.confirmPublish()
      expect(calls).toHaveLength(live ? 1 : 2)
      expect(actions.publishOpen.value).toBe(false)
    },
  )

  it.each([true, false])('changes a single entry without asking (live: %s)', async (live) => {
    const { actions, calls, ids } = await listOf('pages', { a: live ? 'draft' : 'published' })
    await actions.setStatus(ids, live)
    expect(actions.publishOpen.value).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it('runs a step without a comment on a single entry without asking', async () => {
    const { actions, calls, ids } = await listOf('news', { a: 'published' })
    await actions.askStep(ids, 'unpublish')
    expect(actions.publishOpen.value).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it.each([
    ['publishing', 'pages', 'draft', (actions: Actions, ids: string[]) => actions.setStatus(ids, true)],
    ['unpublishing', 'pages', 'published', (actions: Actions, ids: string[]) => actions.setStatus(ids, false)],
    ['a step', 'news', 'published', (actions: Actions, ids: string[]) => actions.askStep(ids, 'unpublish')],
  ] as const)('asks before %s a single entry the page does not show', async (_name, collection, state, run) => {
    const { actions, calls, ids } = await listOf(collection, { a: state }, { elsewhere: 1 })
    await run(actions, ids)
    expect(calls).toEqual([])
    expect(actions.publishOpen.value).toBe(true)
    expect(actions.publishIds.value).toEqual(['a'])
    expect(actions.publishFacts.value?.elsewhere).toBe(1)
  })

  it('counts what a step takes offline', async () => {
    const { actions, ids } = await listOf('news', { a: 'published', b: 'published', c: 'draft' })
    await actions.askStep(ids, 'unpublish')
    expect(actions.offline.value).toBe(2)
  })

  it.each([true, false])(
    'sends nothing for a single entry that is already there and says so (live: %s)',
    async (live) => {
      const { actions, calls, ids } = await listOf('pages', { a: live ? 'published' : 'draft' })
      await actions.setStatus(ids, live)
      expect(calls).toEqual([])
      expect(actions.publishOpen.value).toBe(true)
      expect(actions.publishIds.value).toEqual([])
      expect(actions.notes.value).toEqual([en[live ? 'list.alreadyPublished_single' : 'list.alreadyWithdrawn_single']])
    },
  )

  it('says of an entry it takes back that was never public what it becomes', async () => {
    const { actions, ids } = await listOf('pages', { a: 'published', b: 'finished' })
    await actions.setStatus(ids, false)
    expect(actions.offline.value).toBe(1)
    expect(actions.notes.value).toEqual([filled('list.notPublic_one', { n: 1, state: draft })])
  })

  it('does not count an entry of unknown state as going offline, and names it', async () => {
    const { actions, ids } = await listOf('pages', { a: 'published', b: undefined })
    await actions.setStatus(ids, false)
    expect(actions.offline.value).toBe(1)
    expect(actions.notes.value).toEqual([filled('list.stateUnknown_one', { n: 1 })])
  })

  it('keeps the names the dialog opened with and says an entry was deleted meanwhile', async () => {
    const names: Record<string, string> = { a: 'Hafen', b: 'Kai' }
    const { deps } = fakeDeps([Object.assign(new ApiError(404, 'gone', 'NOT_FOUND', true)), {}])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {
              delete names.a
            },
            computed(() => workflow),
            { nameOf: (id) => names[id], updatedAtOf: () => 1, stateOf: () => 'draft' },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    await actions!.setStatus(['a', 'b'], true)
    await actions!.confirmPublish()

    expect(actions!.publishName('a')).toBe('Hafen')
    expect(actions!.publishFailures.value).toEqual([
      { id: 'a', reason: { message: en['list.entryGone'], fix: en['list.entryGone.fix'] }, triable: false, gone: true },
    ])
  })

  it('is busy while it reads what a delete takes offline, and reads it once for two clicks', async () => {
    const { deps, calls } = fakeDeps([{ referrers: {}, refusals: { a: [] } }, { status: 'draft' }])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {},
            computed(() => workflow),
            { updatedAtOf: () => 1 },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    const first = actions!.askDelete(['a'])
    expect(actions!.busy.value).toBe(true)
    await Promise.all([first, actions!.askDelete(['a'])])

    expect(calls.filter((call) => call.route.path === '/admin/pages/a')).toHaveLength(1)
    expect(actions!.busy.value).toBe(false)
  })

  it('says how many it published once, when the dialog closes after a retry', async () => {
    const { deps, toast } = fakeDeps([{}, Object.assign(new ApiError(503, 'busy', 'TRANSIENT', true)), {}])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {},
            computed(() => workflow),
            { updatedAtOf: () => 1, stateOf: () => 'draft' },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())

    await actions!.setStatus(['a', 'b'], true)
    await actions!.confirmPublish()
    expect(toast.success).not.toHaveBeenCalled()
    await actions!.confirmPublish()
    await nextTick()

    expect(toast.success.mock.calls).toEqual([[en['list.publishDone'].replace('{n}', '2')]])
  })

  async function refusedPublish(details: Record<string, unknown>) {
    const { deps } = fakeDeps([
      new ApiError(
        400,
        'server text',
        'VALIDATION',
        false,
        undefined,
        'site.indexPath:pages',
        boundaryCast(details, 'json'),
      ),
      {},
    ])
    current.deps = { ...deps, t: catalogTranslate('en') }
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          actions = useListBatchActions(
            computed(() => 'pages'),
            () => {},
            computed(() => workflow),
            { updatedAtOf: () => 1, stateOf: () => 'draft' },
          )
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    await actions!.setStatus(['a', 'b'], true, 'de')
    await actions!.confirmPublish()
    return actions!.publishFailures.value.map((failure) => failure.reason)
  }

  it('names the empty places of an entry without a word on whether a condition hides them, which the list cannot know', async () => {
    const gaps = [{ locale: 'de', paths: ['/date'], total: 1 }]
    expect(await refusedPublish({ reason: 'incomplete', gaps, total: 1 })).toEqual([
      expect.objectContaining({ message: filled('gaps.empty_one', { places: 'Date' }) }),
    ])
  })

  it('names every language to fill in after the places of an entry with gaps in several', async () => {
    const gaps = ['en', 'fr'].map((locale) => ({ locale, paths: ['/date'], total: 1 }))
    const fields = [{ field: 'slug', message: 'server text', reason: 'translationIncomplete', locale: 'en' }]
    expect(await refusedPublish({ fields, reason: 'incomplete', locale: 'en', gaps, total: 2 })).toEqual([
      {
        message: filled('gaps.empty', { places: 'Date (EN), Date (FR)' }),
        fix: 'Fill in the empty required fields in EN, FR.',
      },
    ])
  })
})
