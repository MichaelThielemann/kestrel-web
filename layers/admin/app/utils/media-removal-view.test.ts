import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { Translate } from '../actions/types'
import { messageOf } from './display-text'
import { removalState, type RemovalDialogState, type RemovalEntry, type RemovalFolder } from './media-removal'
import { PREVIEW_ROWS, removalFacts, removalView } from './media-removal-view'

const t: Translate = (key, params = {}) => {
  const template = (en as Record<string, string>)[key] ?? key
  return Object.entries(params).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), template)
}

const page = (id: string) => ({ type: 'pages', id, fields: ['hero'] })
const entry = (id: string, refs: RemovalEntry['refs'] = []): RemovalEntry => ({
  id,
  name: `${id}.jpg`,
  path: `/media/${id}.jpg`,
  contentType: 'image/jpeg',
  refs,
  ...(refs.length ? { refused: true } : {}),
})

function deleteState(entries: RemovalEntry[], init: Partial<RemovalDialogState> = {}): RemovalDialogState {
  const deletable = entries.filter((e) => !e.refs.length).length
  return removalState('delete', {
    files: entries.length,
    entries,
    deletable,
    deletableFolders: init.folders ? null : 0,
    ...init,
  })
}

describe('removalView before a final delete', () => {
  it('promises no refusal for used files while nothing is known of a delete guard, only that the delete is final', () => {
    const hint = removalView(t, deleteState([entry('a')], { checking: true, deletable: null })).hint

    expect(hint).toBe('This cannot be undone.')
  })

  it('offers to delete a file in use that the server would not refuse, and says what breaks', () => {
    const view = removalView(t, deleteState([{ ...entry('a', [page('p1')]), refused: false }], { deletable: 1 }))

    expect(view.blocked).toBe(false)
    expect(view.alerts).toEqual([
      {
        variant: 'warning',
        text: `${en['media.remove.allInUse']} ${en['media.remove.leavesSite']} ${en['list.deleteUsedEffect']}`,
      },
    ])
  })

  it('blocks the delete and says so when every selected file is in use', () => {
    const view = removalView(
      t,
      deleteState([entry('a', [page('p1')]), entry('b', [page('p2')]), entry('c', [page('p1')])]),
    )

    expect(view.blocked).toBe(true)
    expect(view.title).toBe(en['media.remove.title.blocked'])
    expect(view.confirmLabel).toBe('Delete 3 files permanently')
    expect(view.alerts).toEqual([
      {
        variant: 'warning',
        text: {
          message: 'All 3 files are still in use.',
          fix: 'Remove the files from the entries named.',
          technical: [],
        },
      },
    ])
    expect(view.hint).toBeNull()
    expect(view.rows.every((r) => r.status?.text === en['media.remove.inUseStatus'])).toBe(true)
  })

  it('names a single file that is in use in the singular', () => {
    expect(removalView(t, deleteState([entry('a', [page('p1')])])).alerts[0]?.text).toMatchObject({
      message: en['media.remove.allInUse'],
      fix: en['media.remove.inUse.fix'],
    })
  })

  it('offers to delete the unused files of a mixed selection and lists the used ones first', () => {
    const view = removalView(
      t,
      deleteState([entry('a'), entry('b', [page('p1'), { ...page('p1'), fields: ['body'] }]), entry('c')]),
    )

    expect(view.blocked).toBe(false)
    expect(view.confirmLabel).toBe('Delete 2 unused files permanently')
    expect(view.title).toBe('Delete 2 unused files permanently?')
    expect(view.alerts).toEqual([
      { variant: 'warning', text: 'One of 3 files is still in use and will not be deleted.' },
    ])
    expect(view.rows.map((r) => r.id)).toEqual(['b', 'a', 'c'])
    expect(view.rows[0]?.refs).toEqual([page('p1')])
  })

  it('counts the folders too when a mixed selection holds some', () => {
    const view = removalView(
      t,
      deleteState([entry('a'), entry('b', [page('p1')])], {
        folders: 1,
        deletable: 1,
        deletableFolders: 1,
        folderRows: [{ path: 'archive', files: 0, refs: [], contents: [] }],
      }),
    )

    expect(view.confirmLabel).toBe('Delete 1 file and 1 folder permanently')
    expect(view.blocked).toBe(false)
    expect(view.alerts[0]?.text).toBe('One of 2 files is still in use and will not be deleted.')
  })

  it('never blocks while the check is unknown or failed, and keeps the warning', () => {
    const unchecked = removalView(t, deleteState([entry('a')], { deletable: null }))
    const failed = removalView(
      t,
      deleteState([entry('a', [page('p1')])], { unverified: true, checkFailure: 'No answer' }),
    )

    expect(unchecked.blocked).toBe(false)
    expect(unchecked.confirmLabel).toBe('Delete permanently')
    expect(failed.blocked).toBe(false)
    expect(failed.alerts).toEqual([{ variant: 'warning', text: 'No answer' }])
  })

  it('says what it knows of the files it checked although others could not be checked', () => {
    const view = removalView(
      t,
      deleteState([entry('a', [page('p1')]), entry('b'), entry('c')], {
        unverified: true,
        unchecked: 1,
        checkFailure: 'No answer',
      }),
    )
    expect(view.alerts.map(({ text }) => text)).toEqual([
      'One of 3 files is still in use and will not be deleted.',
      'No answer',
    ])
    expect(view.confirmLabel).toBe('Delete up to 2 files permanently')
    expect(view.title).toBe('Delete up to 2 files permanently?')
  })

  it('names how many files go to the trash on the button', () => {
    const label = (init: Partial<RemovalDialogState>) => removalView(t, removalState('trash', init)).confirmLabel
    expect(label({ files: 1, entries: [entry('a')] })).toBe('Delete')
    expect(label({ files: 480, elsewhere: 455 })).toBe('Delete 480 files')
    expect(label({ files: 2, folders: 1 })).toBe('Delete 2 files and 1 folder')
  })

  it('states how many files the page does not show', () => {
    const facts = (init: Partial<RemovalDialogState>) => removalFacts(t, 'en', removalState('trash', init))
    expect(facts({ files: 480, elsewhere: 455, entries: [entry('a', [page('p1')]), entry('b')] })).toEqual([
      '455 of the 480 files are not on the page shown.',
    ])
    expect(facts({ files: 1, elsewhere: 1 })).toEqual(['The file is not on the page shown.'])
    expect(facts({ files: 480, elsewhere: 455, finished: true })).toEqual([])
    expect(removalFacts(t, 'en', deleteState([entry('a', [page('p1')]), entry('b')], { inTab: true }))).toEqual([
      en['list.runsInTab'],
    ])
  })

  it('names a single file in the title, and says there and on the button when it goes for good', () => {
    const view = (mode: 'delete' | 'trash' | 'purge', entries: RemovalEntry[]) =>
      removalView(t, removalState(mode, { files: entries.length, entries, deletable: null, deletableFolders: null }))
    expect(view('trash', [entry('a')])).toMatchObject({ title: `Delete “${entry('a').name}”?`, file: entry('a').name })
    expect(view('trash', [entry('a'), entry('b')]).title).toBe('Delete 2 files?')
    for (const mode of ['delete', 'purge'] as const) {
      expect(view(mode, [entry('a')])).toMatchObject({
        title: `Delete “${entry('a').name}” permanently?`,
        file: entry('a').name,
      })
      expect(view(mode, [entry('a'), entry('b')])).toMatchObject({
        title: 'Delete 2 files permanently?',
        confirmLabel: 'Delete 2 files permanently',
      })
    }
    expect(view('trash', [entry('a')]).hint).toContain('trash')
    expect(view('delete', [entry('a'), entry('b')]).file).toBeUndefined()
  })

  it('puts the words of the entry buttons on the button that purges one file, whose title names it', () => {
    const view = (entries: RemovalEntry[]) =>
      removalView(t, removalState('purge', { files: entries.length, entries, deletable: null, deletableFolders: null }))

    expect(view([entry('a')]).confirmLabel).toBe(en['trash.purge'])
    expect(view([entry('a'), entry('b')]).confirmLabel).toBe('Delete 2 files permanently')
  })

  it('says of a file that stayed that it was not deleted, as the title does', () => {
    for (const key of [
      'media.remove.someNotMoved',
      'media.remove.someNotMovedPlural',
      'media.remove.someItemsNotMoved',
      'media.remove.someItemsNotMovedPlural',
      'media.remove.cancelledTrash',
    ] as const) {
      expect(en[key]).toContain('deleted')
      expect(en[key]).not.toContain('trash')
    }
  })

  it('words the trash hint for one file in the singular and for several in the plural', () => {
    const trash = (entries: RemovalEntry[]) =>
      removalState('trash', { files: entries.length, entries, deletable: null, deletableFolders: null })
    expect(removalView(t, trash([entry('a')])).hint).toBe(en['media.remove.trashHint'])
    expect(removalView(t, trash([entry('a'), entry('b')])).hint).toBe(en['media.remove.trashHintPlural'])
  })

  it('says the delete is final also when some files are in use, and drops it once nothing can go', () => {
    expect(removalView(t, deleteState([entry('a')])).hint).toBe(en['media.deleteHint'])
    expect(removalView(t, deleteState([entry('a'), entry('b', [page('p1')])])).hint).toBe('This cannot be undone.')
    expect(removalView(t, deleteState([entry('b', [page('p1')])])).hint).toBeNull()
  })

  it('shows a handful of rows and counts the rest', () => {
    const entries = Array.from({ length: PREVIEW_ROWS + 3 }, (_, i) => entry(`f${i}`))

    const view = removalView(t, deleteState(entries))

    expect(view.rows).toHaveLength(PREVIEW_ROWS)
    expect(view.more).toBe(3)
  })
})

describe('removalView after a final delete', () => {
  const finished = (init: Partial<RemovalDialogState>) =>
    deleteState([entry('a'), entry('b'), entry('c')], { finished: true, ...init })

  it('says that nothing was deleted when every file was refused because it is in use', () => {
    const view = removalView(
      t,
      finished({
        files: 2,
        outcome: { done: 0, total: 2 },
        skipped: [
          { id: 'a', name: 'a.jpg', reason: 'x', refs: [page('p1')] },
          { id: 'b', name: 'b.jpg', reason: 'x', refs: [page('p2')] },
        ],
      }),
    )

    expect(view.title).toBe('Nothing deleted')
    expect(view.alerts).toEqual([{ variant: 'warning', text: '2 files are still in use and were not deleted.' }])
    expect(view.rows.map((r) => [r.tone, r.status?.text, r.message, r.requestId])).toEqual([
      ['warning', 'In use', undefined, undefined],
      ['warning', 'In use', undefined, undefined],
    ])
  })

  it('counts what was deleted out of everything selected', () => {
    const view = removalView(
      t,
      finished({
        outcome: { done: 2, total: 3 },
        skipped: [{ id: 'c', name: 'c.jpg', reason: 'x', refs: [page('p1')] }],
      }),
    )

    expect(view.title).toBe('2 of 3 deleted')
  })

  it('shows a real failure in the danger tone with its error id and an error notice', () => {
    const view = removalView(
      t,
      finished({
        outcome: { done: 0, total: 1 },
        failures: [{ id: 'a', name: 'a.jpg', reason: 'Deleting failed (HTTP 500)', requestId: 'abc' }],
      }),
    )

    expect(view.rows[0]).toMatchObject({ tone: 'danger', message: 'Deleting failed (HTTP 500)', requestId: 'abc' })
    expect(view.alerts).toEqual([{ variant: 'error', text: en['media.remove.someFailed'] }])
  })

  it('marks a failed row as failed only where the run got something through', () => {
    const failures = [{ id: 'a', name: 'a.jpg', reason: 'x' }]
    const statusOf = (state: Parameters<typeof finished>[0]) =>
      removalView(t, finished({ failures, ...state })).rows[0]?.status?.text

    expect(statusOf({ outcome: { done: 0, total: 1 } })).toBeUndefined()
    expect(statusOf({ outcome: { done: 1, total: 2 } })).toBe('Failed')
    expect(statusOf({ through: 0 })).toBeUndefined()
    expect(statusOf({ through: 1 })).toBe('Failed')
  })

  it('says that no file was deleted where a run without an outcome got nothing through', () => {
    const failures = [{ id: 'a', name: 'a.jpg', reason: 'x' }]
    const titleOf = (through: number) => removalView(t, finished({ mode: 'purge', failures, through })).title

    expect(titleOf(0)).toBe(en['media.remove.title.none'])
    expect(titleOf(1)).toBe(en['media.remove.title.partlyMoved'])
  })

  it('keeps the partial title for runs that report no count', () => {
    expect(removalView(t, finished({ mode: 'purge' })).title).toBe(en['media.remove.title.partlyMoved'])
  })

  it('shows a stop as a notice', () => {
    expect(removalView(t, finished({ outcome: { done: 1, total: 3 }, cancelled: true })).alerts).toEqual([
      { variant: 'info', text: en['media.remove.cancelled'] },
    ])
  })
})

describe('removalView on files that are in use and go all the same', () => {
  const used = { ...entry('a', [page('p1')]), refused: false, uses: 3, hidden: 2 }

  it('says for the trash what happens there now, that restoring repairs it, and until when that works', () => {
    const view = removalView(t, removalState('trash', { files: 1, entries: [used] }), false, 'Gone on 1 May.')

    expect(view.hint).toBe(`${en['media.remove.trashHint']} Gone on 1 May.`)
    expect(view.alerts).toEqual([
      {
        variant: 'warning',
        text: `${en['media.remove.allInUse']} ${en['media.remove.leavesSite']} ${en['list.deleteUsedEffect']} ${en['list.deleteUsedRestore']}`,
      },
    ])
    expect(view.rows).toMatchObject([{ id: 'a', hidden: 2, status: { text: en['media.remove.inUseStatus'] } }])
  })

  it('says first how many of what goes is in use', () => {
    const first = (init: Partial<RemovalDialogState>) =>
      messageOf(removalView(t, removalState('trash', init)).alerts[0]?.text ?? '')

    expect(first({ files: 480, elsewhere: 455, entries: [used, entry('b')] })).toMatch(
      /^1 of the 480 files is still in use\. /,
    )
    expect(first({ files: 2, entries: [used, { ...used, id: 'b' }] })).toMatch(/^All 2 files are still in use\. /)
    expect(
      first({ files: 0, folders: 1, folderRows: [{ path: 'docs', files: 2, refs: [], uses: 1, blocked: false }] }),
    ).toMatch(/^This folder holds files that are still in use\. /)
    expect(first({ files: 2, folders: 1, entries: [used, entry('b')] })).toMatch(
      /^1 of 3 selected items is still in use or holds files that are\. /,
    )
  })

  it('counts a file only entries use that the account may not read as in use', () => {
    const view = removalView(t, removalState('trash', { files: 1, entries: [{ ...entry('a'), uses: 2, hidden: 2 }] }))

    expect(view.alerts).toHaveLength(1)
    expect(view.rows).toMatchObject([{ hidden: 2, refs: [], status: { text: en['media.remove.inUseStatus'] } }])
  })

  it('says for a final delete from the trash that restoring ends with it, and says nothing of files nothing uses', () => {
    const purge = (entries: RemovalEntry[]) =>
      removalView(
        t,
        removalState('purge', { files: entries.length, entries, deletable: entries.length, deletableFolders: 0 }),
      ).alerts

    expect(purge([used])).toEqual([
      { variant: 'warning', text: `${en['media.remove.allInUse']} ${en['media.remove.usedPurge']}` },
    ])
    expect(purge([entry('a')])).toEqual([])
  })

  it('offers exactly the files that stayed because they are in use, after a final delete and after emptying the trash', () => {
    const skipped = [
      { id: 'a', name: 'a.png', reason: 'x', inUse: true, asks: true as const },
      { id: 'b', name: 'b.png', reason: 'x', inUse: true, asks: true as const },
      { id: 'c', name: 'c.png', reason: 'gone', gone: true },
    ]
    const finished = (mode: 'purge' | 'empty' | 'trash') =>
      removalView(t, removalState(mode, { files: 9, finished: true, skipped }))

    for (const mode of ['purge', 'empty'] as const) {
      expect(finished(mode).retry).toEqual({ ids: ['a', 'b'], label: 'Delete 2 files anyway', danger: true })
      expect(finished(mode).alerts).toEqual([
        { variant: 'warning', text: '2 files are still in use and were not deleted.' },
      ])
    }
    expect(finished('trash').retry).toBeUndefined()
  })
})

describe('removalView while the use is checked or left open', () => {
  it('offers no confirmation that counts as checked while the check runs, and says it is checking', () => {
    const view = removalView(t, deleteState([entry('a')], { checking: true, deletable: null }))

    expect(view.alerts).toEqual([{ variant: 'info', text: en['media.remove.checking'] }])
  })

  it('promises no number and says it is decided on delete where the answer leaves a file open', () => {
    const view = removalView(t, deleteState([entry('a'), entry('b')], { undecided: true }))

    expect(view.confirmLabel).toBe('Delete up to 2 files permanently')
    expect(view.title).toBe('Delete up to 2 files permanently?')
    expect(view.alerts).toEqual([{ variant: 'warning', text: en['media.remove.undecided'] }])
  })

  it('says what happens to a file in use whose delete is left open', () => {
    const view = removalView(
      t,
      deleteState([{ ...entry('a', [page('p1')]), refused: false }], { deletable: 1, undecided: true }),
    )

    expect(view.alerts).toEqual([
      { variant: 'warning', text: en['media.remove.undecided'] },
      {
        variant: 'warning',
        text: `${en['media.remove.allInUse']} ${en['media.remove.leavesSite']} ${en['list.deleteUsedEffect']}`,
      },
    ])
  })

  it('does not call files unused while files in use are among those sent', () => {
    const entries = [entry('a', [page('p1')]), { ...entry('b', [page('p2')]), refused: false }, entry('c')]
    const view = removalView(t, deleteState(entries, { deletable: 2 }))

    expect(view.confirmLabel).toBe('Delete 2 files permanently')
    expect(view.title).toBe('Delete 2 files permanently?')
  })
})

describe('removalView with folders', () => {
  const folder = (path: string, refs: RemovalEntry['refs'] = []) => ({
    path,
    files: 3,
    refs,
    blocked: refs.length > 0,
    contents: ['1', '2', '3'],
  })
  const inFolder = (id: string, refs: RemovalEntry['refs'] = []): RemovalEntry => ({
    ...entry(id, refs),
    inFolder: true,
  })

  it('says files, folders or, for both, items of what is in use', () => {
    const textOf = (used: number, folderRows: ReturnType<typeof folder>[]) => {
      const entries = ['a', 'b', 'c'].map((id, i) => entry(id, i < used ? [page('p1')] : []))
      return removalView(
        t,
        removalState('delete', {
          files: 3,
          folders: folderRows.length,
          entries,
          folderRows,
          deletable: 3 - used,
          deletableFolders: folderRows.filter((f) => !f.refs.length).length,
        }),
      ).alerts[0]?.text
    }
    const [free, used] = [folder('free'), folder('used', [page('p1')])]

    expect(textOf(1, [free])).toBe('One of 3 files is still in use and will not be deleted.')
    expect(textOf(0, [free, used])).toBe('One of 2 folders holds files that are still in use and will not be deleted.')
    expect(textOf(0, [free, used, folder('used2', [page('p1')])])).toBe(
      '2 of 3 folders hold files that are still in use and will not be deleted.',
    )
    expect(textOf(1, [free, used])).toBe(
      '2 of 5 selected items are still in use or hold files that are in use, and will not be deleted.',
    )
  })

  it('blocks the delete when the only folder holds files in use, and says so', () => {
    const view = removalView(
      t,
      removalState('delete', {
        folders: 1,
        entries: [{ ...inFolder('a', [page('p1')]), refused: true }, inFolder('b')],
        folderRows: [folder('archive', [page('p1')])],
        deletable: 0,
        deletableFolders: 0,
      }),
    )

    expect(view.blocked).toBe(true)
    expect(view.title).toBe('“archive” cannot be deleted')
    expect(view.alerts).toMatchObject([{ variant: 'warning', text: { message: en['media.remove.allInUseItems'] } }])
    expect(view.hint).toBeNull()
    expect(view.rows.map((r) => [r.id, r.entry, r.meta, r.status?.text])).toEqual([
      ['archive', null, '3 files', 'In use'],
    ])
  })

  it('lists the folder as one row and keeps the files inside it out of the preview', () => {
    const view = removalView(
      t,
      removalState('delete', {
        files: 1,
        folders: 1,
        entries: [entry('x'), inFolder('a'), inFolder('b')],
        folderRows: [folder('archive')],
        deletable: 1,
        deletableFolders: 1,
      }),
    )

    expect(view.rows.map((r) => r.id)).toEqual(['archive', 'x'])
    expect(view.blocked).toBe(false)
  })
})

describe('removalView after trash, purge and empty', () => {
  it('shows a file kept because pages use it like the delete result does, with its pages', () => {
    const view = removalView(
      t,
      removalState('trash', {
        files: 2,
        entries: [entry('a'), entry('b')],
        finished: true,
        skipped: [{ id: 'b', name: 'b.jpg', reason: 'x', inUse: true, refs: [page('p1')] }],
      }),
    )

    expect(view.rows[0]).toMatchObject({ id: 'b', tone: 'warning', status: { text: 'In use' }, refs: [page('p1')] })
    expect(view.rows[0]?.message).toBeUndefined()
    expect(view.alerts).toEqual([])
  })

  it('keeps the reason of a kept file whose pages are not known', () => {
    const view = removalView(
      t,
      removalState('purge', {
        files: 1,
        entries: [entry('a')],
        finished: true,
        skipped: [{ id: 'a', name: 'a.jpg', reason: 'Still in use by a page', inUse: true }],
      }),
    )

    expect(view.rows[0]).toMatchObject({
      tone: 'warning',
      status: { text: 'In use' },
      message: 'Still in use by a page',
    })
  })

  it('words a failed empty about the trash and a stopped move about the trash', () => {
    const emptied = removalView(
      t,
      removalState('empty', { finished: true, failures: [{ id: '*', name: 'Trash', reason: 'x' }] }),
    )
    const stopped = removalView(t, removalState('trash', { finished: true, cancelled: true }))

    expect(emptied.alerts).toEqual([{ variant: 'error', text: en['media.remove.emptyFailed'] }])
    expect(stopped.alerts).toEqual([{ variant: 'info', text: en['media.remove.cancelledTrash'] }])
  })
})

describe('removalView after a run', () => {
  it('marks a failed file that was not selected itself as a file and a failed folder as a folder', () => {
    const state = removalState('trash', {
      finished: true,
      folders: 1,
      folderRows: [{ path: 'archive', files: 2, refs: [] }],
      failures: [
        { id: 'inside', name: 'inside.jpg', reason: 'x' },
        { id: 'archive', name: 'archive', reason: 'x' },
      ],
    })
    const rows = removalView(t, state).rows
    expect(rows.map((r) => [r.id, r.folder])).toEqual([
      ['inside', false],
      ['archive', true],
    ])
  })
})

describe('removalView after a move to the trash that left something behind', () => {
  const failed = { id: 'a', name: 'a.jpg', reason: 'no' }
  const finished = (outcome: { done: number; total: number }) =>
    removalState('trash', { files: 1, entries: [entry('a')], failures: [failed], finished: true, outcome })

  it('says that nothing was moved when nothing was', () => {
    const view = removalView(t, finished({ done: 0, total: 1 }))
    expect(view.title).toBe(t('media.remove.title.notDeletedNamed', { name: 'a.jpg' }))
    expect(view.alerts.map((a) => a.text)).toEqual([t('media.remove.someNotMoved')])
  })

  it('says that not everything was moved otherwise', () => {
    expect(removalView(t, finished({ done: 1, total: 2 })).title).toBe(t('media.remove.title.partlyMoved'))
  })
})

describe('removalView after a folder could not be moved', () => {
  it('counts folders rather than files and draws the folder row as a folder', () => {
    const failure = { id: 'events', name: 'events', reason: 'no' }
    const view = removalView(
      t,
      removalState('trash', {
        folders: 1,
        folderRows: [{ path: 'events', files: 2, refs: [] }],
        failures: [failure],
        finished: true,
        outcome: { done: 1, total: 2 },
      }),
    )
    expect(view.alerts.map((a) => a.text)).toEqual(['One folder could not be deleted because of an error.'])
    expect(view.rows[0]?.folder).toBe(true)
  })

  it.each(['delete', 'trash'] as const)(
    'says files, folders or, for both, items of what an error left (%s)',
    (mode) => {
      const failed = (...ids: string[]) => ids.map((id) => ({ id, name: id, reason: 'no' }))
      const textOf = (failures: ReturnType<typeof failed>) =>
        removalView(
          t,
          removalState(mode, {
            files: 2,
            folders: 2,
            folderRows: ['events', 'press'].map((path) => ({ path, files: 2, refs: [] })),
            failures,
            finished: true,
            outcome: { done: 0, total: 4 },
          }),
        ).alerts.map((a) => a.text)

      expect(textOf(failed('events'))).toEqual(['One folder could not be deleted because of an error.'])
      expect(textOf(failed('events', 'press'))).toEqual(['2 folders could not be deleted because of an error.'])
      expect(textOf(failed('a', 'b'))).toEqual(['2 files could not be deleted because of an error.'])
      expect(textOf(failed('a', 'events'))).toEqual(['2 items could not be deleted because of an error.'])
    },
  )

  it('calls no folder a file that stayed because pages use what it holds', () => {
    const kept = (...ids: string[]) => ids.map((id) => ({ id, name: id, reason: 'x', refs: [page('p1')] }))
    const textOf = (skipped: ReturnType<typeof kept>) =>
      removalView(
        t,
        removalState('delete', {
          files: 2,
          folders: 2,
          folderRows: ['events', 'press'].map((path) => ({ path, files: 2, refs: [page('p1')] })),
          skipped,
          finished: true,
          outcome: { done: 1, total: 4 },
        }),
      ).alerts.map((a) => a.text)

    expect(textOf(kept('events'))).toEqual(['One folder holds files that are still in use and was not deleted.'])
    expect(textOf(kept('events', 'press'))).toEqual([
      '2 folders hold files that are still in use and were not deleted.',
    ])
    expect(textOf(kept('a', 'events'))).toEqual([
      '2 items are still in use or hold files that are in use, and were not deleted.',
    ])
  })
})

describe('removalView on what the chosen folders hold', () => {
  const folder = (path: string, files: number, init: Partial<RemovalFolder> = {}) => ({
    path,
    files,
    refs: [],
    contents: Array.from({ length: files }, (_, i) => `${path}-${i}`),
    ...init,
  })
  const contents = (
    mode: 'delete' | 'trash',
    folderRows: RemovalDialogState['folderRows'],
    init: Partial<RemovalDialogState> = {},
  ) =>
    removalView(
      t,
      removalState(mode, {
        files: 1,
        folders: folderRows.length,
        entries: [entry('x')],
        folderRows,
        deletable: 1,
        deletableFolders: folderRows.filter((f) => !f.blocked).length,
        ...init,
      }),
    ).contents

  it('names the folders and their files on the tick box of a final delete, and what stays without it', () => {
    expect(contents('delete', [folder('a', 7), folder('b', 5), folder('c', 0)])).toEqual({
      offer: 'Also delete the contents of the 2 folders (12\u00a0files)',
      note: 'Without the tick, folders that are not empty stay.',
    })
    expect(contents('delete', [folder('a', 1)])).toEqual({
      offer: 'Also delete the contents of the folder (1\u00a0file)',
      note: 'Without the tick, the folder stays with its contents.',
    })
  })

  it('counts only the folders that hold something', () => {
    expect(contents('delete', [folder('a', 3), folder('b', 0)])).toEqual({
      offer: 'Also delete the contents of the folder “a” (3\u00a0files)',
      note: 'Without the tick, folders that are not empty stay.',
    })
    expect(contents('delete', [folder('a', 3), folder('b', 0, { holdsFolders: true }), folder('c', 0)])?.offer).toBe(
      'Also delete the contents of the 2 folders (3\u00a0files)',
    )
    expect(contents('trash', [folder('a', 3), folder('b', 0, { holdsFolders: true })])).toEqual({
      note: 'The contents of the folder go to the trash with it (3\u00a0files).',
    })
  })

  it('shows no number of files while they are read', () => {
    const rows = [folder('a', 3), folder('b', 0, { holdsFolders: true })]
    expect(contents('delete', rows, { checking: true, deletable: null, deletableFolders: null })?.offer).toBe(
      'Also delete the contents of the 2 folders (counting\u00a0the\u00a0files…)',
    )
    expect(contents('delete', [folder('b', 0, { holdsFolders: true })], { checking: true })?.offer).toBe(
      'Also delete the contents of the folder (counting\u00a0the\u00a0files…)',
    )
    expect(contents('trash', rows, { checking: true })?.note).toBe(
      'The contents of the folder go to the trash with it (counting\u00a0the\u00a0files…).',
    )
    const view = removalView(t, removalState('delete', { folders: 2, folderRows: rows, checking: true }))
    expect(view.rows.map((row) => row.meta)).toEqual(['counting the files…', 'counting the files…'])
    expect(view.alerts).toEqual([{ variant: 'info', text: 'Reading the contents of the folders…' }])
    expect(
      removalView(t, removalState('delete', { folders: 1, folderRows: rows.slice(0, 1), checking: true })),
    ).toMatchObject({
      title: 'Delete “a” permanently?',
      nothingLeft: false,
      alerts: [{ variant: 'info', text: 'Reading the contents of the folder…' }],
    })
  })

  it('says that the number is unknown where the files could not be read, and offers their contents without one', () => {
    const unread = (path: string, files: number, init: Partial<RemovalFolder> = {}) =>
      folder(path, files, { contents: undefined, ...init })
    expect(contents('delete', [unread('a', 3)])?.offer).toBe('Also delete the contents of the folder')
    expect(contents('delete', [unread('a', 0, { holdsFolders: true })])?.offer).toBe(
      'Also delete the contents of the folder',
    )
    expect(contents('delete', [unread('a', 0)])?.offer).toBe('Also delete the contents of the folder')
    expect(contents('delete', [unread('a', 3), unread('b', 0)])?.offer).toBe(
      'Also delete the contents of the 2 folders',
    )
    expect(contents('trash', [unread('a', 0)])?.note).toBe(
      'The contents of the folder go to the trash with it (number\u00a0unknown).',
    )
    expect(
      removalView(t, removalState('delete', { folders: 1, folderRows: [unread('a', 3)], unverified: true })).rows[0]
        ?.meta,
    ).toBe('number unknown')
  })

  it('says while the contents are read again what it does, in place of what it said before', () => {
    const state = {
      folders: 2,
      folderRows: [folder('a', 3), folder('b', 1)],
      deletable: 0,
      deletableFolders: 2,
      rechecking: true,
      changed: 1,
      unverified: true,
      checkFailure: 'No answer',
    }
    const view = removalView(t, removalState('delete', state), true)
    expect(view.alerts).toEqual([{ variant: 'info', text: 'Reading the contents of the folders…', spoken: true }])
    expect(view.contents?.offer).toBe('Also delete the contents of the 2 folders (4\u00a0files)')
  })

  it('says that nothing was deleted, why and what to do when it asks again, and only why nothing was deleted when they could not be read', () => {
    const alerts = (init: Partial<RemovalDialogState>) =>
      removalView(
        t,
        removalState('delete', {
          folders: 1,
          folderRows: [folder('a', 3)],
          deletable: 0,
          deletableFolders: 1,
          ticked: true,
          ...init,
        }),
      ).alerts
    const fix = 'Check the numbers, tick again and delete.'
    expect(alerts({ changed: 1 })).toMatchObject([
      {
        variant: 'warning',
        text: { message: 'Nothing deleted. The contents of the folder have changed in the meantime.', fix },
      },
    ])
    expect(alerts({ changed: 1, lateRead: true })).toMatchObject([
      {
        variant: 'warning',
        text: { message: 'Nothing deleted. The contents of the folder could only be read now.', fix },
      },
    ])
    expect(alerts({ changed: 1, deletableFolders: 0 })[0]).toEqual({
      variant: 'warning',
      text: 'Nothing deleted. The contents of the folder have changed in the meantime.',
    })
    expect(
      alerts({ changed: 2, unverified: true, checkFailure: 'No answer', recheckFailure: 'Nothing deleted.' }),
    ).toEqual([{ variant: 'error', text: 'Nothing deleted.' }])
  })

  it('offers the empty subfolders where the folders hold no file', () => {
    expect(contents('delete', [folder('a', 0, { holdsFolders: true })])?.offer).toBe('Also delete the empty subfolders')
  })

  it('offers nothing for folders that are empty', () => {
    expect(contents('delete', [folder('a', 0), folder('b', 0)])).toBeNull()
    expect(contents('trash', [folder('a', 0, { holdsFolders: true })])).toBeNull()
  })

  it('leaves out the folders a final delete does not send, as its title does', () => {
    expect(contents('delete', [folder('a', 7, { refs: [page('p1')], blocked: true }), folder('b', 5)])?.offer).toBe(
      'Also delete the contents of the folder “b” (5\u00a0files)',
    )
    expect(contents('delete', [folder('a', 7, { refs: [page('p1')], blocked: true }), folder('b', 0)])).toBeNull()
  })

  it('says that the trash takes the files in the folders along, those in use too', () => {
    expect(contents('trash', [folder('a', 7), folder('b', 5, { refs: [page('p1')] }), folder('c', 0)])).toEqual({
      note: 'The contents of the 2 folders go to the trash with them (12\u00a0files).',
    })
    expect(contents('trash', [folder('a', 1)])).toEqual({
      note: 'The contents of the folder go to the trash with it (1\u00a0file).',
    })
  })

  it('says nothing of them once the run is over', () => {
    expect(contents('trash', [folder('a', 7)], { finished: true })).toBeNull()
    expect(contents('delete', [folder('a', 7)], { finished: true })).toBeNull()
  })
})

describe('removalView with folders that are not empty, with and without the tick', () => {
  const folder = (path: string, files: number, init: Partial<RemovalFolder> = {}) => ({
    path,
    files,
    refs: [],
    contents: Array.from({ length: files }, (_, i) => `${path}-${i}`),
    ...init,
  })
  const asked = (
    files: number,
    folderRows: RemovalDialogState['folderRows'],
    init: Partial<RemovalDialogState> = {},
  ) => {
    const state = removalState('delete', {
      files,
      folders: folderRows.length,
      entries: Array.from({ length: files }, (_, i) => entry(`e${i}`)),
      folderRows,
      deletable: files,
      deletableFolders: folderRows.filter((f) => !f.blocked).length,
      ...init,
    })
    return (recursive: boolean) => removalView(t, state, recursive)
  }
  const full = [folder('a', 7), folder('b', 0, { holdsFolders: true })]

  it('counts such a folder in the title and on the button only with the tick', () => {
    const view = asked(4, full)

    expect(view(false)).toMatchObject({
      title: 'Delete 4 files permanently?',
      confirmLabel: 'Delete 4 files permanently',
      nothingLeft: false,
    })
    expect(view(true)).toMatchObject({
      title: 'Delete 4 files and 2 folders permanently?',
      confirmLabel: 'Delete 4 files and 2 folders permanently',
      nothingLeft: false,
    })
  })

  it('counts an empty folder without the tick too', () => {
    expect(asked(4, [...full, folder('c', 0)])(false).confirmLabel).toBe('Delete 4 files and 1 folder permanently')
    expect(asked(0, [...full, folder('c', 0)])(false)).toMatchObject({
      confirmLabel: 'Delete permanently',
      nothingLeft: false,
    })
  })

  it('follows the tick while the use is checked, and beside files in use', () => {
    expect(asked(4, full, { checking: true, deletable: null, deletableFolders: null })(false).title).toBe(
      'Delete 4 files permanently?',
    )
    expect(asked(4, full, { checking: true, deletable: null, deletableFolders: null })(true).title).toBe(
      'Delete 4 files and 2 folders permanently?',
    )
    const used = asked(4, [...full, folder('d', 3, { refs: [page('p1')], blocked: true })], { deletable: 3 })
    expect(used(false).confirmLabel).toBe('Delete 3 files permanently')
    expect(used(true).confirmLabel).toBe('Delete 3 files and 2 folders permanently')
    expect(asked(4, full, { undecided: true })(false).confirmLabel).toBe('Delete up to 4 files permanently')
  })

  it('says that nothing is left to delete without the tick, and keeps naming the folders and what stays', () => {
    const view = asked(0, full)

    expect(view(false)).toMatchObject({
      title: 'Delete 2 folders permanently?',
      confirmLabel: 'Delete 2 folders permanently',
      nothingLeft: true,
      blocked: false,
      contents: { note: 'Without the tick, folders that are not empty stay.' },
    })
    expect(view(true).nothingLeft).toBe(false)
    expect(asked(2, full, { deletable: 0 })(false)).toMatchObject({
      confirmLabel: 'Delete 2 folders permanently',
      nothingLeft: true,
      blocked: false,
    })
  })

  it('leaves the move to the trash as it is, which takes the contents along', () => {
    expect(removalView(t, removalState('trash', { files: 1, folders: 2, folderRows: full }), false)).toMatchObject({
      confirmLabel: 'Delete 1 file and 2 folders',
      nothingLeft: false,
    })
  })
})

describe('removalView before a final delete from the trash', () => {
  const used = (id: string): RemovalEntry => entry(id, [page('p1')])
  const purge = (entries: RemovalEntry[], init: Partial<RemovalDialogState> = {}) =>
    removalView(
      t,
      removalState('purge', {
        files: entries.length,
        entries,
        deletable: entries.filter((e) => !e.refs.length).length,
        deletableFolders: 0,
        ...init,
      }),
    )

  it('asks for the unused files alone and says how many stay in the trash', () => {
    const view = purge([entry('a'), entry('b'), used('c'), entry('d'), entry('e')])

    expect(view).toMatchObject({
      title: 'Delete 4 unused files permanently?',
      confirmLabel: 'Delete 4 unused files permanently',
      blocked: false,
      hint: 'This cannot be undone.',
    })
    expect(view.alerts).toEqual([{ variant: 'warning', text: '1 of 5 files is still in use and stays in the trash.' }])
    expect(view.rows[0]).toMatchObject({ id: 'c', status: { text: 'In use' }, refs: [page('p1')] })
    expect(purge([entry('a'), used('b'), used('c')]).alerts).toEqual([
      { variant: 'warning', text: '2 of 3 files are still in use and stay in the trash.' },
    ])
  })

  it('offers nothing but closing when every file is in use', () => {
    expect(purge([used('a')])).toMatchObject({
      blocked: true,
      title: '“a.jpg” cannot be deleted',
      alerts: [{ variant: 'warning', text: { message: 'This file is still in use.' } }],
      hint: null,
    })
    expect(purge([used('a'), used('b')]).blocked).toBe(true)
  })

  it('keeps the words of the entry buttons for one file that no page uses', () => {
    expect(purge([entry('a')])).toMatchObject({
      confirmLabel: en['trash.purge'],
      alerts: [],
      hint: 'This cannot be undone.',
    })
  })

  it('says of files it could not check that the used ones stay, and counts none of them as unused', () => {
    const view = purge([entry('a'), entry('b')], { deletable: null, unverified: true, checkFailure: 'No answer' })

    expect(view).toMatchObject({
      title: 'Delete 2 files permanently?',
      blocked: false,
      hint: en['media.remove.purgeHint'],
      alerts: [{ variant: 'warning', text: 'No answer' }],
    })
    expect(
      purge([entry('a'), used('b'), entry('c')], { unverified: true, unchecked: 1, checkFailure: 'No answer' }),
    ).toMatchObject({ title: 'Delete up to 2 files permanently?', hint: en['media.remove.purgeHint'] })
  })
})

describe('how a removal names what it takes', () => {
  const folder = (path: string): RemovalFolder => ({ path, files: 0, contents: [], refs: [] })

  it('names a single folder in the title like a single file, and puts only the verb on the button', () => {
    const view = removalView(
      t,
      removalState('delete', { folders: 1, folderRows: [folder('archive')], deletable: 0, deletableFolders: 1 }),
    )

    expect(view.title).toBe('Delete “archive” permanently?')
    expect(view.confirmLabel).toBe('Delete permanently')
  })

  it('puts only the verb on the button for a single item sent to the trash or for good', () => {
    expect(removalView(t, removalState('trash', { folders: 1, folderRows: [folder('archive')] })).confirmLabel).toBe(
      'Delete',
    )
    expect(removalView(t, deleteState([entry('a')])).confirmLabel).toBe('Delete permanently')
  })

  it('says that a single file in use cannot be deleted, and how to free it', () => {
    const view = removalView(t, deleteState([entry('a', [page('p1')])]))

    expect(view.title).toBe('“a.jpg” cannot be deleted')
    expect(view.alerts[0]?.text).toMatchObject({
      message: 'This file is still in use.',
      fix: 'Remove the file from the entries named.',
    })
  })

  it('says after the run that a single item was not deleted', () => {
    const state = removalState('delete', {
      files: 1,
      entries: [entry('a')],
      finished: true,
      outcome: { done: 0, total: 1 },
    })

    expect(removalView(t, state).title).toBe('“a.jpg” was not deleted')
  })

  it('asks to tick again where a changed folder took the tick away', () => {
    const state = removalState('delete', {
      folders: 1,
      folderRows: [{ ...folder('archive'), files: 2 }],
      deletable: 0,
      deletableFolders: 1,
      changed: 1,
      ticked: true,
    })

    expect(removalView(t, state).alerts[0]?.text).toMatchObject({ fix: 'Check the numbers, tick again and delete.' })
  })

  it.each([
    ['files', { files: 2 }],
    ['folders', { files: 0, holdsFolders: true }],
  ])('suggests no tick where the changed folder held %s and was never ticked', (_, held) => {
    const state = removalState('delete', {
      folders: 1,
      folderRows: [{ ...folder('archive'), ...held }],
      deletable: 0,
      deletableFolders: 1,
      changed: 1,
    })

    expect(removalView(t, state).alerts[0]?.text).toMatchObject({ fix: 'Check the numbers and delete again.' })
  })
})

describe('a check that could not be made', () => {
  const said = (files: number, folders = 0) =>
    removalView(t, removalState('trash', { files, folders, unverified: true })).alerts.map((alert) =>
      messageOf(alert.text),
    )

  it('speaks of one file where it is one', () => {
    expect(said(1)).toContain(en['media.remove.unverified'])
    expect(said(2)).toContain(en['media.remove.unverifiedPlural'])
    expect(said(1, 1)).toContain(en['media.remove.unverifiedPlural'])
  })
})

describe('a final delete the server did not run', () => {
  const skipped = [
    { id: 'a', name: 'a.jpg', reason: 'x', notRun: true },
    { id: 'b', name: 'b.jpg', reason: 'x', notRun: true },
  ]
  const view = (init: Partial<RemovalDialogState>) =>
    removalView(t, removalState('purge', { files: 2, finished: true, through: 0, skipped, ...init }))

  it('is titled like a run on entries and offers to try the same files again', () => {
    expect(view({}).title).toBe('Delete: 2 not run')
    expect(view({}).retry).toEqual({ ids: ['a', 'b'], label: 'Try 2 files again' })
  })

  it('names the cause once, above the files and without saying again that nothing ran', () => {
    expect(view({}).alerts).toEqual([])
    expect(view({}).notRun).toEqual([
      { id: 'a', name: 'a.jpg', reason: 'x', triable: true, notRun: true },
      { id: 'b', name: 'b.jpg', reason: 'x', triable: true, notRun: true },
    ])
  })

  it('offers no retry where the server will not run it either', () => {
    expect(view({ skipped: skipped.map((row) => ({ ...row, triable: false })) }).retry).toBeUndefined()
  })
})
