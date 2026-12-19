import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { REPLICATION_NOTE_TONES, replicationNotes, replicationNotesTone, replicationNoteView } from './replication-notes'

const codes = Object.keys(REPLICATION_NOTE_TONES)
const base = { generation: '3', lineage: 1, shippedFrames: 0, lastSyncAt: null, lastSnapshotAt: null, lastCheckpointAt: null, walBytes: 0, pendingRestore: null, segmentsSinceSnapshot: 0 }

describe('replication notes', () => {
  it.each(codes)('gives the code %s its own summary in both catalogs', (code) => {
    const view = replicationNoteView(code, 'server text')
    expect(view.summaryKey).toBe(`replication.notes.${code}`)
    expect(Object.hasOwn(en, view.summaryKey)).toBe(true)
    expect(Object.hasOwn(de, view.summaryKey)).toBe(true)
    expect(view.text).toBe('server text')
  })

  it('rates a lost lock as an error and every other known code, an empty start included, as a warning', () => {
    const tones = Object.fromEntries(codes.map((code) => [code, replicationNoteView(code, '').tone]))
    expect(tones).toEqual({
      'restore-prepared': 'warning',
      'empty-start': 'warning',
      'sync-behind': 'warning',
      'other-writer': 'warning',
      'database-size': 'warning',
      'lock-heartbeat-failed': 'warning',
      'lock-lost': 'error',
    })
  })

  it.each([
    ['a code this admin does not know', 'disk-on-fire'],
    ['a code shaped like an inherited property', 'toString'],
    ['no code', null],
  ])('falls back to the generic summary as a warning for %s and keeps the server text', (_name, code) => {
    expect(replicationNoteView(code, 'replication/sqlite: something new')).toEqual({
      code,
      summaryKey: 'replication.noteAction',
      tone: 'warning',
      text: 'replication/sqlite: something new',
    })
  })

  it('reads every entry of notes in order and ignores the joined note beside it', () => {
    const views = replicationNotes({
      ...base,
      note: 'a; b',
      notes: [{ code: 'empty-start', text: 'a' }, { code: 'lock-lost', text: 'b' }],
    })
    expect(views.map((v) => [v.summaryKey, v.text])).toEqual([['replication.notes.empty-start', 'a'], ['replication.notes.lock-lost', 'b']])
    expect(replicationNotesTone(views)).toBe('error')
  })

  it('shows the note of a status without notes with the generic summary, and nothing for an empty status', () => {
    expect(replicationNotes({ ...base, note: 'replication/sqlite: no sync' })).toEqual([replicationNoteView(null, 'replication/sqlite: no sync')])
    expect(replicationNotes({ ...base, note: null })).toEqual([])
    expect(replicationNotes({ ...base, note: 'ignored', notes: [] })).toEqual([])
    expect(replicationNotes(null)).toEqual([])
    expect(replicationNotesTone([])).toBe('warning')
  })
})
