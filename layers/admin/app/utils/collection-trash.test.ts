import { describe, expect, it } from 'vitest'
import { trashComesBack, trashName, trashProblems, trashStatus } from './collection-trash'
import type { TrashRestoreOutcome } from '../actions/collectionTrash'

const workflow = { field: 'status', live: 'published', draft: 'draft' }
const row = (id: string, kind: 'document' | 'translation', fields: Record<string, unknown>) => ({ id, kind, fields })

describe('trashStatus', () => {
  it('reads the stored status and treats a document without one as a draft', () => {
    expect(trashStatus(row('a', 'document', { status: 'published' }), workflow)).toBe('published')
    expect(trashStatus(row('a', 'document', {}), workflow)).toBe('draft')
  })

  it('knows no status for a translation that does not carry the field, or without a workflow', () => {
    expect(trashStatus(row('a', 'translation', { title: 'x' }), workflow)).toBeUndefined()
    expect(trashStatus(row('a', 'document', { status: 'published' }), undefined)).toBeUndefined()
  })
})

describe('trashComesBack', () => {
  const run = { method: 'POST', path: '/x' } as const

  it('is live without steps, and for a caller who holds a step into the live state', () => {
    expect(trashComesBack(undefined, workflow)).toBe('live')
    expect(trashComesBack([{ to: 'published', run }], workflow)).toBe('live')
    expect(
      trashComesBack(
        [
          { to: 'review', run },
          { to: 'published', run },
        ],
        workflow,
      ),
    ).toBe('live')
  })

  it('is draft when the served steps into the live state carry no capability for the caller', () => {
    expect(trashComesBack([{ to: 'published' }, { to: 'review', run }], workflow)).toBe('draft')
  })

  it('is unknown when no served step leads into the live state', () => {
    expect(trashComesBack([{ to: 'review', run }], workflow)).toBe('unknown')
    expect(trashComesBack([], workflow)).toBe('unknown')
  })
})

describe('trashName', () => {
  const fields = { state: { type: 'choice' }, question: { type: 'text' }, slug: { type: 'slug' } }

  it('is the name the editor gave the entry, before a slug or any other text it held', () => {
    expect(trashName({ fields: { state: 'draft', slug: 'why', question: 'Why?' } }, 'Untitled', fields)).toBe('Why?')
  })

  it('falls back to what else names the entry where that field was empty', () => {
    expect(trashName({ fields: { state: 'draft', slug: 'why', question: '' } }, 'Untitled', fields)).toBe('why')
    expect(trashName({ fields: {} }, 'Untitled', fields)).toBe('Untitled')
  })
})

describe('trashProblems for a refused row', () => {
  const t = (key: string) => key
  const outcome = (over: Partial<TrashRestoreOutcome>): TrashRestoreOutcome => ({
    id: 'e1',
    kind: 'document',
    restored: false,
    locales: [],
    kept: [],
    lines: ['Title: required.'],
    refusal: 'other',
    ...over,
  })
  const problem = (over: Partial<TrashRestoreOutcome>) => trashProblems(t, [outcome(over)], () => 'Home')[0]

  it('leaves the general sentence out where the lines name the cause, and keeps whom to ask about the rest and the server text', () => {
    const technical = [{ text: 'raw', server: true }]

    expect(
      problem({
        named: true,
        message: { message: 'trash.refusal.other', fix: 'reason.details.editor', technical, unworded: 'part' },
      })?.text,
    ).toEqual({ message: '', technical, fix: 'reason.details.editor', unworded: 'part' })
  })

  it('puts the cause behind the language of a translation that stayed, and several under it', () => {
    const reason = (lines: string[]) =>
      problem({
        restored: true,
        kept: [{ id: 'e2', locale: 'en', refusal: 'other', named: true, message: 'raw', lines, fix: 'Do this.' }],
      })?.parts?.[0]?.reason

    expect(reason(['Address taken.'])).toEqual({ message: 'EN: Address taken.', fix: 'Do this.' })
    expect(reason(['Address taken.', 'Title: required.'])).toEqual({
      message: 'EN:',
      lines: ['Address taken.', 'Title: required.'],
      fix: 'Do this.',
    })
  })

  it('keeps both where no line names a cause', () => {
    const message = { message: 'trash.refusal.other', fix: 'reason.details.editor', unworded: 'part' as const }

    expect(problem({ message })?.text).toEqual(message)
  })

  it('asks nobody where the reason of the refusal is a sentence of its own', () => {
    expect(
      problem({
        refusal: 'references',
        message: { message: 'trash.refusal.other', fix: 'reason.details.editor', unworded: 'part' },
      })?.text,
    ).toEqual({ message: 'trash.refusal.references', fix: 'trash.refusal.references.fix', unworded: 'part' })
  })

  it.each([
    [{ refusal: 'path', path: '/home' }, 'trash.refusal.path'],
    [{ refusal: 'path' }, 'trash.refusal.pathUnknown'],
    [{ refusal: 'unique' }, 'trash.refusal.unique'],
    [{ refusal: 'unique', field: 'Short code' }, 'trash.refusal.uniqueField'],
    [{ refusal: 'exists' }, 'trash.refusal.exists'],
    [{ refusal: 'stale' }, 'trash.refusal.stale'],
    [{ refusal: 'confirm' }, 'trash.refusal.confirm'],
    [{ refusal: 'gone' }, 'trash.refusal.left'],
    [{ refusal: 'gone', kind: 'translation' }, 'trash.refusal.gone'],
  ] as const)('says what keeps the row and, apart from it, what to do: %o', (over, key) => {
    expect(problem({ ...over, lines: [] })?.text).toEqual({ message: key, fix: `${key}.fix` })
  })
})
