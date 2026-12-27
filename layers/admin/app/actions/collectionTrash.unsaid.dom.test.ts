import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import { runAction } from '#kestrel-core/app/utils/actions'
import { fixOf, technicalOf } from '../utils/display-text'
import { holdSystemManager } from '../utils/reason-text'
import { restoreTrash } from './collectionTrash'
import { fakeDeps } from './__fixtures__/fake-deps'
import { trashProblems } from '../utils/collection-trash'

const row = boundaryCast<CollectionTrashItem>(
  {
    id: 'e1',
    type: 'pages',
    documentId: 'd1',
    kind: 'document',
    locale: 'en',
    fields: { title: 'Home' },
    deletedAt: 1,
    deletedBy: { id: 'u', name: 'Ada' },
    expiresAt: 2,
    translations: [],
  },
  'json',
)

async function answerTo(message: string, fields: { field: string; message: string }[]) {
  const error = Object.assign(new Error(message), {
    status: 400,
    name: 'ApiError',
    data: { error: message, code: 'VALIDATION', retryable: false, requestId: 'run-7', details: { fields } },
  })
  const { deps } = fakeDeps([error])
  const result = await runAction(restoreTrash, {
    deps,
    collection: 'pages',
    items: [row],
    refresh: vi.fn(() => undefined),
  })
  const outcomes = result.ok ? (result.result?.outcomes ?? []) : []
  return { said: outcomes[0]?.message ?? '', row: trashProblems(deps.t, outcomes, () => 'Home')[0]?.text ?? '' }
}

const refusedFor = async (message: string, fields: { field: string; message: string }[]): Promise<string> =>
  technicalOf((await answerTo(message, fields)).said)
    .filter((part) => part.server)
    .map((part) => part.text)
    .join(' | ')

describe('the server text of a restore from the trash that is refused', () => {
  afterEach(() => holdSystemManager(false))

  it('adds what the answer names and its message does not repeat, for who may manage the system', async () => {
    holdSystemManager(true)

    expect(
      await refusedFor('content/default: pages: invalid', [
        { field: 'status', message: 'cannot be "published" for de: metaTitle missing' },
      ]),
    ).toBe('pages: invalid; status: cannot be "published" for de: metaTitle missing')
  })

  it('says once what the message already says', async () => {
    holdSystemManager(true)

    expect(
      await refusedFor('content/default: status cannot be "published" for de', [
        { field: 'status', message: 'cannot be "published" for de' },
      ]),
    ).toBe('status cannot be "published" for de')
  })

  it('keeps whom to ask where only part of the causes has words', async () => {
    const { row } = await answerTo('content/default: pages: invalid', [
      { field: 'title', message: 'is required' },
      { field: 'status', message: 'is reserved by the house style' },
    ])

    expect(fixOf(row)).toBe('reason.details.editor')
  })

  it('asks nobody where every cause has words', async () => {
    expect(
      fixOf((await answerTo('content/default: pages: invalid', [{ field: 'title', message: 'is required' }])).row),
    ).toBeUndefined()
  })
})
