import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { TrashRestoreOutcome } from '../actions/collectionTrash'
import { afterRestore, agreedTo, nextQuestions } from './trash-questions'

const item = (id: string) =>
  boundaryCast<CollectionTrashItem>(
    {
      id,
      type: 'pages',
      documentId: `d-${id}`,
      kind: 'document',
      locale: 'en',
      fields: { title: 'Home' },
      translations: [{ id: `${id}-de`, locale: 'de' }],
    },
    'json',
  )
const outcome = (id: string, over: Partial<TrashRestoreOutcome> = {}): TrashRestoreOutcome => ({
  id,
  kind: 'document',
  restored: false,
  locales: [],
  kept: [],
  lines: [],
  ...over,
})
const teaser = [{ field: 'teaser', reason: 'no-field' as const }]
const note = [{ field: 'note', reason: 'no-field' as const }]

describe('what a run of restores leaves to ask', () => {
  it('asks for one consent after the other, and keeps the one that was given', () => {
    const first = afterRestore([], [{ item: item('a'), agreed: {} }], [outcome('a', { refusal: 'omit', omit: teaser })])
    expect(first.settled).toEqual([])
    expect(first.questions.map(({ agreed }) => agreed)).toEqual([{ omit: teaser }])

    const second = afterRestore([], first.questions, [outcome('a', { refusal: 'confirm' })])
    expect(second.questions.map(({ agreed }) => agreed)).toEqual([{ omit: teaser, confirmed: true }])
  })

  it('asks about lost parts before it asks about pages that are public again, never in one question', () => {
    const { questions } = afterRestore(
      [],
      ['a', 'b', 'c'].map((id) => ({ item: item(id), agreed: {} })),
      [
        outcome('a', { refusal: 'confirm' }),
        outcome('b', { refusal: 'omit', omit: teaser }),
        outcome('c', { refusal: 'omit', omit: note }),
      ],
    )
    const { asked, waiting } = nextQuestions(questions)
    expect([asked, waiting].map((list) => list.map((question) => question.item.id))).toEqual([['b', 'c'], ['a']])
    expect(nextQuestions(waiting)).toEqual({ asked: waiting, waiting: [] })
  })

  it('asks again about another set of parts, and a yes then names that set alone', () => {
    const { questions } = afterRestore(
      [],
      [{ item: item('a'), agreed: { omit: teaser, confirmed: true } }],
      [outcome('a', { refusal: 'omit', omit: note })],
    )
    expect(questions.map(({ agreed }) => agreed)).toEqual([{ omit: note, confirmed: true }])
  })

  it('asks about a translation of a document that came back on its own, and counts it as one that stayed until the answer', () => {
    const kept = [
      { id: 'a-de', locale: 'de', refusal: 'omit' as const, omit: note, message: '', lines: [] },
      { id: 'a-fr', locale: 'fr', refusal: 'stale' as const, message: '', lines: [] },
    ]
    const { settled, questions } = afterRestore(
      [],
      [{ item: item('a'), agreed: { confirmed: true, omit: teaser } }],
      [outcome('a', { restored: true, locales: ['en'], kept })],
    )

    expect(settled[0]?.kept.map(({ id }) => id)).toEqual(['a-de', 'a-fr'])
    expect(questions).toMatchObject([
      {
        parent: 'a',
        agreed: { confirmed: true, omit: note },
        item: { id: 'a-de', kind: 'translation', locale: 'de', documentId: 'd-a', translations: [] },
      },
    ])
    expect(agreedTo(settled, questions)[0]?.kept.map(({ id }) => id)).toEqual(['a-fr'])
  })

  it('counts a translation that then came back with its document, and tells one that did not on its own', () => {
    const parent = outcome('a', { restored: true, locales: ['en'] })
    const requests = [{ item: item('a-de'), agreed: { omit: note }, parent: 'a' }]
    const replaced = [{ path: '/status', value: 'review', written: 'draft' }]

    expect(
      afterRestore([parent], requests, [outcome('a-de', { restored: true, locales: ['de'], replaced })]).settled,
    ).toEqual([{ ...parent, locales: ['en', 'de'], replaced }])
    expect(
      afterRestore([parent], requests, [outcome('a-de', { refusal: 'stale' })]).settled.map(({ id }) => id),
    ).toEqual(['a', 'a-de'])
  })
})
