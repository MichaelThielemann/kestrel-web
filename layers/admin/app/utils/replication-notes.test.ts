import { describe, expect, it } from 'vitest'
import { unusedReplicaNote } from '../../../../node_modules/@michaelthielemann/kestrel-replication-sqlite/dist/restoreFreshness.js'
import { describeRestore } from '../../../../node_modules/@michaelthielemann/kestrel-contracts/dist/helpers/prepared-restore.js'
import { boundaryCast } from '#kestrel/cast'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import {
  NOTE_PARTS,
  replicationNoteBody,
  replicationNoteNeedsAction,
  type ReplicationNoteBody,
} from './replication-note-body'
import {
  REPLICATION_NOTE_TONES,
  replicationNoteGroups,
  replicationNotes,
  replicationNotesTitleKey,
  replicationNotesTone,
  replicationNoteView,
  type ReplicationNoteView,
} from './replication-notes'

const codes = Object.keys(REPLICATION_NOTE_TONES)
const base = {
  generation: '3',
  lineage: 1,
  shippedFrames: 0,
  lastSyncAt: null,
  lastSnapshotAt: null,
  lastCheckpointAt: null,
  walBytes: 0,
  pendingRestore: null,
  segmentsSinceSnapshot: 0,
}

describe('replication notes', () => {
  it('asks for action on every note that still endangers stored content or leaves a restore open', () => {
    const facts = { failing: true, superseded: { generation: 'a', keptUntil: 5 } }
    const quiet = codes.filter((code) => !replicationNoteNeedsAction(replicationNoteView(code, '', facts)))
    expect(quiet.sort()).toEqual([
      'database-size',
      'empty-start',
      'files-check-failed',
      'lock-check-failed',
      'restore-applied',
    ])
    expect(
      replicationNoteNeedsAction(
        replicationNoteView('superseded-generation', '', { superseded: { generation: 'a', keptUntil: null } }),
      ),
    ).toBe(false)
    expect(replicationNoteNeedsAction(replicationNoteView('write-back-failed', '', { failing: false }))).toBe(false)
    expect(replicationNoteNeedsAction(replicationNoteView('disk-on-fire', ''))).toBe(false)
  })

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
      'restore-rejected': 'warning',
      'replica-unused': 'error',
      'restore-applied': 'warning',
      'restore-superseded': 'warning',
      'wal-lost': 'error',
      'earlier-loss': 'warning',
      'files-check-failed': 'warning',
      'empty-start': 'warning',
      'sync-behind': 'warning',
      'other-writer': 'warning',
      'database-size': 'warning',
      'lock-check-failed': 'warning',
      'lock-lost': 'error',
      'write-back-failed': 'error',
      'local-start': 'warning',
      'superseded-generation': 'warning',
      'restore-elsewhere': 'warning',
    })
  })

  it.each([
    ['a code this admin does not know', 'disk-on-fire'],
    ['a code shaped like an inherited property', 'toString'],
  ])('reads %s in the list as a neutral further hint, a warning, and keeps the server text', (_name, code) => {
    expect(replicationNoteView(code, 'replication/sqlite: something new')).toEqual({
      code,
      summaryKey: 'replication.notes.unknown',
      tone: 'warning',
      text: 'replication/sqlite: something new',
    })
  })

  describe('an unused replica, read from the note kestrel builds', () => {
    const generation = '20261223T104816Z-01a2a28419e4'
    const now = Date.UTC(2026, 2, 5, 0, 0, 0)
    const note = async (backedUpAt: string | null, list: () => Promise<unknown>) => {
      const config = boundaryCast<Parameters<typeof unusedReplicaNote>[0]>(
        { file: '/srv/kestrel.db', prefix: 'database/', retentionSeconds: 172_800 },
        'host',
      )
      const made = await unusedReplicaNote(
        config,
        boundaryCast<Parameters<typeof unusedReplicaNote>[1]>({ list }, 'host'),
        backedUpAt,
        now,
      )
      return replicationNoteView('replica-unused', made?.note.text ?? '')
    }
    const holding = () => Promise.resolve({ ok: true, value: [{ key: `database/gen/${generation}/snapshot.db` }] })
    const unreachable = () => Promise.resolve({ ok: false, error: { message: 'connect ECONNREFUSED' } })
    const body = (view: ReplicationNoteView) =>
      replicationNoteBody(
        (key, params) => [key, ...Object.values(params ?? {})].join(' '),
        view,
        (ms) => new Date(ms).toISOString(),
      )
    const steps = (b: ReplicationNoteBody) =>
      (b.procedure?.lists ?? []).map((list) => [list.heading, list.steps.map((step) => step.command ?? step.text)])

    it('states the moment of the data, then the generation and how long it is kept as facts', async () => {
      const b = body(await note('2026-03-04T05:06:07.000Z', holding))
      expect(b.lead).toBe('replication.notes.replica-unused.at 2026-03-04T05:06:07.000Z')
      expect(b.facts).toEqual([
        { label: 'replication.generation', value: generation, copy: true },
        { label: 'replication.note.keptUntil', value: '2026-03-07T00:00:00.000Z', copy: false },
      ])
      expect([b.brief, b.untilRestart, b.fix]).toEqual([true, 'replication.note.untilRestart', undefined])
    })

    it('says what restoring loses outside the guide, which has one list per kind of disk', async () => {
      const b = body(await note(null, holding))
      expect(b.consequences).toEqual(['replication.replicaUnused.loses'])
      expect(steps(b)).toEqual([
        [
          'replication.note.sameDisk',
          [
            'replication.replicaUnused.same0',
            'replication.replicaUnused.same1',
            'replication.note.restart',
            'replication.replicaUnused.same3',
            'replication.note.restart',
          ],
        ],
        [
          'replication.note.ephemeralDisk',
          [
            'replication.replicaUnused.ephemeral0',
            'replication.replicaUnused.ephemeral1',
            `kestrel restore --generation ${generation}`,
          ],
        ],
      ])
      expect(b.procedure?.name).toBe('replication.note.commandFor replication.replicaUnused.title')
    })

    it('says that the replica could not be checked, what a restore loses, and when to restore from it', async () => {
      const b = body(await note('2026-03-04T05:06:07.000Z', unreachable))
      expect(b.more).toEqual(['replication.replicaUnused.unchecked'])
      expect([b.facts, b.consequences, b.untilRestart]).toEqual([
        [],
        ['replication.replicaUnused.loses'],
        'replication.note.untilRestart',
      ])
      expect(steps(b)).toEqual([
        [
          'replication.note.sameDisk',
          [
            'replication.note.noteSteps',
            'replication.replicaUnused.check1',
            'replication.replicaUnused.check2',
            'replication.replicaUnused.checkRestore',
            'replication.note.restart',
            'replication.replicaUnused.check3',
            'replication.note.restart',
          ],
        ],
        [
          'replication.note.ephemeralDisk',
          [
            'replication.note.noteSteps',
            'replication.replicaUnused.check1',
            'replication.replicaUnused.ephemeral1',
            'replication.replicaUnused.checkEphemeral',
          ],
        ],
      ])
    })

    it('leaves the milliseconds out of its moments', async () => {
      expect(body(await note('2026-03-04T05:06:07.973Z', holding)).lead).toBe(
        'replication.notes.replica-unused.at 2026-03-04T05:06:07.000Z',
      )
    })

    it('points to the technical details for a note it cannot read, with what the restore loses beside the fix', () => {
      const b = body(replicationNoteView('replica-unused', 'something else'))
      expect([b.lead, ...b.more]).toEqual(['replication.notes.replica-unused', 'replication.replicaUnused.details'])
      expect([b.fix, b.consequences, b.procedure]).toEqual([
        'replication.fix.replica-unused',
        ['replication.replicaUnused.loses'],
        undefined,
      ])
    })
  })

  describe('a restore from a generation that had been written over the one of an ended server', () => {
    const keptUntil = Date.UTC(2026, 2, 7, 0, 0, 0, 512)
    const body = (kept: number | null) => {
      const [view] = replicationNotes(
        boundaryCast<Parameters<typeof replicationNotes>[0]>(
          {
            notes: [
              {
                code: 'superseded-generation',
                text: 'x',
                generation: '20261224T000000Z-b',
                supersededGeneration: '20261223T000000Z-a',
                sealedAt: null,
                keptUntil: kept,
              },
            ],
          },
          'host',
        ),
      )
      return replicationNoteBody(
        (key) => key,
        view!,
        (ms) => new Date(ms).toISOString(),
      )
    }

    it('names the other generation and how long it is kept, and restores it on either kind of disk', () => {
      const b = body(keptUntil)
      expect([b.lead, b.effects, b.fix]).toEqual([
        'replication.notes.superseded-generation',
        ['replication.effect.superseded-generation'],
        'replication.fix.superseded-generation',
      ])
      expect(b.facts).toEqual([
        { label: 'replication.supersededGeneration.label', value: '20261223T000000Z-a', copy: true },
        { label: 'replication.note.keptUntil', value: '2026-03-07T00:00:00.000Z', copy: false },
      ])
      expect([b.consequences, b.untilRestart, b.brief]).toEqual([
        ['replication.supersededGeneration.loses'],
        'replication.note.untilRestart',
        false,
      ])
      expect(
        (b.procedure?.lists ?? []).map((list) => [list.heading, list.steps.map((step) => step.command ?? step.text)]),
      ).toEqual([
        [
          'replication.note.sameDisk',
          ['replication.note.noteSteps', 'replication.supersededGeneration.same1', 'replication.note.restart'],
        ],
        [
          'replication.note.ephemeralDisk',
          ['replication.note.noteSteps', 'kestrel restore --generation 20261223T000000Z-a'],
        ],
      ])
    })

    it('offers no restore once the replica no longer holds that generation', () => {
      const b = body(null)
      expect(b.effects).toEqual(['replication.supersededGeneration.gone'])
      expect([b.facts, b.consequences, b.procedure, b.fix]).toEqual([[], [], undefined, undefined])
    })
  })

  describe('a restore the backup prepared, read from the note kestrel builds', () => {
    const file = '/srv/my data/kestrel.db'
    const kept = `${file}.previous-20261223T104816.123Z`
    const applied = (previous: string | null) =>
      describeRestore(
        file,
        'replication',
        'backup',
        boundaryCast<Parameters<typeof describeRestore>[3]>({ outcome: 'applied', file, previous }, 'host'),
      )?.message ?? ''
    const bodyIn = (catalog: typeof en, text: string) =>
      replicationNoteBody(
        (key, params) =>
          Object.entries(params ?? {}).reduce(
            (out, [name, value]) => out.replaceAll(`{${name}}`, String(value)),
            new Map(Object.entries(catalog)).get(key) ?? key,
          ),
        replicationNoteView('restore-applied', text),
        String,
      )
    const all = (b: ReplicationNoteBody) =>
      (b.procedure?.lists ?? []).flatMap((list) => list.steps.map((step) => step.text))

    it.each([
      [
        'en',
        en,
        [
          'Note down or print these steps.',
          'Stop the server.',
          'Move the database with its `-wal` and `-shm` somewhere else.',
          `Rename \`${kept}\` and, if present, \`${kept}-wal\` to the old names.`,
          'Start the server.',
        ],
      ],
      [
        'de',
        de,
        [
          'Diese Schritte notieren oder ausdrucken.',
          'Server stoppen.',
          'Datenbank samt `-wal` und `-shm` an einen anderen Ort verschieben.',
          `\`${kept}\` und, falls vorhanden, \`${kept}-wal\` auf die alten Namen umbenennen.`,
          'Server starten.',
        ],
      ],
    ])(
      'names in %s the kept file, to copy and in the steps, the database moved away before it takes its name',
      (_lang, catalog, expected) => {
        const b = bodyIn(catalog, `replication/sqlite: ${applied(kept)}`)
        expect(b.facts.map((fact) => [fact.value, fact.copy])).toEqual([[kept, true]])
        expect(all(b)).toEqual(expected)
        expect(b.consequences).toEqual([catalog['replication.restoreApplied.loses']])
        expect(b.untilRestart).toBe(catalog['replication.note.untilRestart'])
      },
    )

    it.each([
      ['there was no database before', applied(null)],
      ['is worded in a way this admin does not know', 'the former database now lives at /srv/kestrel.db.previous-1'],
    ])('names no kept file and gives no way back when the note says %s', (_name, text) => {
      const b = bodyIn(en, text)
      expect([b.facts, b.procedure, b.untilRestart, b.consequences, b.more]).toEqual([[], undefined, undefined, [], []])
      expect(b.lead).toBe(en['replication.notes.restore-applied'])
    })
  })

  describe('the parts of the other notes', () => {
    const body = (code: string, catalog: typeof en) =>
      replicationNoteBody(
        (key) => new Map(Object.entries(catalog)).get(key) ?? key,
        replicationNoteView(code, ''),
        String,
      )
    const all = (b: ReplicationNoteBody) => (b.procedure?.lists ?? []).flatMap((list) => list.steps)
    const withPart = (part: 'effect' | 'fix') =>
      codes.filter((code) => new Map(Object.entries(NOTE_PARTS)).get(code)?.[part] === true)

    it('keeps what a note says about stored content in the message, on every page', () => {
      expect(withPart('effect')).toEqual([
        'restore-prepared',
        'restore-rejected',
        'wal-lost',
        'earlier-loss',
        'sync-behind',
        'other-writer',
        'local-start',
        'superseded-generation',
        'restore-elsewhere',
      ])
      for (const catalog of [en, de]) {
        for (const code of withPart('effect')) {
          const text = new Map(Object.entries(catalog)).get(`replication.effect.${code}`)
          expect(text).toBeDefined()
          expect(body(code, catalog).effects).toEqual([text])
        }
      }
    })

    it('names a fix apart from the message only where one is likely to help', () => {
      expect(withPart('fix')).toEqual([
        'restore-rejected',
        'wal-lost',
        'earlier-loss',
        'files-check-failed',
        'empty-start',
        'other-writer',
        'lock-check-failed',
        'lock-lost',
        'local-start',
        'restore-elsewhere',
      ])
      for (const code of codes.filter(
        (c) => !['replica-unused', 'restore-applied', 'restore-superseded'].includes(c),
      )) {
        expect(body(code, en).fix).toBe(
          withPart('fix').includes(code) ? new Map(Object.entries(en)).get(`replication.fix.${code}`) : undefined,
        )
      }
    })

    it('words no message and no fix as a request', () => {
      const requests = Object.entries(de).filter(
        ([key, text]) =>
          /^replication\.(notes|effect|fix|replicaUnused|restoreApplied|restoreSuperseded|supersededGeneration|note)\.|^images\.(failure|fix)/.test(
            key,
          ) && /\b\p{Lu}\p{L}+en Sie\b|[Bb]itte|Platte|hinweis weg/u.test(text),
      )
      expect(requests).toEqual([])
    })

    it.each([
      ['en', en],
      ['de', de],
    ])('says in %s which restore was applied, what preparing the backup again replaces, and how', (_lang, catalog) => {
      const b = body('restore-superseded', catalog)
      expect(b.more.join(' ')).toContain('`.restore-superseded-<')
      expect(b.consequences).toEqual([catalog['replication.restoreSuperseded.loses']])
      expect(b.untilRestart).toBe(catalog['replication.note.untilRestart'])
      expect(b.procedure?.lists.map((list) => [list.heading, list.steps.length])).toEqual([[undefined, 3]])
      expect(all(b)[0]?.text).toBe(catalog['replication.note.noteSteps'])
      expect(all(b)[1]?.text).toContain('`backup.restore`')
      expect(all(b)[1]?.text).toContain('`key`')
      expect(all(b)[1]?.text).toContain('`backup.listVersions`')
      expect(all(b)[1]?.text).toContain(catalog === de ? 'Pipeline' : 'pipeline')
    })

    it('sets the first sentence of a longer message apart and keeps the rest complete', () => {
      const b = body('empty-start', en)
      expect(`${b.lead} ${b.more.join(' ')}`).toBe(en['replication.notes.empty-start'])
      expect(b.more).toHaveLength(1)
    })

    it('leaves a short place without the rest and the fix only for the notes listed for it', () => {
      const cut = codes.filter(
        (code) =>
          !['replica-unused', 'restore-applied', 'restore-superseded', 'superseded-generation'].includes(code) &&
          body(code, en).brief,
      )
      expect(cut).toEqual(['restore-rejected', 'files-check-failed', 'lock-check-failed'])
      expect(body('empty-start', en).brief).toBe(false)
      expect(['lock-lost', 'earlier-loss', 'sync-behind', 'wal-lost'].filter((code) => body(code, en).brief)).toEqual(
        [],
      )
      expect(body('not-yet-known', en).brief).toBe(false)
    })
  })

  it('says what a restart before the check costs as part of the message about a lost database file', () => {
    expect(en['replication.effect.wal-lost']).toBe('A restart before the check discards saved changes.')
    expect(de['replication.effect.wal-lost']).toBe('Ein Neustart vor der Prüfung verwirft gespeicherte Änderungen.')
  })

  it('reads the lone note of an older kestrel with the generic summary', () => {
    expect(replicationNoteView(null, 'x').summaryKey).toBe('replication.noteAction')
  })

  it('groups the hints by tone, errors first, and leaves out an empty tone', () => {
    const views = ['database-size', 'lock-lost', 'sync-behind'].map((code) => replicationNoteView(code, code))
    expect(replicationNoteGroups(views).map((g) => [g.tone, g.notes.map((n) => n.text)])).toEqual([
      ['error', ['lock-lost']],
      ['warning', ['database-size', 'sync-behind']],
    ])
    expect(replicationNoteGroups(views.slice(0, 1)).map((g) => g.tone)).toEqual(['warning'])
  })

  it('titles a box by its tone and the plural category of its count', () => {
    expect(replicationNotesTitleKey('error', 'one')).toBe('replication.errorTitle_one')
    expect(replicationNotesTitleKey('error', 'other')).toBe('replication.errorTitle_other')
    expect(replicationNotesTitleKey('warning', 'one')).toBe('replication.noteTitle_one')
    expect(replicationNotesTitleKey('warning', 'other')).toBe('replication.noteTitle_other')
    for (const key of [
      'replication.errorTitle_one',
      'replication.errorTitle_other',
      'replication.noteTitle_one',
      'replication.noteTitle_other',
      'replication.notes.unknown',
    ]) {
      expect(Object.hasOwn(en, key) && Object.hasOwn(de, key)).toBe(true)
    }
  })

  it('reads every entry of notes in order and ignores the joined note beside it', () => {
    const views = replicationNotes({
      ...base,
      note: 'a; b',
      notes: [
        { code: 'empty-start', text: 'a' },
        { code: 'lock-lost', text: 'b' },
      ],
    })
    expect(views.map((v) => [v.summaryKey, v.text])).toEqual([
      ['replication.notes.empty-start', 'a'],
      ['replication.notes.lock-lost', 'b'],
    ])
    expect(replicationNotesTone(views)).toBe('error')
  })

  it('shows the note of a status without notes with the generic summary, and nothing for an empty status', () => {
    expect(replicationNotes({ ...base, note: 'replication/sqlite: no sync' })).toEqual([
      replicationNoteView(null, 'replication/sqlite: no sync'),
    ])
    expect(replicationNotes({ ...base, note: null })).toEqual([])
    expect(replicationNotes({ ...base, note: 'ignored', notes: [] })).toEqual([])
    expect(replicationNotes(null)).toEqual([])
    expect(replicationNotesTone([])).toBe('warning')
  })
})

describe('a failed write-back', () => {
  it('has a fix only while writing fails and where the cause says what helps', () => {
    expect(replicationNoteView('write-back-failed', '', { reason: 'storage-full', failing: true }).fixKey).toBe(
      'replication.notes.write-back-failed.fix.storage-full',
    )
    expect(
      replicationNoteView('write-back-failed', '', { reason: 'storage-full', failing: false }).fixKey,
    ).toBeUndefined()
    expect(replicationNoteView('write-back-failed', '', { reason: 'storage-io-failed', failing: true }).fixKey).toBe(
      'replication.notes.write-back-failed.fix.storage-io-failed',
    )
  })

  const note = (facts: { reason: string; failing: boolean }) =>
    replicationNoteView('write-back-failed', 'server text', facts)

  it.each(['storage-full', 'storage-read-only', 'storage-access-denied', 'storage-io-failed'])(
    'names the cause of %s',
    (reason) => {
      expect(note({ reason, failing: true }).summaryKey).toBe(`replication.notes.write-back-failed.${reason}`)
    },
  )

  it('says that the cause is unknown for any other reason, and names the held log once writing works again', () => {
    expect(note({ reason: 'storage-unknown', failing: true }).summaryKey).toBe('replication.notes.write-back-failed')
    expect(note({ reason: 'storage-full', failing: false }).summaryKey).toBe('replication.notes.write-back-failed.held')
  })
})

describe('a failed write-back of unknown cause', () => {
  it('has the fix of an administrator while writing fails, and none once it works again', () => {
    expect(replicationNoteView('write-back-failed', '', { reason: 'storage-unknown', failing: true }).fixKey).toBe(
      'replication.fix.support',
    )
    expect(replicationNoteView('write-back-failed', '', { failing: true }).fixKey).toBe('replication.fix.support')
    expect(
      replicationNoteView('write-back-failed', '', { reason: 'storage-unknown', failing: false }).fixKey,
    ).toBeUndefined()
  })
})
