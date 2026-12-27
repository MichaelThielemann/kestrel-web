import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { fixOf, messageOf, plainText } from './display-text'
import { PURGE_UNFINISHED, emptyBulkReport, type BulkFailure, type BulkReport } from '../actions/mediaTrash'
import { FAILURE_TOAST_MS } from '../actions/steps/notify'
import { noAnswerFailure, askFailure } from '../actions/__fixtures__/fake-deps'
import type { DeleteItemsResult } from '../actions/media'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { countMessage } from './count-message'
import {
  bulkFailureText,
  copyFailedMessages,
  copyMessage,
  copyRetryMessages,
  deleteProblems,
  holdsMore,
  reportProblems,
  restoreMessages,
  splitByRefusal,
  trashOutcome,
  uniquePages,
  type RemovalFolder,
} from './media-removal'

const account = vi.hoisted(() => ({ manages: false }))
vi.mock('./reason-text', async (original) => ({
  ...(await original<typeof import('./reason-text')>()),
  seesServerDetail: () => account.manages,
}))

const report = (init: Partial<BulkReport>): BulkReport => ({ ...emptyBulkReport(), ...init })

const failure = (id: string, message: string, status: number, requestId?: string): BulkFailure => ({
  id,
  message,
  status,
  code: 'INTERNAL',
  reached: true,
  ...(requestId ? { requestId } : {}),
})

const unworded = (lead: string) => ({
  message: `error.detail:${JSON.stringify({ lead, detail: 'reason.serverError' })}`,
  unworded: 'all',
})

const apart = (message: string, id: string) => ({
  message,
  technical: [{ text: `error.idSegment:${JSON.stringify({ id })}`, errorId: id }],
})

describe('trashOutcome', () => {
  it('undoes only what the run moved, never what was in the trash already', () => {
    const outcome = trashOutcome(
      [
        { type: 'file', id: 'a' },
        { type: 'file', id: 'x' },
        { type: 'folder', path: 'events' },
      ],
      report({
        done: ['a', 'x', 'new1', 'new2', 'old'],
        unchanged: ['x', 'old'],
        folders: [{ path: 'events', moved: ['new1', 'new2'] }],
      }),
      new Map([['events', 3]]),
    )

    expect(outcome).toEqual({ moved: 3, emptied: 0, folders: 1, inFolders: 2, undoIds: ['a', 'new1', 'new2'] })
  })

  it('counts only the targets that were sent and succeeded after a stop', () => {
    const outcome = trashOutcome(
      [
        { type: 'file', id: 'a' },
        { type: 'file', id: 'b' },
        { type: 'folder', path: 'one' },
        { type: 'folder', path: 'two' },
      ],
      report({ done: ['a'], cancelled: true, unsent: ['b', 'one', 'two'] }),
      new Map([
        ['one', 1],
        ['two', 1],
      ]),
    )

    expect(outcome).toEqual({ moved: 1, emptied: 0, undoIds: ['a'] })
  })

  it('counts a folder with nothing to trash, and the empty folders below a trashed one, as removed rather than moved', () => {
    const outcome = trashOutcome(
      [
        { type: 'folder', path: 'drafts' },
        { type: 'folder', path: 'events' },
      ],
      report({
        done: ['e1'],
        folders: [
          { path: 'drafts', moved: [] },
          { path: 'events', moved: ['e1'] },
        ],
      }),
      new Map([
        ['drafts', 0],
        ['events', 1],
        ['events/empty', 0],
        ['events/full', 0],
        ['events/full/deep', 2],
      ]),
    )

    expect(outcome).toEqual({ moved: 1, emptied: 2, folders: 1, inFolders: 1, undoIds: ['e1'] })
  })

  it('does not count a failed folder at all', () => {
    const outcome = trashOutcome(
      [{ type: 'folder', path: 'docs' }],
      report({ failed: [failure('docs', 'boom', 500)] }),
      new Map([['docs', 2]]),
    )

    expect(outcome).toEqual({ moved: 0, emptied: 0, undoIds: [] })
  })
})

describe('restoreMessages', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const names = new Map([
    ['a', 'a.jpg'],
    ['b', 'b.jpg'],
    ['c', 'c.jpg'],
  ])
  const nameOf = (id: string) => names.get(id) ?? id

  it('names skipped and failed items by file name and says nothing about success when nothing came back', () => {
    const messages = restoreMessages(
      t,
      report({ skipped: [{ id: 'a', reason: 'not_found' }], failed: [failure('b', 'boom', 500)] }),
      nameOf,
    )

    expect(messages).toEqual([
      {
        type: 'warning',
        timeout: 0,
        message: 'media.trash.notRestored:{"names":"a.jpg (media.trash.reason.notFound)"}',
      },
      {
        type: 'error',
        message: { ...unworded('media.trash.restoreFailed:{"names":"b.jpg"}'), fix: 'reason.details.editor' },
      },
    ])
  })

  it('names the files of each failed request with its HTTP status and error id, and keeps such a message until it is dismissed', () => {
    const messages = restoreMessages(
      t,
      report({
        failed: [
          failure('a', 'boom', 500, 'aaaaaaaaaaaa'),
          failure('b', 'boom', 500, 'aaaaaaaaaaaa'),
          { ...failure('c', 'Request failed', 0, 'cccccccccccc'), reached: false },
        ],
      }),
      nameOf,
    )

    expect(messages).toEqual([
      {
        type: 'error',
        message: {
          ...unworded('media.trash.restoreFailed:{"names":"a.jpg, b.jpg"}'),
          fix: 'reason.details.editor',
          technical: apart('', 'aaaaaaaaaaaa').technical,
        },
        timeout: FAILURE_TOAST_MS,
      },
      {
        type: 'error',
        message: noAnswerFailure('media.trash.restoreFailed:{"names":"c.jpg"}', 'cccccccccccc'),
        timeout: FAILURE_TOAST_MS,
      },
    ])
  })

  it('shows a restore the server refused without words as what failed, without status, with the error id in a toast that stays', () => {
    const messages = restoreMessages(t, report({ failed: [failure('a', 'name taken', 409, 'aaaaaaaaaaaa')] }), nameOf)

    expect(messages).toEqual([
      {
        type: 'error',
        message: {
          ...askFailure('media.trash.restoreFailed:{"names":"a.jpg"}'),
          technical: [{ text: 'error.idSegment:{"id":"aaaaaaaaaaaa"}', errorId: 'aaaaaaaaaaaa' }],
        },
        timeout: 0,
      },
    ])
  })

  it('counts what came back and names what was renamed', () => {
    const messages = restoreMessages(
      t,
      report({ done: ['a', 'c'], renamed: [{ id: 'c', from: 'c.jpg', to: 'c-2.jpg' }] }),
      nameOf,
    )

    expect(messages).toEqual([
      { type: 'success', message: 'media.trash.restoredPlural:{"n":2}' },
      { type: 'info', message: 'media.trash.renamed:{"names":"c.jpg → c-2.jpg"}' },
    ])
  })
})

describe('copy failures of a trash or restore run', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const nameOf = (id: string) => `${id}.jpg`

  it('says a moved item is done and offers to run the move again for its public copy', () => {
    const messages = copyFailedMessages(
      t,
      report({ done: ['a', 'b'], copyFailed: [{ id: 'b', message: 'x' }] }),
      nameOf,
      'trash',
    )

    expect(messages).toMatchObject([
      {
        type: 'warning',
        message: { message: 'media.trash.copyFailedTrash:{"names":"b.jpg"}', fix: 'media.trash.copyRetry.fix' },
        retry: { kind: 'trash', ids: ['b'] },
      },
    ])
  })

  it('names at most three files and counts the rest', () => {
    const copyFailed = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, message: '' }))

    const [message] = copyFailedMessages(t, report({ copyFailed }), nameOf, 'restore')

    expect(messageOf(message?.message ?? '')).toContain('media.trash.namesMore')
    expect(messageOf(message?.message ?? '')).toContain('n\\":2')
    expect(message?.retry?.ids).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('adds the copy offer to what a restore did', () => {
    const messages = restoreMessages(t, report({ done: ['a'], copyFailed: [{ id: 'a', message: 'x' }] }), nameOf)

    expect(messages.map((m) => m.type)).toEqual(['success', 'warning'])
    expect(messages[1]?.retry).toEqual({ kind: 'restore', ids: ['a'] })
  })

  it('says nothing for a run without copy failures', () => {
    expect(copyFailedMessages(t, report({ done: ['a'] }), nameOf, 'trash')).toEqual([])
  })

  it('confirms a repeated run that finished the copies, and offers again for the ones left', () => {
    expect(copyRetryMessages(t, report({ done: ['a'], unchanged: ['a'] }), nameOf, 'trash')).toEqual([
      { type: 'success', message: 'media.trash.copyDone' },
    ])
    const again = copyRetryMessages(t, report({ done: ['a'], copyFailed: [{ id: 'a', message: '' }] }), nameOf, 'trash')
    expect(again[0]?.retry).toEqual({ kind: 'trash', ids: ['a'], again: true })
    expect(plainText(again[0]?.message ?? '')).toMatch(/^media\.trash\.copyRetryAgain.* reason\.details\.editor$/)
    expect(
      plainText(
        copyRetryMessages(t, report({ done: ['a'], copyFailed: [{ id: 'a', message: '' }] }), nameOf, 'restore')[0]
          ?.message ?? '',
      ),
    ).toMatch(/^media\.trash\.copyRetryAgain/)
  })
})

describe('a repeated copy run that got no answer', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const lost: BulkFailure = { id: 'a', message: '', status: 0, code: 'HTTP', reached: false, write: true }

  it.each([
    ['trash', 'outcome.copyRemove'],
    ['restore', 'outcome.copyWrite'],
  ] as const)('calls the outcome of the %s run unknown, not without success', (kind, key) => {
    const said = JSON.stringify(copyMessage(t, { kind, ids: ['a'], again: true, failure: lost }, () => 'a.jpg'))

    expect(said).toContain(`${key}:{\\"names\\":\\"a.jpg\\"}`)
    expect(said).toContain(`${key}.fix`)
    expect(said).not.toContain('media.trash.copyRetryAgain')
    expect(said).not.toContain('media.trash.copyFailed')
  })

  it.each([
    ['a missing right', { status: 403, code: 'FORBIDDEN' }, ['error.status.403', 'list.forbidden.fix'] as const],
    [
      'a storage that cannot be reached',
      {
        status: 503,
        code: 'TRANSIENT',
        retryable: true,
        step: 'media.trash',
        details: { reason: 'storage-unreachable' },
      },
      ['reason.storage.storage-unreachable', 'reason.askAdministrator'] as const,
    ],
    [
      'a busy server',
      { status: 503, code: 'TRANSIENT', retryable: true },
      ['list.entryBusy', 'list.entryBusy.fix'] as const,
    ],
  ])('gives %s as the cause of an answered run without success, with what to do', (_name, answer, words) => {
    const english = catalogTranslate('en')
    const said = plainText(
      copyMessage(
        english,
        { kind: 'trash', ids: ['a'], again: true, failure: { ...lost, reached: true, ...answer } },
        () => 'a.jpg',
      ),
    )

    expect(said).toContain(en['media.trash.copyRetryAgain'])
    for (const word of words) expect(said).toContain(en[word])
  })

  it.each([
    ['an account that may manage the system', true, 'error.serverLog.fix'],
    ['an editor', false, 'reason.details.editor'],
  ] as const)('does not advise %s to retry once more where a repeat failed for no known cause', (_, manages, fix) => {
    const english = catalogTranslate('en')
    account.manages = manages
    onTestFinished(() => {
      account.manages = false
    })
    const repeat = (again: boolean, failure?: BulkFailure) =>
      fixOf(copyMessage(english, { kind: 'trash', ids: ['a'], again, ...(failure ? { failure } : {}) }, () => 'a.jpg'))

    expect(repeat(true)).toBe(en[fix])
    expect(repeat(true, { ...lost, reached: true, status: 409, code: 'CONFLICT' })).toBe(en[fix])
    expect(repeat(true, { ...lost, reached: true, status: 403, code: 'FORBIDDEN' })).toBe(en['list.forbidden.fix'])
    expect(repeat(false)).toBe(en['media.trash.copyRetry.fix'])
  })

  it.each([
    ['en', en],
    ['de', de],
  ] as const)('leaves the advice to retry out of the statement in %s', (language, catalog) => {
    const t = catalogTranslate(language)

    for (const after of [false, true]) {
      for (const kind of ['trash', 'restore'] as const)
        expect(messageOf(copyMessage(t, { kind, ids: ['a'] }, () => 'a.jpg', { after }))).not.toContain(
          catalog['media.trash.copyRetry'],
        )
    }
  })

  it('still says it was without success when the run was answered', () => {
    const said = JSON.stringify(
      copyMessage(t, { kind: 'trash', ids: ['a'], again: true, failure: { ...lost, status: 403 } }, () => 'a.jpg'),
    )

    expect(said).toContain('media.trash.copyRetryAgain')
  })
})

describe('reportProblems', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('gives per item the cause and not that it failed, which the dialog says above its rows, with the id to copy', () => {
    const problems = reportProblems(
      t,
      report({ failed: [failure('a', 'disk full', 507, 'abcdefabcdef'), failure('docs', '', 500)] }),
      (id) => (id === 'a' ? 'a.jpg' : id),
    )

    expect(problems.failures).toEqual([
      {
        id: 'a',
        name: 'a.jpg',
        reason: { ...apart('reason.serverError', 'abcdefabcdef'), fix: 'reason.details.editor', unworded: 'all' },
        requestId: 'abcdefabcdef',
      },
      {
        id: 'docs',
        name: 'docs',
        reason: { message: 'reason.serverError', fix: 'reason.details.editor', unworded: 'all' },
      },
    ])
  })

  it('names the error id of one request that failed several items once, and not on every row', () => {
    const problems = reportProblems(
      t,
      report({ failed: [failure('a', 'x', 500, 'abcdefabcdef'), failure('b', 'x', 500, 'abcdefabcdef')] }),
      (id) => id,
    )

    expect(problems.sharedRequestId).toBe('abcdefabcdef')
    expect(problems.failures.map((f) => f.requestId)).toEqual([undefined, undefined])
    expect(JSON.stringify(problems.failures)).not.toContain('abcdefabcdef')
  })
})

describe('reportProblems', () => {
  it('names a file kept because pages use it, with its pages when they are known', () => {
    const refs = [
      { type: 'pages', id: 'p1', fields: ['hero'] },
      { type: 'pages', id: 'p1', fields: ['body'] },
    ]

    const problems = reportProblems(
      (key) => key,
      report({
        skipped: [
          { id: 'a', reason: 'referenced', total: 1 },
          { id: 'b', reason: 'referenced' },
          { id: 'c', reason: 'not_found' },
        ],
      }),
      (id) => `${id}.png`,
      (id) => (id === 'a' ? refs : []),
    )

    expect(problems.skipped).toEqual([
      { id: 'a', name: 'a.png', reason: 'error.referenced_one', inUse: true, asks: true, total: 1, refs: [refs[0]] },
      { id: 'b', name: 'b.png', reason: 'media.trash.reason.referenced', inUse: true, asks: true },
      { id: 'c', name: 'c.png', reason: 'media.trash.reason.notFound', gone: true },
    ])
  })
})

describe('uniquePages', () => {
  it('names each page once however many fields use the file', () => {
    expect(
      uniquePages([
        { type: 'pages', id: 'p1', fields: ['hero'] },
        { type: 'pages', id: 'p1', fields: ['body'] },
        { type: 'pages', id: 'p2', fields: ['hero'] },
      ]),
    ).toEqual([
      { type: 'pages', id: 'p1', fields: ['hero'] },
      { type: 'pages', id: 'p2', fields: ['hero'] },
    ])
  })

  it('joins the locales of every entry of a page, sorted and once each', () => {
    expect(
      uniquePages([
        { type: 'pages', id: 'p1', fields: ['hero'], locales: ['fr'] },
        { type: 'pages', id: 'p2', fields: ['hero'], locales: ['en'] },
        { type: 'pages', id: 'p1', fields: ['body'], locales: ['de', 'fr'] },
      ]),
    ).toEqual([
      { type: 'pages', id: 'p1', fields: ['hero'], locales: ['de', 'fr'] },
      { type: 'pages', id: 'p2', fields: ['hero'], locales: ['en'] },
    ])
  })

  it('empties the locales of a page when one of its entries holds the use in every locale', () => {
    expect(
      uniquePages([
        { type: 'pages', id: 'p1', fields: ['hero'], locales: ['de'] },
        { type: 'pages', id: 'p1', fields: ['cover'], locales: [] },
        { type: 'pages', id: 'p1', fields: ['body'], locales: ['en'] },
      ]),
    ).toEqual([{ type: 'pages', id: 'p1', fields: ['hero'], locales: [] }])
  })

  it('keeps the locales of the one entry that has them when another comes from a kestrel without locales', () => {
    expect(
      uniquePages([
        { type: 'pages', id: 'p1', fields: ['hero'] },
        { type: 'pages', id: 'p1', fields: ['body'], locales: ['de'] },
      ]),
    ).toEqual([{ type: 'pages', id: 'p1', fields: ['hero'], locales: ['de'] }])
  })
})

describe('splitByRefusal', () => {
  it('separates the files the server would refuse to delete from the ones that can go', () => {
    const split = splitByRefusal([{ id: 'a' }, { id: 'b' }, { id: 'c' }], (id) => id === 'b')

    expect(split.free).toEqual([{ id: 'a' }, { id: 'c' }])
    expect(split.refused).toEqual([{ id: 'b' }])
  })
})

describe('deleteProblems', () => {
  const each = (results: DeleteItemsResult['files']['results']): DeleteItemsResult['files'] => ({
    results,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    lastMessage: null,
    firstFailure: null,
  })
  const none = each([])
  const nameOf = (id: string) => `${id}.png`
  const t = (key: string) => key
  const options = { lang: 'en' }

  it('says that more entries use the file or folder than the delete agreed to, and that it can go once it agrees to them', () => {
    const conflict = (id: string, total: number) =>
      ({
        id,
        ok: false,
        code: 'CONFLICT',
        status: 409,
        message: 'no',
        reached: true,
        details: { reason: 'referenced', consent: 'breakReferences', total, hidden: total },
      }) as const
    const result: DeleteItemsResult = { files: each([conflict('f1', 3)]), folders: each([conflict('docs', 1)]) }

    const { failures, skipped } = deleteProblems(catalogTranslate('en'), result, (id) => id, {
      lang: 'en',
      agreed: new Map([['f1', 2]]),
    })

    expect(failures).toEqual([])
    expect(skipped).toMatchObject([
      {
        id: 'f1',
        inUse: true,
        asks: true,
        reason: {
          message: 'Not deleted, because 3 instead of 2 entries refer to it by now.',
          fix: en['list.deleteChanged.fix'],
        },
      },
      { id: 'docs', inUse: true, asks: true },
    ])
  })

  it('reports a refusal because pages use the file as skipped with those pages, without status or error id', () => {
    const result: DeleteItemsResult = {
      files: each([
        {
          id: 'f1',
          ok: false,
          code: 'CONFLICT',
          status: 409,
          message: 'media/f1 is referenced by pages/p1 (hero), pages/p1 (body), pages/p2 (hero)',
          details: {
            referrers: [
              { type: 'pages', id: 'p1', fields: ['hero'] },
              { type: 'pages', id: 'p1', fields: ['body'] },
              { type: 'pages', id: 'p2', fields: ['hero'] },
            ],
          },
          requestId: 'req-1',
          reached: true,
        },
      ]),
      folders: none,
    }

    const problems = deleteProblems(t, result, nameOf, options)

    expect(problems.failures).toEqual([])
    expect(problems.skipped).toEqual([
      {
        id: 'f1',
        name: 'f1.png',
        reason: 'media.trash.reason.referenced',
        refs: [
          { type: 'pages', id: 'p1', fields: ['hero'] },
          { type: 'pages', id: 'p2', fields: ['hero'] },
        ],
      },
    ])
  })

  it('sends an account that may manage the system to the server log, as after a delete from the trash', () => {
    account.manages = true
    try {
      const [problem] = deleteProblems(
        t,
        {
          files: each([{ id: 'f6', ok: false, code: 'INTERNAL', status: 500, message: 'boom', reached: true }]),
          folders: none,
        },
        nameOf,
        options,
      ).failures

      expect(problem?.reason).toMatchObject({ message: 'reason.serverError reason.details.admin' })
    } finally {
      account.manages = false
    }
  })

  it.each([
    [
      'the storage that cannot be reached',
      'storage-unreachable',
      { message: 'reason.storage.storage-unreachable', fix: 'reason.askAdministrator' },
    ],
    [
      'the change that took too long',
      'scope-timeout',
      { message: 'error.reason.scopeTimeout', fix: 'list.entryBusy.fix' },
    ],
    ['nothing it knows', 'mystery', { message: 'list.entryBusy', fix: 'list.entryBusy.fix' }],
  ])('names for a failure worth retrying %s as the cause', (_name, reason, said) => {
    const item = {
      id: 'f7',
      ok: false,
      code: 'TRANSIENT',
      status: 503,
      message: 'x',
      retryable: true,
      step: 'media.purge',
      details: { reason },
      reached: true,
    }

    const [problem] = deleteProblems(t, { files: each([item]), folders: none }, nameOf, options).failures

    expect(problem?.reason).toMatchObject(said)
  })

  it('keeps a real failure as a failure with its error id', () => {
    const result: DeleteItemsResult = {
      files: each([
        { id: 'f2', ok: false, code: 'INTERNAL', status: 500, message: 'boom', requestId: 'req-2', reached: true },
      ]),
      folders: none,
    }

    const problems = deleteProblems(t, result, nameOf, options)

    expect(problems.skipped).toEqual([])
    expect(problems.failures).toHaveLength(1)
    expect(problems.failures[0]).toMatchObject({ id: 'f2', name: 'f2.png', requestId: 'req-2' })
    expect(problems.failures[0]?.reason).toMatchObject({ technical: [{ errorId: 'req-2' }] })
  })

  it('gives in the row only why the file was not deleted, since the dialog already says that it was not', () => {
    const result: DeleteItemsResult = {
      files: each([
        { id: 'f4', ok: false, code: 'INTERNAL', status: 500, message: 'boom', reached: true },
        { id: 'f5', ok: false, code: 'FORBIDDEN', status: 403, message: 'no', reached: true },
      ]),
      folders: none,
    }

    const texts = deleteProblems(t, result, nameOf, options).failures.map((failure) => messageOf(failure.reason))

    expect(texts).toEqual(['reason.serverError', 'error.status.403'])
  })

  it('keeps a folder that is not empty instead of calling it a failure', () => {
    const conflict = (id: string, reason?: string) =>
      ({
        id,
        ok: false,
        code: 'CONFLICT',
        status: 409,
        message: 'no',
        reached: true,
        ...(reason ? { details: { reason } } : {}),
      }) as const
    const problems = deleteProblems(
      t,
      { files: none, folders: each([conflict('docs', 'not-empty'), conflict('press')]) },
      (id) => id,
      options,
    )

    expect(problems.skipped).toEqual([{ id: 'docs', name: 'docs', reason: 'reason.media.not-empty' }])
    expect(problems.failures.map((f) => f.id)).toEqual(['press'])
  })

  it('treats a conflict without readable pages as a failure', () => {
    const result: DeleteItemsResult = {
      files: each([{ id: 'f3', ok: false, code: 'CONFLICT', status: 409, message: 'not empty', reached: true }]),
      folders: none,
    }

    expect(deleteProblems(t, result, nameOf, options).failures.map((f) => f.id)).toEqual(['f3'])
  })
})

describe('holdsMore', () => {
  const page = { type: 'pages', id: 'p1', fields: ['hero'] }
  const row = (contents: string[] | undefined, init: Partial<RemovalFolder> = {}): RemovalFolder => ({
    path: 'docs',
    files: contents?.length ?? 0,
    holdsFolders: false,
    refs: [],
    ...(contents ? { contents } : {}),
    ...init,
  })

  it.each([
    ['the same', row(['a', 'b']), row(['b', 'a']), false],
    ['fewer', row(['a', 'b']), row(['a']), false],
    ['another file', row(['a']), row(['a', 'b']), true],
    ['another file in place of one', row(['a']), row(['b']), true],
    ['a new folder', row([], { files: 0 }), row(['docs/new'], { files: 0, holdsFolders: true }), true],
    ['a file used by now', row(['a']), row(['a'], { refs: [page], uses: 1 }), true],
    [
      'a file used by more entries, which the account may not read',
      row(['a'], { refs: [page], uses: 1 }),
      row(['a'], { refs: [page], uses: 2 }),
      true,
    ],
    ['a file still used', row(['a'], { refs: [page], uses: 1 }), row(['a'], { refs: [page], uses: 1 }), false],
    [
      'as many files as the folder tree has, without having read them',
      row(undefined, { files: 2 }),
      row(['a', 'b']),
      true,
    ],
    ['nothing, without having read it before', row(undefined, { files: 0 }), row([]), true],
  ])('compares what the folders hold with what was counted: %s', (_case, before, now, more) => {
    expect(holdsMore([before], [now])).toBe(more)
  })
})

describe('copyFailedMessages names', () => {
  const t = (key: string, params?: Record<string, unknown>) => `${key}:${JSON.stringify(params ?? {})}`

  it('call a file the library does not know by a generic word, never by its id', () => {
    const [message] = copyFailedMessages(t, report({ copyFailed: [{ id: 'f-1', message: '' }] }), (id) => id, 'trash')
    expect(messageOf(message?.message ?? '')).toBe('media.trash.copyFailedTrash:{"names":"media.trash.unnamedFile:{}"}')
  })
})

describe('copyRetryMessages when the request fails', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('words it as a copy still open, offers the retry again and keeps the error id, without a raw file id', () => {
    const messages = copyRetryMessages(
      t,
      report({ failed: [failure('f-1', 'storage unavailable', 503, 'abcdefabcdef')] }),
      (id) => id,
      'trash',
    )

    expect(messages).toHaveLength(1)
    expect(messages[0]?.type).toBe('warning')
    expect(messages[0]?.retry?.ids).toEqual(['f-1'])
    const shown = plainText(messages[0]?.message ?? '')
    expect(shown).toContain('media.trash.copyFailedTrash')
    expect(shown).toContain('abcdefabcdef')
    expect(shown).not.toContain('media.trash.trashFailed')
    expect(shown).not.toContain('f-1')
  })
})

describe('trashOutcome with folders', () => {
  it('counts the folders among what moved', () => {
    const outcome = trashOutcome(
      [
        { type: 'file', id: 'a' },
        { type: 'folder', path: 'events' },
      ],
      report({ done: ['a', 'e'], folders: [{ path: 'events', moved: ['e'] }] }),
      new Map([['events', 1]]),
    )
    expect(outcome).toMatchObject({ moved: 2, folders: 1, inFolders: 1 })
  })
})

describe('copyMessage after the sentence of the move', () => {
  const t = (key: string) => key

  it('does not say a second time that the file is in the trash', () => {
    expect(copyMessage(t, { kind: 'trash', ids: ['a'] }, () => 'a.jpg', { after: true })).toMatchObject({
      message: 'media.trash.copyStillOnline',
      fix: 'media.trash.copyRetry.fix',
    })
    expect(copyMessage(t, { kind: 'restore', ids: ['a'] }, () => 'a.jpg', { after: true })).toMatchObject({
      message: 'media.trash.copyStillUnwritten',
      fix: 'media.trash.copyRetry.fix',
    })
    expect(copyMessage(t, { kind: 'trash', ids: ['a'] }, () => 'a.jpg')).toMatchObject({
      message: 'media.trash.copyFailedTrash',
      fix: 'media.trash.copyRetry.fix',
    })
  })
})

describe('countMessage', () => {
  const t = (key: string, params?: Record<string, unknown>) => `${key}:${JSON.stringify(params ?? {})}`

  it('hands the count to the singular and the plural wording alike', () => {
    expect(countMessage(t, 'media.head.total', 1)).toBe('media.head.total:{"n":1}')
    expect(countMessage(t, 'media.head.total', 4)).toBe('media.head.totalPlural:{"n":4}')
  })
})

describe('the reason of a removal request that did not reach the server', () => {
  const t = catalogTranslate('en')
  const offline = (id: string, requestId: string): BulkFailure => ({
    id,
    message: 'Request failed',
    status: 0,
    code: 'INTERNAL',
    reached: false,
    requestId,
  })
  const hint = en['error.unreached']
  it('closes with a full stop when one request failed several files', () => {
    const { failures } = reportProblems(
      t,
      report({ failed: [offline('a', 'a1b2c3d4e5f6'), offline('b', 'a1b2c3d4e5f6')] }),
      (id) => id,
    )

    expect(failures.map((f) => f.reason)).toEqual([
      { message: hint, fix: en['error.unreached.fix'] },
      { message: hint, fix: en['error.unreached.fix'] },
    ])
  })

  it('closes with a full stop and keeps the error id apart when the file has its own request', () => {
    const { failures } = reportProblems(t, report({ failed: [offline('a', 'a1b2c3d4e5f6')] }), (id) => id)

    expect(failures[0]?.reason).toMatchObject({ message: hint, technical: [{ errorId: 'a1b2c3d4e5f6' }] })
  })

  it('keeps the error id of a failed final delete apart as well', () => {
    const none = { results: [], succeeded: 0, failed: 0, lastMessage: null, firstFailure: null }
    const files = {
      ...none,
      results: [
        {
          id: 'f2',
          ok: false as const,
          code: 'INTERNAL',
          status: 500,
          message: 'boom',
          retryable: false,
          requestId: 'a1b2c3d4e5f6',
          reached: true,
        },
      ],
      failed: 1,
    }

    const { failures } = deleteProblems(t, { files, folders: none }, (id) => id, { lang: 'en' })

    expect(failures[0]?.reason).toMatchObject({
      message: en['reason.serverError'],
      fix: en['reason.details.editor'],
      technical: [{ errorId: 'a1b2c3d4e5f6' }],
    })
  })
})

describe('a delete that has begun', () => {
  const report = (over: Partial<BulkReport>): BulkReport => ({
    done: [],
    unchanged: [],
    skipped: [],
    failed: [],
    renamed: [],
    copyFailed: [],
    cancelled: false,
    unsent: [],
    folders: [],
    ...over,
  })

  it('words the skip of a restore', () => {
    const [message] = restoreMessages(
      (key, params) => `${key}${params ? JSON.stringify(params) : ''}`,
      report({ skipped: [{ id: 'a', reason: 'delete_started' }] }),
      () => 'a.png',
    )

    expect(plainText(message!.message)).toContain('media.trash.leftOut')
  })

  it('says of an unfinished delete that it was not finished, not that the store refused the file', () => {
    const problems = reportProblems(
      (key, params) => `${key}${params ? JSON.stringify(params) : ''}`,
      report({ failed: [{ id: 'a', message: 'EACCES /data', status: 0, code: PURGE_UNFINISHED, reached: true }] }),
      () => 'a.png',
    )

    const said = plainText(problems.failures[0]!.reason)
    expect(said).toContain('media.trash.deleteUnfinished')
    expect(said).not.toContain('EACCES')
  })
})

describe('the ids a purge did not delete', () => {
  const said = (code: string) =>
    bulkFailureText((key) => key, { id: 'a', message: 'x', status: 0, code, reached: true }, 'lead')

  it('says of an id that was not tried that it was not tried', () => {
    expect(plainText(said('PURGE_NOT_TRIED'))).toContain('media.trash.notTried')
  })

  it('words a skip reason it does not know as an unknown cause with whom to ask, without the code', () => {
    const problem = reportProblems(
      (key) => key,
      {
        done: [],
        unchanged: [],
        skipped: [{ id: 'a', reason: 'mystery' }],
        failed: [],
        renamed: [],
        copyFailed: [],
        cancelled: false,
        unsent: [],
        folders: [],
      },
      () => 'a.png',
    ).skipped?.[0]

    expect(problem?.reason).toEqual({ message: 'reason.unknownCause', fix: 'reason.details.editor' })
  })
})

describe('what a restore skipped', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const skipped = (reason: string, ...ids: string[]) => ids.map((id) => ({ id, reason }))
  const nameOf = (id: string) => `${id}.png`
  const begun = (n: number) => ({
    type: 'warning',
    message: `media.trash.leftOut${n === 1 ? '' : 'Plural'}:{"n":${n}}`,
  })

  it.each([1, 3])('counts the files whose delete has begun in one short sentence, without names or advice: %i', (n) => {
    expect(
      restoreMessages(t, report({ skipped: skipped('delete_started', ...['a', 'b', 'c'].slice(0, n)) }), nameOf),
    ).toEqual([begun(n)])
  })

  it('counts those found before the restore together with those found during it', () => {
    expect(restoreMessages(t, report({ skipped: skipped('delete_started', 'a') }), nameOf, 2)).toEqual([begun(3)])
    expect(restoreMessages(t, report({}), nameOf, 1)).toEqual([begun(1)])
  })

  it('names up to three files of another reason and keeps the message until it is dismissed', () => {
    const messages = restoreMessages(
      t,
      report({
        skipped: [
          ...skipped('not_trashed', 'a', 'b', 'c', 'd', 'e'),
          ...skipped('not_found', 'f'),
          ...skipped('delete_started', 'g'),
        ],
      }),
      nameOf,
    )

    expect(messages).toEqual([
      {
        type: 'warning',
        timeout: 0,
        message: `media.trash.notRestoredMany:${JSON.stringify({ n: 5, reason: 'media.trash.reason.notTrashed', names: 'media.trash.namesMore:{"names":"a.png, b.png, c.png","n":2}' })}`,
      },
      {
        type: 'warning',
        timeout: 0,
        message: 'media.trash.notRestored:{"names":"f.png (media.trash.reason.notFound)"}',
      },
      begun(1),
    ])
  })
})

describe('the text of a failed bulk request without words of its own', () => {
  const t = (key: string) => key
  const failed = (init: Partial<BulkFailure>): BulkFailure => ({
    id: 'a',
    message: '',
    status: 500,
    code: 'INTERNAL',
    reached: true,
    write: true,
    ...init,
  })
  const said = (init: Partial<BulkFailure>) => bulkFailureText(t, failed(init), '')

  it('words a server error like an entry that failed for no known reason, and says whom to ask', () => {
    expect(said({ message: 'boom' })).toEqual({
      message: 'reason.serverError',
      fix: 'reason.details.editor',
      unworded: 'all',
    })
  })

  it('sends an account that may manage the system to the server log, with the text of the server apart', () => {
    account.manages = true
    try {
      expect(said({ message: 'boom' })).toMatchObject({
        message: 'reason.serverError reason.details.admin',
        technical: [{ text: 'boom', server: true }],
      })
    } finally {
      account.manages = false
    }
  })

  it('words an unknown code of an answer about several items like any unexpected failure', () => {
    expect(said({ status: 0, code: 'MYSTERY' })).toEqual({
      message: 'list.entryFailed',
      fix: 'reason.details.editor',
      unworded: 'all',
    })
  })

  it('names who can give the missing right', () => {
    expect(said({ status: 403, code: 'FORBIDDEN' })).toEqual({ message: 'error.status.403', fix: 'list.forbidden.fix' })
  })

  it('says of a refusal without words that it was refused', () => {
    expect(messageOf(said({ status: 409, code: 'CONFLICT' }))).toBe('error.refused')
  })

  it('leaves it open whether the change happened where no answer came', () => {
    const text = plainText(said({ status: 0, code: 'NETWORK', reached: false }))

    expect(text).toContain('outcome.fileChange')
    expect(text).not.toContain('error.requestFailed')
  })

  it('names what to do about a file that could not be moved', () => {
    expect(said({ status: 0, code: 'MOVE_FAILED' })).toEqual({
      message: 'media.failureReason.generic',
      fix: 'media.trash.moveFailed.fix',
    })
  })
})

describe('the reason of a failed or skipped restore', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const lead = 'media.trash.restoreFailed:{"names":"a.jpg"}'
  const restored = (init: Partial<BulkReport>) => restoreMessages(t, report(init), () => 'a.jpg')[0]?.message
  const failed = (init: Partial<BulkFailure>) =>
    restored({ failed: [{ id: 'a', message: 'boom', status: 500, code: 'INTERNAL', reached: true, ...init }] })

  it('sends an account that may manage the system to the server log after a server error', () => {
    account.manages = true
    try {
      expect(failed({})).toMatchObject({
        message: `error.detail:${JSON.stringify({ lead, detail: 'reason.serverError reason.details.admin' })}`,
        technical: [{ text: 'boom', server: true }],
      })
    } finally {
      account.manages = false
    }
  })

  it('names what to do about a file that could not be moved back', () => {
    expect(failed({ status: 0, code: 'MOVE_FAILED' })).toEqual({
      message: `error.detail:${JSON.stringify({ lead, detail: 'media.failureReason.generic' })}`,
      fix: 'media.trash.moveFailed.fix',
    })
  })

  it('leaves it open whether the restore happened where no answer came', () => {
    expect(plainText(failed({ status: 0, code: 'NETWORK', reached: false, write: true })!)).toContain(
      'outcome.filesRestore_one',
    )
  })

  it.each([
    ['one file', ['a'], 'a.jpg'],
    ['several files', ['a', 'b'], 'a.jpg, a.jpg'],
  ])('says whom to ask about %s skipped for a reason it does not know', (_name, ids, names) => {
    const message = restored({ skipped: ids.map((id) => ({ id, reason: 'mystery' })) })

    expect(message).toEqual({
      message: `error.detail:${JSON.stringify({ lead: `media.trash.notRestored:${JSON.stringify({ names })}`, detail: 'reason.unknownCause' })}`,
      fix: 'reason.details.editor',
    })
  })
})

describe('a failed bulk request the server or a proxy answered without words', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const failed = (init: Partial<BulkFailure>): BulkFailure => ({
    id: 'a',
    message: '',
    status: 503,
    code: 'INTERNAL',
    reached: true,
    ...init,
  })
  const led = (detail: string) => `error.detail:${JSON.stringify({ lead: 'lead', detail })}`

  it('names no missing right where a proxy refused the request', () => {
    const text = bulkFailureText(t, failed({ status: 403, reached: false }), '')

    expect(plainText(text)).not.toContain('list.forbidden.fix')
  })

  it.each([
    ['', 'editor.retryable'],
    ['lead', led('editor.retryable')],
  ])('says of a busy server what a save says, after the lead "%s"', (lead, message) => {
    expect(bulkFailureText(t, failed({ retryable: true }), lead)).toEqual({ message, fix: 'editor.retryable.fix' })
  })

  it('says of a refusal without words that it was refused also after a lead', () => {
    expect(messageOf(bulkFailureText(t, failed({ status: 409, code: 'CONFLICT' }), 'lead'))).toBe(led('error.refused'))
  })
})
