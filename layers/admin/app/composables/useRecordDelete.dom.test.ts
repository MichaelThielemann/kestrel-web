import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import type { EditorExpose } from '../utils/editor-expose'
import { useRecordDelete } from './useRecordDelete'

const { current } = vi.hoisted((): { current: { deps: unknown } } => ({ current: { deps: null } }))

vi.mock('./useActionDeps', () => ({ useActionDeps: () => current.deps }))
vi.mock('./useSchema', () => ({
  useSchema: () => ({
    schema: {
      value: {
        locales: { all: ['de', 'en'] },
        collections: [{ name: 'blog', fields: { status: { localized: true } }, workflow: { field: 'status', draft: 'draft', live: 'published' } }],
      },
    },
  }),
}))

describe('useRecordDelete of an entry published in another language', () => {
  it('is busy while it reads and does not read again for a second click', async () => {
    const { deps, calls } = fakeDeps([{ status: 'draft' }, { status: 'draft' }])
    current.deps = deps
    const form = useRecordDelete({
      collection: 'blog', id: 'b1', listPath: () => '/admin/blog', referrers: () => undefined, editor: () => null, recordName: () => 'Beitrag',
      locale: () => 'de', primary: () => 'de', others: () => ['en'], navigate: () => Promise.resolve(), bypassGuard: () => {},
    })

    const first = form.onDelete()
    expect(form.deleting.value).toBe(true)
    await Promise.all([first, form.onDelete()])

    expect(calls).toHaveLength(2)
    expect(form.deleting.value).toBe(false)
  })

  it('counts it among those that leave the public site', async () => {
    const { deps } = fakeDeps([{ status: 'draft' }, { status: 'published' }])
    current.deps = deps
    const form = useRecordDelete({
      collection: 'blog', id: 'b1', listPath: () => '/admin/blog', referrers: () => undefined, editor: () => null, recordName: () => 'Beitrag',
      locale: () => 'de', primary: () => 'de', others: () => ['en'], navigate: () => Promise.resolve(), bypassGuard: () => {},
    })

    await form.onDelete()

    expect(form.deleteReport.value?.offline).toBe(1)
  })

  it('reads only the other language when the editor shows its own as published', async () => {
    const { deps, calls } = fakeDeps([{ status: 'draft' }])
    current.deps = deps
    const editor = boundaryCast<EditorExpose>(JSON.parse(JSON.stringify({ savedStatus: 'published' })), 'json')
    const form = useRecordDelete({
      collection: 'blog', id: 'b1', listPath: () => '/admin/blog', referrers: () => undefined, editor: () => editor, recordName: () => 'Beitrag',
      locale: () => 'de', primary: () => 'de', others: () => ['en'], navigate: () => Promise.resolve(), bypassGuard: () => {},
    })

    await form.onDelete()

    expect(calls.map((call) => call.query)).toEqual([{ locale: 'en' }])
    expect(form.deleteReport.value).toMatchObject({ offline: 1, shownLive: true })
  })
})

describe('useRecordDelete of a page whose removal failed', () => {
  it.each([
    ['says it is still online when it was published', 'live', 'editorStatus.delivery.deleteFailed'],
    ['claims nothing about visitors when it was not', 'draft', 'editorStatus.delivery.deleteUpdateFailed'],
  ])('%s', async (_case, state, key) => {
    const { deps, toast } = fakeDeps([{ _events: { status: 'error', pipelines: [{ event: 'page.deleted', pipeline: 'unpublishPage', status: 'error', attempts: 1, dead: true, error: 'boom' }] } }])
    current.deps = deps
    const editor = boundaryCast<EditorExpose>(JSON.parse(JSON.stringify({ hasDelivery: true, delivery: [{ locale: 'de', state, publishedAt: 1, withheld: null }] })), 'json')
    const form = useRecordDelete({
      collection: 'pages', id: 'p1', listPath: () => '/admin/pages', referrers: () => undefined, editor: () => editor, recordName: () => 'Seite',
      locale: () => 'de', primary: () => 'de', others: () => [], navigate: () => Promise.resolve(), bypassGuard: () => {},
    })

    await form.confirmDelete()

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(`${key}editorStatus`))
  })
})
