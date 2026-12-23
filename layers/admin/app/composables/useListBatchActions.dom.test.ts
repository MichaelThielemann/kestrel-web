import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import { useListBatchActions } from './useListBatchActions'
import { en } from '../i18n/en'

const { current } = vi.hoisted((): { current: { deps: unknown } } => ({ current: { deps: null } }))
mockNuxtImport('useActionDeps', () => () => current.deps)
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => boundaryCast<AdminSchema>({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      { name: 'pages', fields: {}, workflow: { field: 'status', draft: 'draft', live: 'published' }, capabilities: { referrersMany: { method: 'GET', path: '/admin/references/to/pages' } } },
      {
        name: 'news',
        capabilities: {},
        fields: {},
        workflow: { field: 'status', draft: 'draft', live: 'published' },
        transitions: [
          { name: 'approve', from: ['review'], to: 'published', comment: 'none', run: { method: 'POST', path: '/admin/news/:id/approve' } },
          { name: 'unpublish', from: ['published'], to: 'draft', comment: 'none', run: { method: 'POST', path: '/admin/news/:id/unpublish' } },
        ],
      },
    ],
    features: [],
    capabilities: {},
  }, 'json')),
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
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        actions = useListBatchActions(computed(() => 'pages'), () => {}, computed(() => undefined))
        return () => h('div')
      },
    }))
    onTestFinished(() => wrapper.unmount())

    await actions?.askDelete(['a', 'b', 'c'])
    await actions?.confirmDelete()

    expect(calls.slice(1).map((call) => call.route.path.split('/').pop())).toEqual(['b', 'c'])
  })

  const workflow = { field: 'status', draft: 'draft', live: 'published' }

  async function listOf(collection: string, states: Record<string, string | undefined>) {
    const { deps, calls } = fakeDeps(Array.from({ length: 10 }, () => ({})))
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        actions = useListBatchActions(computed(() => collection), () => {}, computed(() => workflow), undefined, () => 1, undefined, (id) => states[id])
        return () => h('div')
      },
    }))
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
    ['entries in the target state', ['published', 'published', 'review'], [['list.stepAlready_other', { n: 2, state: published }]]],
    ['entries in another state', ['draft', 'draft'], [['list.stepElsewhere_other', { n: 2, state: draft, action: approve, from: inReview }]]],
    ['both', ['published', 'draft', 'review'], [['list.stepAlready_one', { n: 1, state: published }], ['list.stepElsewhere_one', { n: 1, state: draft, action: approve, from: inReview }]]],
    ['two other states', ['draft', 'archived', 'draft'], [['list.stepElsewhere_other', { n: 2, state: draft, action: approve, from: inReview }], ['list.stepElsewhere_one', { n: 1, state: 'archived', action: approve, from: inReview }]]],
  ] as const)('says why %s stay as they are, by their own state', async (_name, states, expected) => {
    const { actions, ids } = await listOf('news', Object.fromEntries(states.map((state, i) => [`n${i}`, state])))
    actions.askStep(ids, 'approve')
    expect(actions.notes.value).toEqual(expected.map(([key, params]) => filled(key, params)))
    expect(actions.publishIds.value).toEqual(ids.filter((_id, i) => states[i] === 'review'))
  })

  it('leaves an entry of unknown state to the server', async () => {
    const { actions, ids } = await listOf('news', { a: undefined, b: 'review' })
    actions.askStep(ids, 'approve')
    expect(actions.publishIds.value).toEqual(['a', 'b'])
    expect(actions.notes.value).toEqual([])
  })
})
