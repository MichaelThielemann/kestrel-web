import { describe, expect, it } from 'vitest'
import { computed, reactive, ref } from 'vue'
import type { ActionDeps } from '../actions/types'
import type { CollectionVerb } from '#kestrel/pipelines'
import { boundaryCast } from '#kestrel/cast'
import { useEditFormLoad } from './useEditFormLoad'
import { useStoredNulls } from './useStoredNulls'
import { useValueVersions } from './useValueVersions'

function loader(verbs: CollectionVerb[], row: Record<string, unknown> = { updatedAt: 0 }) {
  const requested: string[] = []
  const deps = boundaryCast<ActionDeps>(
    {
      api: (route: { path: string }) => {
        requested.push(route.path)
        return Promise.resolve({ id: 'notice', createdAt: 0, title: 'Entwurf', ...row })
      },
      capabilities: {
        hasVerb: (_collection: string, verb: CollectionVerb) => verbs.includes(verb),
        verbRoute: (collection: string, verb: CollectionVerb) => ({
          method: 'GET',
          path: verb === 'getAny' ? `/admin/${collection}` : `/${collection}`,
        }),
      },
    },
    'host',
  )
  const versions = useValueVersions()
  const load = useEditFormLoad({
    deps,
    schema: ref(null),
    collection: 'notice',
    id: 'notice',
    locale: ref('de'),
    primaryLocale: ref('de'),
    values: reactive({}),
    versions,
    savedVersions: ref({}),
    storedNulls: useStoredNulls(versions, () => true),
    fields: ref({}),
    fieldLayout: ref(undefined),
    mode: ref('single'),
    translatable: ref(false),
    blocksEnabled: ref(false),
    workflow: ref(undefined),
    editorType: ref('fields'),
    editorOwned: ref([]),
    stored: ref(true),
    baseline: ref({}),
    blocksField: computed(() => ''),
    slugKeys: computed(() => []),
    derived: computed(() => ({})),
    following: reactive({}),
    blockErrors: ref(new Map()),
    rowErrors: reactive({}),
    resetHistory: () => {},
    setTranslations: () => {},
    refreshState: () => Promise.resolve(),
    loadTranslationContext: () => Promise.resolve(),
    loadDelivery: () => Promise.resolve(),
  })
  return { load, requested }
}

describe('useEditFormLoad for a single collection', () => {
  it('reads a single with a workflow through its admin read, so a draft reaches the form', async () => {
    const { load, requested } = loader(['get', 'getAny', 'set'])
    await load.reload(() => {})
    expect(requested).toEqual(['/admin/notice'])
  })

  it('reads a record whose version the account does not see as stored, not as gone', async () => {
    const { load } = loader(['get', 'set'], {})
    expect(await load.readStored()).toMatchObject({ row: { title: 'Entwurf' }, updatedAt: null })
  })

  it('reads a single without an admin read through its public read', async () => {
    const { load, requested } = loader(['get', 'set'])
    await load.reload(() => {})
    expect(requested).toEqual(['/notice'])
  })
})
