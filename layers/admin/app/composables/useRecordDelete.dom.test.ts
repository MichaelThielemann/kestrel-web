import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import type { EditorExpose } from '../utils/editor-expose'
import { useRecordDelete } from './useRecordDelete'

const { current } = vi.hoisted((): { current: { deps: unknown } } => ({ current: { deps: null } }))

vi.mock('./useActionDeps', () => ({ useActionDeps: () => current.deps }))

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
