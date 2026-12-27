import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { capabilityResolver } from '../utils/capabilities'
import type { EditorExpose } from '../utils/editor-expose'
import { useRecordDelete } from './useRecordDelete'

const { current, person, site, SITE } = vi.hoisted(() => {
  const SITE: unknown[] = [
    {
      name: 'blog',
      fields: { status: { localized: true } },
      workflow: { field: 'status', draft: 'draft', live: 'published' },
    },
  ]
  const current: { deps: unknown } = { deps: null }
  return { current, person: { stays: false }, site: { collections: SITE }, SITE }
})

vi.mock('./useUnsavedGuard', () => ({ confirmBeforeWrite: () => Promise.resolve(person.stays ? null : () => {}) }))
vi.mock('./useActionDeps', () => ({ useActionDeps: () => current.deps }))
vi.mock('./useSchema', () => ({
  useSchema: () => ({
    schema: {
      value: {
        locales: { all: ['de', 'en'] },
        get collections() {
          return site.collections
        },
      },
    },
  }),
}))

describe('useRecordDelete of an entry published in another language', () => {
  it('is busy while it reads and does not read again for a second click', async () => {
    const { deps, calls } = fakeDeps([{ status: 'draft' }, { status: 'draft' }])
    current.deps = deps
    const form = useRecordDelete({
      collection: 'blog',
      id: 'b1',
      listPath: () => '/admin/blog',
      referrers: () => undefined,
      editor: () => null,
      recordName: () => 'Beitrag',
      locale: () => 'de',
      primary: () => 'de',
      others: () => ['en'],
      navigate: () => Promise.resolve(),
      bypassGuard: () => {},
    })

    const first = form.onDelete()
    expect(form.deleting.value).toBe(true)
    await Promise.all([first, form.onDelete()])

    expect(calls.filter((call) => call.route.path === '/admin/blog/b1')).toHaveLength(2)
    expect(form.deleting.value).toBe(false)
  })

  it('counts it among those that leave the public site', async () => {
    const { deps } = fakeDeps([{ status: 'draft' }, { status: 'published' }])
    current.deps = deps
    const form = useRecordDelete({
      collection: 'blog',
      id: 'b1',
      listPath: () => '/admin/blog',
      referrers: () => undefined,
      editor: () => null,
      recordName: () => 'Beitrag',
      locale: () => 'de',
      primary: () => 'de',
      others: () => ['en'],
      navigate: () => Promise.resolve(),
      bypassGuard: () => {},
    })

    await form.onDelete()

    expect(form.deleteReport.value?.offline).toBe(1)
  })

  it('reads only the other language when the editor shows its own as published', async () => {
    const { deps, calls } = fakeDeps([{ status: 'draft' }])
    current.deps = deps
    const editor = boundaryCast<EditorExpose>(JSON.parse(JSON.stringify({ savedStatus: 'published' })), 'json')
    const form = useRecordDelete({
      collection: 'blog',
      id: 'b1',
      listPath: () => '/admin/blog',
      referrers: () => undefined,
      editor: () => editor,
      recordName: () => 'Beitrag',
      locale: () => 'de',
      primary: () => 'de',
      others: () => ['en'],
      navigate: () => Promise.resolve(),
      bypassGuard: () => {},
    })

    await form.onDelete()

    expect(calls.filter((call) => call.route.path === '/admin/blog/b1').map((call) => call.query)).toEqual([
      { locale: 'en' },
    ])
    expect(form.deleteReport.value).toMatchObject({ offline: 1, shownLive: true })
  })
})

describe('useRecordDelete of an entry others refer to', () => {
  const found = (total: number) => ({
    referrers: [{ type: 'pages', id: 'p1', fields: ['body'] }],
    refusals: [
      { reason: 'reference', step: 'references.guard:blog', type: 'pages', id: 'p1', consent: 'breakReferences' },
    ],
    total,
    hidden: total - 1,
  })
  const useDelete = () =>
    useRecordDelete({
      collection: 'blog',
      id: 'b1',
      listPath: () => '/admin/blog',
      referrers: () => ({ method: 'GET', path: '/admin/blog/:id/referrers' }),
      editor: () => null,
      recordName: () => 'Beitrag',
      locale: () => 'de',
      primary: () => 'de',
      others: () => [],
      navigate: () => Promise.resolve(),
      bypassGuard: () => {},
    })
  const answering = (referrers: unknown[], deletes: unknown[]) => {
    const { deps } = fakeDeps()
    const sent: unknown[] = []
    current.deps = {
      ...deps,
      api: (route: { method: string; path: string }, options?: { query?: unknown }) => {
        if (route.method === 'DELETE') sent.push(options?.query)
        const next =
          route.method === 'DELETE'
            ? deletes.shift()
            : route.path.endsWith('/referrers')
              ? referrers.shift()
              : { items: [], total: 0 }
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
      },
    }
    return sent
  }

  it('agrees to the number the check found', async () => {
    const sent = answering([found(2)], [{}])
    const form = useDelete()
    await form.onDelete()
    await form.confirmDelete()

    expect(sent).toEqual([{ breakReferences: 2 }])
    expect(form.deleteOpen.value).toBe(false)
  })

  it('checks again and says so when more refer to it by now, and then agrees to the new number', async () => {
    const more = new ApiError(409, 'more', 'CONFLICT', false, undefined, undefined, {
      reason: 'referenced',
      consent: 'breakReferences',
      total: 3,
      hidden: 2,
      referrers: [{ type: 'pages', id: 'p1', fields: ['body'] }],
    })
    const sent = answering([found(2), found(3)], [more, {}])
    const form = useDelete()
    await form.onDelete()
    await form.confirmDelete()

    expect(form.deleteOpen.value).toBe(true)
    expect(form.deleteError.value).toBeNull()
    expect(form.deleteChanged.value).toEqual({
      message: 'list.deleteChanged_other:{"n":"3","m":"2"}',
      fix: 'list.deleteChanged.fix',
    })
    expect(form.deleteErrorTone.value).toBeNull()
    expect(form.deleteConflicts.value).toEqual([])

    await form.confirmDelete()
    expect(sent).toEqual([{ breakReferences: 2 }, { breakReferences: 3 }])
    expect(form.deleteOpen.value).toBe(false)
  })
})

describe('useRecordDelete of an entry with a working copy', () => {
  const setup = (answers: unknown[], pending: boolean, translatable = true) => {
    const list = { method: 'GET', path: '/admin/posts/working-copies' }
    const schema = boundaryCast<AdminSchema>(
      {
        locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
        collections: [{ name: 'posts', translatable, fields: {}, capabilities: { listWorkingCopies: list } }],
        features: [],
        capabilities: {},
      },
      'json',
    )
    site.collections = [{ name: 'posts', translatable, fields: {} }]
    onTestFinished(() => {
      site.collections = SITE
    })
    const { deps, calls } = fakeDeps(answers, capabilityResolver(schema))
    current.deps = deps
    const editor = boundaryCast<EditorExpose>({ workingCopy: { pending } }, 'host')
    const form = useRecordDelete({
      collection: 'posts',
      id: 'p1',
      listPath: () => '/admin/posts',
      referrers: () => undefined,
      editor: () => editor,
      recordName: () => 'Beitrag',
      locale: () => 'de',
      primary: () => 'de',
      others: () => (translatable ? ['en'] : []),
      navigate: () => Promise.resolve(),
      bypassGuard: () => {},
    })
    return { form, calls }
  }
  const page = (...ids: string[]) => ({ items: ids.map((id) => ({ id })), total: ids.length })

  it('knows the copies of every language, and which is that of the shown one', async () => {
    const { form, calls } = setup([page('p1'), page('p2')], true)
    await form.onDelete()
    expect(calls.map((call) => [call.route.path, call.query])).toEqual([
      ['/admin/posts/working-copies', expect.objectContaining({ locale: 'de' })],
      ['/admin/posts/working-copies', expect.objectContaining({ locale: 'en' })],
    ])
    expect(form.deleteFacts.value).toEqual({ chosen: 1, elsewhere: 0, copies: 1, copiesUnknown: 0, inTab: false })
    expect(form.deleteReport.value?.shownCopy).toBe(true)
  })

  it('tells a copy of another language from one of the shown one', async () => {
    const { form } = setup([page('p2'), page('p1')], false)
    await form.onDelete()
    expect(form.deleteFacts.value).toMatchObject({ copies: 1, copiesUnknown: 0 })
    expect(form.deleteReport.value?.shownCopy).toBe(false)
  })

  it('goes by what the editor shows where the copies cannot be read', async () => {
    const { form } = setup([new ApiError(500, 'down'), page()], true)
    await form.onDelete()
    expect(form.deleteFacts.value).toMatchObject({ copies: 1, copiesUnknown: 0 })
    expect(form.deleteReport.value?.shownCopy).toBe(true)
  })

  it('says that it does not know where neither says so', async () => {
    const { form } = setup([page(), new ApiError(500, 'down')], false)
    await form.onDelete()
    expect(form.deleteFacts.value).toMatchObject({ copies: 0, copiesUnknown: 1 })
  })

  it('reads once where the collection has no languages', async () => {
    const { form, calls } = setup([page('p1')], true, false)
    await form.onDelete()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.query).not.toHaveProperty('locale')
    expect(form.deleteFacts.value).toMatchObject({ copies: 1 })
  })
})

describe('useRecordDelete of a page whose removal failed', () => {
  it.each([
    ['says it is still online when it was published', 'live', 'editorStatus.delivery.deleteFailed'],
    ['claims nothing about visitors when it was not', 'draft', 'editorStatus.delivery.deleteUpdateFailed'],
  ])('%s', async (_case, state, key) => {
    const { deps, toast } = fakeDeps([
      {
        _events: {
          status: 'error',
          pipelines: [
            {
              event: 'page.deleted',
              pipeline: 'unpublishPage',
              status: 'error',
              attempts: 1,
              dead: true,
              error: 'boom',
            },
          ],
        },
      },
    ])
    current.deps = deps
    const editor = boundaryCast<EditorExpose>(
      JSON.parse(
        JSON.stringify({ hasDelivery: true, delivery: [{ locale: 'de', state, publishedAt: 1, withheld: null }] }),
      ),
      'json',
    )
    const form = useRecordDelete({
      collection: 'pages',
      id: 'p1',
      listPath: () => '/admin/pages',
      referrers: () => undefined,
      editor: () => editor,
      recordName: () => 'Seite',
      locale: () => 'de',
      primary: () => 'de',
      others: () => [],
      navigate: () => Promise.resolve(),
      bypassGuard: () => {},
    })

    await form.confirmDelete()

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(`${key}editorStatus`), 0)
  })
})

describe('useRecordDelete of an entry saved elsewhere since it was opened', () => {
  const setup = (answer: unknown) => {
    const { deps, calls, toast } = fakeDeps([answer])
    current.deps = deps
    const checkFreshness = vi.fn(() => Promise.resolve())
    const navigate = vi.fn(() => Promise.resolve())
    const editor = boundaryCast<EditorExpose>({ pageUpdatedAt: 7, checkFreshness }, 'host')
    const form = useRecordDelete({
      collection: 'blog',
      id: 'b1',
      listPath: () => '/admin/blog',
      referrers: () => undefined,
      editor: () => editor,
      recordName: () => 'Beitrag',
      locale: () => 'de',
      primary: () => 'de',
      others: () => [],
      navigate,
      bypassGuard: () => {},
    })
    return { form, calls, toast, checkFreshness, navigate }
  }

  it('sends the version the editor holds', async () => {
    const { form, calls, checkFreshness, navigate } = setup({})
    await form.confirmDelete()
    expect(calls.map((call) => [call.route.path, call.query])).toEqual([['/blog/b1', { expectedUpdatedAt: 7 }]])
    expect(checkFreshness).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledOnce()
  })

  it('keeps the entry, says why and lets the editor show what is stored', async () => {
    const { form, toast, checkFreshness, navigate } = setup(
      new ApiError(409, 'stale', 'CONFLICT', false, undefined, undefined, { reason: 'stale', updatedAt: 9 }),
    )
    await form.confirmDelete()
    expect(navigate).not.toHaveBeenCalled()
    expect(checkFreshness).toHaveBeenCalledOnce()
    expect(JSON.stringify([form.deleteError.value, toast.error.mock.calls])).toContain('editor.deleteStale.fix')
  })
})

describe('useRecordDelete while leaving the page would drop other input', () => {
  it.each(['confirmDelete', 'confirmDeleteTranslation'] as const)(
    '%s writes nothing when the person stays',
    async (action) => {
      const { deps, calls } = fakeDeps([])
      current.deps = deps
      person.stays = true
      const form = useRecordDelete({
        collection: 'blog',
        id: 'b1',
        listPath: () => '/admin/blog',
        referrers: () => undefined,
        editor: () => null,
        recordName: () => 'Beitrag',
        locale: () => 'de',
        primary: () => 'de',
        others: () => ['en'],
        navigate: () => Promise.resolve(),
        bypassGuard: () => {},
      })

      await form[action]()
      person.stays = false

      expect(calls).toEqual([])
    },
  )
})
