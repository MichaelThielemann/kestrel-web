import { describe, expect, it } from 'vitest'
import { renderProblemsReason } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { boundaryCast } from '#kestrel/cast'
import type { StaleStatus } from '#kestrel-admin/types/api'
import { deliveryNotes, failuresSaidByNotes, settledCounts, type FailedOutput } from './delivery-failures'

const t = (key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ''}`
const status = (failures: { total: number; withoutType: number }, orphans = 0) =>
  boundaryCast<StaleStatus>(
    { failures: { retrying: 0, ...failures }, orphans: orphans > 0 ? { at: 1, count: orphans } : null },
    'json',
  )
const output = (
  docId: string,
  error: string,
  what: 'render' | 'removal' = 'removal',
  attemptsLeft = 1,
): FailedOutput => ({ type: 'pages', docId, locale: '', path: `/${docId}`, what, error, since: 1, attemptsLeft })
const reader = (manages: boolean) => ({
  manages,
  canOpen: () => true,
  canWrite: () => true,
  savesCopy: () => false,
  typeLabel: (type: string) => type,
})

describe('deliveryNotes', () => {
  it('groups the failed outputs by what failed and why, each with its pages', () => {
    const listed = [
      output('a', 'access denied'),
      output('b', 'access denied', 'removal', 0),
      output('c', 'boom', 'render'),
    ]

    const notes = deliveryNotes(t, status({ total: 3, withoutType: 0 }), listed, reader(true))

    expect(notes.map((note) => [note.text, note.cause, note.server, note.rows.map((row) => row.path)])).toEqual([
      ['delivery.removalFailed{"n":2}', 'reason.seeServerMessage', 'access denied', ['/a', '/b']],
      ['delivery.renderFailedOne{"n":1}', 'reason.seeServerMessage', 'boom', ['/c']],
    ])
    expect(notes[0]?.rows.map((row) => row.note)).toEqual([undefined, 'delivery.noRetry'])
    expect(notes[0]?.rows[0]?.to).toBe('/admin/pages/a')
  })

  it('says what visitors see once for all pages, or at each page where they differ', () => {
    const kept: FailedOutput = { ...output('b', 'boom', 'render'), path: '/old', failedPath: '/b', keepsPrevious: true }
    const said = (...listed: FailedOutput[]) => {
      const [note] = deliveryNotes(t, status({ total: listed.length, withoutType: 0 }), listed, reader(true))
      return [note?.visitors, note?.rows.map((row) => row.visitors)]
    }

    expect(said(output('a', 'boom', 'render'), output('c', 'boom', 'render'))).toEqual([
      'delivery.keepsPrevious',
      [undefined, undefined],
    ])
    expect(said(kept)).toEqual(['editorStatus.live.keepsPreviousAt{"path":"/old"}', [undefined]])
    expect(said(output('a', 'boom', 'render'), kept)).toEqual([
      undefined,
      ['editorStatus.live.keepsPrevious', 'editorStatus.live.keepsPreviousAt{"path":"/old"}'],
    ])
    expect(said({ ...kept, keepsPrevious: undefined })).toEqual([undefined, [undefined]])
    expect(said(output('a', 'boom'))).toEqual([undefined, [undefined]])
  })

  it('names the block and the field of a text a render left out as the reader calls them', () => {
    const error = renderProblemsReason('/a', [
      { kind: 'text', type: 'prose', id: 'b', position: '1', field: '/body', code: 'markup-too-deep' },
    ])
    const named = {
      ...reader(true),
      blockName: () => ({ name: 'Fließtext' }),
      textName: (collection: string) => (pointer: string, type?: string) => `${collection} ${type} ${pointer}`,
    }

    const [row] =
      deliveryNotes(t, status({ total: 1, withoutType: 0 }), [output('a', error, 'render')], named)[0]?.failure?.rows ??
      []

    expect(row?.name).toBe('Fließtext')
    expect(row?.cause).toMatch(/^pages prose \/body: reason\.markup\.markup-too-deep/)
  })

  it('keeps the server text from who may not manage the system', () => {
    const [note] = deliveryNotes(t, status({ total: 1, withoutType: 0 }), [output('a', 'access denied')], reader(false))

    expect(note).toMatchObject({ cause: 'reason.unknownCause', fix: 'reason.details.editor' })
    expect(note).not.toHaveProperty('server')
  })

  it('counts what no list shows, the types the model lost and the files without a page', () => {
    const notes = deliveryNotes(t, status({ total: 15, withoutType: 2 }, 3), [output('a', 'x')], reader(true))

    expect(notes[0]?.more).toBe(0)
    expect(notes.slice(1).map((note) => [note.key, note.text, note.fix])).toEqual([
      ['hidden', 'delivery.failuresUnlisted{"n":12}', undefined],
      ['withoutType', 'delivery.withoutType{"n":2}', 'delivery.withoutTypeFix'],
      ['orphans', 'delivery.orphans{"n":3}', undefined],
    ])
  })

  it('gives who may not manage the system the referral as the fix of every note', () => {
    const notes = deliveryNotes(t, status({ total: 15, withoutType: 2 }, 3), [output('a', 'x')], reader(false))

    expect(notes.slice(1).map((note) => [note.key, note.cause, note.fix])).toEqual([
      ['hidden', undefined, 'reason.details.editor'],
      ['withoutType', undefined, 'reason.details.editor'],
      ['orphans', undefined, 'reason.details.editor'],
    ])
  })

  it.each([
    [true, false, 'editorStatus.failure.step.save'],
    [true, true, 'editorStatus.failure.step.publishCopy'],
  ])(
    'names the step that puts a repair online by what the account may do (write %s, working copy %s)',
    (write, copy, step) => {
      const reason = '/a: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message'

      const notes = deliveryNotes(t, status({ total: 1, withoutType: 0 }), [output('a', reason, 'render', 0)], {
        ...reader(true),
        canWrite: () => write,
        savesCopy: () => copy,
        canRender: () => true,
      })

      expect(notes[0]?.failure?.fix).toBe(`editorStatus.failure.fixBlockError{"step":"${step}"}`)
    },
  )

  it('names no step to somebody who may not change the page', () => {
    const reason = '/a: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message'

    const notes = deliveryNotes(t, status({ total: 1, withoutType: 0 }), [output('a', reason, 'render', 0)], {
      ...reader(true),
      canWrite: () => false,
    })

    expect(notes[0]?.failure?.fix).toBe('editorStatus.delivery.askAdmin')
  })

  it('says whether the notes cover every page counted as failed', () => {
    const rendered = [output('a', 'x', 'render'), output('b', 'y', 'render')]
    const counted = (failed: number) => ({ ...status({ total: 2, withoutType: 0 }), failed })

    expect(failuresSaidByNotes(counted(2), rendered)).toBe(true)
    expect(failuresSaidByNotes(counted(3), rendered)).toBe(false)
    expect(failuresSaidByNotes(counted(1), [output('a', 'x')])).toBe(false)
  })

  it('words a render that left parts out as the editor does, one note for pages with the same parts, without the text of the server', () => {
    const reason = (path: string) =>
      `${path}: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message`
    const listed = [output('a', reason('/a'), 'render', 0), output('b', reason('/b'), 'render', 0)]

    const notes = deliveryNotes(t, status({ total: 2, withoutType: 0 }), listed, {
      ...reader(true),
      canRender: () => true,
    })

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ rows: [{ path: '/a' }, { path: '/b' }] })
    expect(notes[0]).not.toHaveProperty('server')
    expect(notes[0]).not.toHaveProperty('cause')
    expect(notes[0]?.failure?.rows.map((row) => [row.name, row.cause])).toEqual([
      ['editor.conflictBlockQuoted{"block":"Hero"}', 'editorStatus.failure.block'],
    ])
    expect(notes[0]?.failure?.fix).toBe('editorStatus.failure.fixBlockError{"step":"editorStatus.failure.step.save"}')
  })
})

describe('failures that rendering the page again does not repair', () => {
  const TEXT = '/a: Block "prose" (position 1, id b1) has a text at "/body" that is not read: markup-too-deep'
  const THREW = '/b: Block "hero" (position 1, id b1) failed to render: TypeError; the server log has the message'

  it('count as failed while the server still tries them, not as waiting', () => {
    const counts = boundaryCast<StaleStatus>({ stale: 3, failed: 1 }, 'json')

    expect(
      settledCounts(counts, [
        output('a', TEXT, 'render', 2),
        output('b', THREW, 'render', 2),
        output('c', TEXT, 'render', 0),
        output('d', TEXT, 'removal', 2),
      ]),
    ).toMatchObject({ stale: 2, failed: 2 })
  })

  it('leave the retry and the word on the attempts to the notes they mean something for', () => {
    const notes = deliveryNotes(
      t,
      status({ total: 2, withoutType: 0 }),
      [output('b', THREW, 'render', 0), output('a', TEXT, 'render', 0)],
      reader(true),
    )

    expect(notes.map((note) => [note.renders, note.rows[0]?.note])).toEqual([
      [true, 'delivery.noRetry'],
      [undefined, undefined],
    ])
  })
})

describe('deliveryNotes for failures with a reason', () => {
  it('groups them by the reason, not by a server text that names each page, and shows the newest text', () => {
    const listed: FailedOutput[] = [
      { ...output('a', 'put "a/index.html" failed'), reason: 'storage-full', since: 1 },
      { ...output('b', 'put "b/index.html" failed'), reason: 'storage-full', since: 2 },
    ]

    const notes = deliveryNotes(t, status({ total: 2, withoutType: 0 }), listed, reader(true))

    expect(notes).toHaveLength(1)
    expect(notes[0]?.server).toBe('put "b/index.html" failed')
    expect(notes[0]?.rows).toHaveLength(2)
  })
})
