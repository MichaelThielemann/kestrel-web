import { describe, expect, it } from 'vitest'
import { isExpectedFirstStart, replicationNoteKinds } from './replication-note'

const EMPTY = 'replication/sqlite: the replica under replica/gen/ held no snapshot at start, so the database started empty; that is expected on a first start. On any other start, check that the blobstore and prefix are the ones this environment wrote to: the first sync writes this empty database as the newest generation of the replica'
const BEHIND = 'replication/sqlite: no sync has succeeded since 2026-09-19T09:00:00.000Z; syncs are called about every 60 s; the last one failed: timeout; a start on a fresh disk restores the replica as of the last successful sync'
const RESTORE = 'replication/sqlite: a restore is prepared; restart the process on this disk to apply it (a new instance on an empty disk never sees it)'

describe('replicationNoteKinds', () => {
  it('reads the empty first start, with its own semicolons, as one situation', () => {
    expect(replicationNoteKinds(EMPTY)).toEqual(['emptyStart'])
    expect(isExpectedFirstStart(replicationNoteKinds(EMPTY))).toBe(true)
  })

  it('reads a lagging sync with its details as one situation', () => {
    expect(replicationNoteKinds(BEHIND)).toEqual(['syncBehind'])
  })

  it('lists every situation of a joined note in a fixed order', () => {
    expect(replicationNoteKinds(`${BEHIND}; ${RESTORE}`)).toEqual(['restorePrepared', 'syncBehind'])
    expect(isExpectedFirstStart(replicationNoteKinds(`${EMPTY}; ${RESTORE}`))).toBe(false)
  })

  it('reads the other writer and the database size', () => {
    expect(replicationNoteKinds('replication/sqlite: another process writes to this replica (replica/lease, seen 2026-09-19T09:00:00.000Z); stop it')).toEqual(['otherWriter'])
    expect(replicationNoteKinds('replication/sqlite: the database is 900 bytes, above databaseSizeNoteBytes (800); every snapshot holds a full copy in memory')).toEqual(['largeDatabase'])
  })

  it('adds other for a text it does not know, alone or beside a known one', () => {
    expect(replicationNoteKinds('replication/sqlite: something new')).toEqual(['other'])
    expect(replicationNoteKinds(`${RESTORE}; persistence/sqlite: the lock file was replaced`)).toEqual(['restorePrepared', 'other'])
  })
})
