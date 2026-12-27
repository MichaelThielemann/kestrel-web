import { boundaryCast } from '#kestrel/cast'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { describe, expect, it, vi } from 'vitest'
import { runAction } from '#kestrel-core/app/utils/actions'
import { labelRevision, loadRevisions, readRevision, restoreRevision, type RestorePort } from './revisions'
import { capabilityResolver } from '../utils/capabilities'
import { answeredFailure } from './__fixtures__/error-answers'
import {
  fakeDeps,
  fullAccessSchema,
  ledFailure,
  noAnswerFailure,
  referencedFailure,
  unansweredFetchError,
} from './__fixtures__/fake-deps'
import type { Question } from '../composables/useConfirmQuestion'
import type { DisplayText } from '../utils/display-text'
import type { BlockNamer } from '../utils/revision-restore'

const CODE_OF: Record<number, string> = { 400: 'VALIDATION', 404: 'NOT_FOUND', 409: 'CONFLICT', 500: 'INTERNAL' }

const apiError = (status: number, message: string, details?: ApiErrorDetails) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: { error: message, code: CODE_OF[status] ?? 'INTERNAL', retryable: false, ...(details ? { details } : {}) },
  })

function fakeOps() {
  const errors: (DisplayText | null)[] = []
  const refused: boolean[] = []
  const tones: ('warning' | undefined)[] = []
  let busy = false
  const ops: RestorePort = {
    setBusy: (on) => {
      busy = on
    },
    busy: () => busy,
    setError: (message, tone) => {
      errors.push(message)
      tones.push(tone)
    },
    setRefused: (on) => {
      refused.push(on)
    },
  }
  return { ops, errors, refused, tones }
}

const scope = {
  collection: 'pages',
  id: 'p 1',
  locale: 'de',
  expectedUpdatedAt: 5,
  confirm: () => Promise.resolve(false),
}
const LABELS = { title: 'Title', teaser: 'Teaser' }
const blockName: BlockNamer = (location, prop) => ({
  block: `Block ${Number(location[location.length - 1]) + 1}`,
  field: prop,
})

const BY_HAND = 'revisions.restoreByHand.fix:{"button":"revisions.showDifferences"}'

describe('loadRevisions', () => {
  it('asks for one page of the collection history in the editor locale', async () => {
    const { deps, calls } = fakeDeps([{ items: [], total: 0, head: null }])
    const result = await runAction(loadRevisions, { deps, ...scope, limit: 50, offset: 100 })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'GET', path: '/admin/pages/p%201/revisions' },
        body: undefined,
        query: { locale: 'de', limit: 50, offset: 100 },
      },
    ])
  })

  it('fails with the server message when the history cannot be read', async () => {
    const { deps } = fakeDeps([apiError(500, 'boom')])
    const result = await runAction(loadRevisions, { deps, ...scope, limit: 50, offset: 0 })

    expect(result).toEqual({ ok: false, error: 'boom' })
  })
})

describe('readRevision', () => {
  it('reads one revision including its snapshot', async () => {
    const { deps, calls } = fakeDeps([{ id: 'r1', snapshot: { title: 'T' } }])
    const result = await runAction(readRevision, { deps, ...scope, revisionId: 'r1' })

    expect(result.ok).toBe(true)
    expect(calls[0]?.route.path).toBe('/admin/pages/p%201/revisions/r1')
  })
})

describe('restoreRevision', () => {
  it('posts the restore, reloads the editor and reports it', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'p1' }])
    const { ops } = fakeOps()
    const refresh = vi.fn()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh,
    })

    expect(result).toEqual({ ok: true, result: { id: 'p1' } })
    expect(calls[0]).toEqual({
      route: { method: 'POST', path: '/admin/pages/p%201/revisions/r1/restore' },
      body: undefined,
      query: { locale: 'de', expectedUpdatedAt: 5 },
    })
    expect(refresh).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith('revisions.restored')
  })

  it.each([
    [true, [undefined, 2]],
    [false, [undefined]],
  ])('asks before it deletes stored content without a field and restores only after a yes: %s', async (yes, sent) => {
    const { deps, calls, toast } = fakeDeps([
      apiError(409, 'no', {
        reason: 'undeclared',
        total: 2,
        unhidden: 1,
        places: [{ path: '/body/0/props/subtitle' }],
      }),
      { id: 'p1' },
    ])
    const { ops, errors } = fakeOps()
    const confirm = vi.fn((_question: Question) => Promise.resolve(yes))
    const lost = vi.fn(() =>
      Promise.resolve({
        total: 2,
        rows: [{ place: 'Card (position 1)', items: 'Subtitle “Late”' }],
        before: 'versions' as const,
        shows: true,
      }),
    )
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      confirm,
      lost,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(yes)
    expect(lost).toHaveBeenCalledExactlyOnceWith({
      total: 2,
      unhidden: 1,
      places: [{ path: '/body/0/props/subtitle' }],
    })
    expect(calls.map(({ query }) => boundaryCast<{ dropUndeclared?: number }>(query, 'json').dropUndeclared)).toEqual(
      sent,
    )
    expect(confirm).toHaveBeenCalledOnce()
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({
      text: 'ask.removal.counted_other:{"n":2} ask.removal.versions',
      warning: [
        'ask.removal.leadRestore',
        [{ name: 'Card (position 1)', text: 'ask.removal.items:{"items":"Subtitle “Late”"}' }],
        'ask.removal.shown_one:{"n":1}',
      ],
      confirm: 'ask.removal.confirmRestore',
    })
    expect(confirm.mock.calls[0]?.[0]).not.toHaveProperty('keep')
    expect(confirm.mock.calls[0]?.[0]).not.toHaveProperty('fix')
    expect(errors.filter((message) => message !== null)).toEqual([])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    [true, 'ask.removal.fixRestore'],
    [false, undefined],
  ])('says to copy what goes for good only where the question shows some of it: %s', async (shows, fix) => {
    const { deps } = fakeDeps([apiError(409, 'no', { reason: 'undeclared', total: 1, unhidden: 0 })])
    const confirm = vi.fn((_question: Question) => Promise.resolve(false))
    const lost = () =>
      Promise.resolve({
        total: 1,
        rows: [{ place: 'Card (position 1)', items: 'Subtitle (empty)' }],
        before: null,
        shows,
      })
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops: fakeOps().ops,
      confirm,
      lost,
      refresh: vi.fn(),
    })
    expect(confirm.mock.calls[0]?.[0].fix).toBe(fix)
  })

  it('names the fields the current model no longer has in the success message', async () => {
    const restore = { revisionId: 'r1', dropped: ['teaser', 'byline'], missing: [] }
    const { deps, toast } = fakeDeps([{ id: 'p1', restore }])
    const { ops } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(result).toEqual({ ok: true, result: { id: 'p1', restore } })
    expect(toast.success).toHaveBeenCalledWith('revisions.restoredWithoutFields:{"fields":"Teaser, Byline"}')
  })

  it('says in the same toast what came back without a field and what that means for files', async () => {
    const _undeclared = { places: [{ path: '/body/0/props/picture', kind: 'member', name: 'picture' }], total: 1 }
    const { deps } = fakeDeps([
      {
        id: 'p1',
        _undeclared,
        _corrected: { corrections: [{ path: '/title', written: 'A', changes: ['edge-white-space'] }], total: 1 },
      },
    ])
    const warning = vi.fn()
    deps.toast.warning = warning
    const gapPlaces = vi.fn(() => 'Card (position 1) › Picture')
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      gapPlaces,
      ops: fakeOps().ops,
      refresh: vi.fn(),
    })
    expect(gapPlaces).toHaveBeenCalledExactlyOnceWith([{ paths: ['/body/0/props/picture'], total: 1 }])
    expect(warning).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: expect.stringMatching(
          /^revisions\.restored.*trash\.undeclared:\{"places":"Card \(position 1\) › Picture"\}.*corrections\.alongLead/,
        ) as unknown,
        fix: 'trash.undeclared.fix',
      }),
      expect.any(Number),
    )
  })

  it('says what the restore corrected in the same toast', async () => {
    const { deps, toast } = fakeDeps([
      {
        id: 'p1',
        _corrected: { corrections: [{ path: '/title', written: 'A', changes: ['edge-white-space'] }], total: 1 },
      },
    ])
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops: fakeOps().ops,
      refresh: vi.fn(),
    })

    expect(toast.success.mock.calls).toEqual([
      [{ message: 'revisions.restored. corrections.alongLead', lines: ['Title: corrections.edgeWhiteSpace'] }, 0],
    ])
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('does nothing without a confirmation', async () => {
    const { deps, calls } = fakeDeps([])
    const { ops } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: false,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('promises no version online for an entry that is offline', async () => {
    const { deps } = fakeDeps([
      apiError(
        400,
        'cannot stand live',
        boundaryCast<ApiErrorDetails>(
          { reason: 'incomplete', gaps: [{ paths: ['/title'], total: 1 }], total: 1 },
          'json',
        ),
      ),
    ])
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      online: false,
      gapPlaces: () => 'Title',
      ops,
      refresh: vi.fn(),
    })

    expect(errors.at(-1)).toEqual({ message: 'gaps.empty_one:{"places":"Title"}', fix: 'gaps.fix.version' })
  })

  it('names the empty places a version would publish and says what stays', async () => {
    const { deps } = fakeDeps([
      apiError(
        400,
        'cannot stand live',
        boundaryCast<ApiErrorDetails>(
          { reason: 'incomplete', gaps: [{ paths: ['/title'], total: 1 }], total: 1 },
          'json',
        ),
      ),
    ])
    const { ops, errors, refused, tones } = fakeOps()
    const gapPlaces = vi.fn(() => 'Title')
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      gapPlaces,
      ops,
      refresh: vi.fn(),
    })

    expect(gapPlaces).toHaveBeenCalledWith([{ paths: ['/title'], total: 1 }])
    expect(errors.at(-1)).toEqual({
      message: 'gaps.empty_one:{"places":"Title"} gaps.previousOnline',
      fix: 'gaps.fix.version',
    })
    expect(tones.at(-1)).toBe('warning')
    expect(refused).toEqual([true])
  })

  it('says the record was stored meanwhile, lets the restore be tried again and asks the editor to check the record', async () => {
    const { deps } = fakeDeps([
      apiError(409, 'pages/p 1 was changed since it was read', { reason: 'stale', updatedAt: 9 }),
    ])
    const { ops, errors, refused, tones } = fakeOps()
    const refresh = vi.fn()
    const onStale = vi.fn()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh,
      onStale,
    })

    expect(result).toEqual({ ok: false, error: 'revisions.restoreStale' })
    expect(errors).toEqual([null, { message: 'revisions.restoreStale', fix: 'revisions.restoreStale.fix' }])
    expect(tones.at(-1)).toBe('warning')
    expect(refused).toEqual([false])
    expect(onStale).toHaveBeenCalledOnce()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sends nothing for a record whose version the account does not see, and says why', async () => {
    const { deps, calls } = fakeDeps([{ id: 'p1' }])
    const { ops, errors } = fakeOps()
    const refresh = vi.fn()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      expectedUpdatedAt: null,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
    expect(refresh).not.toHaveBeenCalled()
    expect(JSON.stringify(errors)).toContain('error.versionHidden')
  })

  it('explains a 409 as a version without stored content and leaves the editor untouched', async () => {
    const { deps } = fakeDeps([apiError(409, 'no snapshot', { bytes: 0 })])
    const { ops, errors } = fakeOps()
    const refresh = vi.fn()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh,
    })

    expect(result.ok).toBe(false)
    expect(errors).toEqual([null, 'revisions.skippedCannotRestore'])
    expect(refresh).not.toHaveBeenCalled()
  })

  it.each<[string, number]>([
    ['an answer of 400 the admin has no words for', 400],
    ['an answer of 422 that names no field', 422],
  ])('says in words that the restore was refused, after %s', async (_name, status) => {
    const { deps } = fakeDeps([apiError(status, 'content: the stored revision cannot be read back')])
    const { ops, errors } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(result).toEqual({ ok: false, error: 'revisions.restoreFailed' })
    expect(errors[1]).toEqual({ message: 'revisions.restoreFailed', fix: 'reason.details.editor', unworded: 'all' })
  })

  it('names a taken path in the admin language instead of calling the version empty', async () => {
    const message = '/ueber-uns (de) is taken by pages "About us"'
    const details = {
      fields: [{ field: 'slug', message, reason: 'taken', path: '/ueber-uns', locale: 'de' }],
      conflicts: [{ path: '/ueber-uns', locale: 'de', type: 'pages', id: 'p2', label: 'About us' }],
    }
    const { deps } = fakeDeps([apiError(409, `pages: ${message}`, details)])
    const { ops, errors } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    const taken = 'field.slug.taken:{"path":"/ueber-uns","locale":"DE","label":"About us"}'
    expect(result).toEqual({ ok: false, error: `revisions.restoreFailed ${taken}` })
    expect(errors[1]).toEqual({ message: 'revisions.restoreFailed', lines: [taken], fix: BY_HAND })
    expect(JSON.stringify(errors)).not.toContain('is taken by')
    expect(JSON.stringify(errors)).not.toContain('skippedCannotRestore')
  })

  it('names a taken path by its path only for a caller who cannot read the collection that holds it', async () => {
    const message = '/team (de) is taken by blog "Unreleased launch plan"'
    const details = {
      fields: [{ field: 'slug', message, reason: 'taken', path: '/team', locale: 'de' }],
      conflicts: [{ path: '/team', locale: 'de', type: 'blog', id: 'b1', label: 'Unreleased launch plan' }],
    }
    const withoutBlog = capabilityResolver({
      ...fullAccessSchema,
      collections: fullAccessSchema.collections.map((c) => (c.name === 'blog' ? { ...c, capabilities: {} } : c)),
    })
    const { deps } = fakeDeps([apiError(409, message, details)], withoutBlog)
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(errors[1]).toEqual({
      message: 'revisions.restoreFailed',
      lines: ['editor.pathTaken:{"path":"/team","locale":"DE"}'],
      fix: BY_HAND,
    })
    expect(JSON.stringify(errors)).not.toContain('Unreleased')
  })

  it('keeps the other field messages of a conflict next to the translated path, each once', async () => {
    const taken = '/ueber-uns (de) is taken by pages "About us"'
    const details = {
      fields: [
        { field: 'slug', message: taken, reason: 'taken', path: '/ueber-uns', locale: 'de' },
        { field: 'title', message: 'required' },
      ],
      conflicts: [{ path: '/ueber-uns', locale: 'de', type: 'pages', id: 'p2', label: 'About us' }],
    }
    const { deps } = fakeDeps([apiError(409, `${taken}; is too long`, details)])
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: { ...LABELS, title: 'Title' },
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(errors[1]).toEqual({
      message: 'revisions.restoreFailed',
      lines: ['field.slug.taken:{"path":"/ueber-uns","locale":"DE","label":"About us"}', 'Title: validation.required'],
      fix: BY_HAND,
    })
  })

  it('words a path conflict from its structured values when the field error carries another field name or none', async () => {
    const message = '/ueber-uns (de) is taken'
    const conflicts = [{ path: '/ueber-uns', locale: 'de', type: 'pages', id: 'p2', label: 'About us' }]
    const taken = 'field.slug.taken:{"path":"/ueber-uns","locale":"DE","label":"About us"}'
    for (const fields of [[{ field: 'path', message, reason: 'taken', path: '/ueber-uns', locale: 'de' }], []]) {
      const { deps } = fakeDeps([apiError(409, message, { fields, conflicts })])
      const { ops, errors } = fakeOps()
      await runAction(restoreRevision, {
        deps,
        ...scope,
        revisionId: 'r1',
        confirmed: true,
        fieldLabels: LABELS,
        blockName,
        ops,
        refresh: vi.fn(),
      })
      expect(errors[1]).toEqual({ message: 'revisions.restoreFailed', lines: [taken], fix: BY_HAND })
      expect(JSON.stringify(errors)).not.toContain('is taken')
    }
  })

  it.each([
    ['ownSlugMissing', undefined],
    ['translationIncomplete', 'translationFieldsEmpty'],
  ])(
    'offers to copy by hand what a version lacks that is refused for its language (%s), not to fill it in',
    async (reason, detail) => {
      const details = {
        fields: [{ field: 'slug', message: 'server text', reason, locale: 'de' }],
        ...(detail === undefined ? {} : { reason: detail }),
      }
      const { deps } = fakeDeps([apiError(400, 'server text', details)])
      const { ops, errors, refused } = fakeOps()
      await runAction(restoreRevision, {
        deps,
        ...scope,
        revisionId: 'r1',
        confirmed: true,
        fieldLabels: LABELS,
        blockName,
        ops,
        refresh: vi.fn(),
      })

      expect(errors[1]).toEqual({
        message: 'revisions.restoreFailed',
        lines: [`languageRefusal.${detail ?? reason}:{"locales":"DE"}`],
        fix: BY_HAND,
      })
      expect(refused).toEqual([true])
    },
  )

  it('says that an address was claimed in the meantime only where the answer says so', async () => {
    const { deps } = fakeDeps([
      apiError(409, 'site/default: /a was claimed by a concurrent save; save again', {
        reason: 'claimed-concurrently',
      }),
    ])
    const { ops, errors } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(false)
    expect(errors[1]).toEqual({
      message: ledFailure('revisions.restoreFailed', 'revisions.pathClaimed'),
      fix: 'revisions.pathClaimed.fix',
    })
    expect(JSON.stringify(errors)).not.toContain('claimed by a concurrent')
  })

  it('claims no taken address for a conflict the answer does not explain', async () => {
    const { deps } = fakeDeps([apiError(409, 'revisions: the history is being rebuilt')])
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(JSON.stringify(errors)).not.toContain('revisions.pathClaimed')
  })

  it('marks a conflict as a refusal to expect and a validation failure as a failure', async () => {
    const conflict = fakeOps()
    await runAction(restoreRevision, {
      deps: fakeDeps([apiError(409, 'no snapshot', { bytes: 0 })]).deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops: conflict.ops,
      refresh: vi.fn(),
    })
    expect(conflict.refused).toEqual([true])

    const claimed = fakeOps()
    await runAction(restoreRevision, {
      deps: fakeDeps([
        apiError(409, 'site/default: /a was claimed by a concurrent save; save again', {
          reason: 'claimed-concurrently',
        }),
      ]).deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops: claimed.ops,
      refresh: vi.fn(),
    })
    expect(claimed.refused).toEqual([false])

    const invalid = fakeOps()
    await runAction(restoreRevision, {
      deps: fakeDeps([apiError(400, 'invalid')]).deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops: invalid.ops,
      refresh: vi.fn(),
    })
    expect(invalid.refused).toEqual([false])
  })

  it('refuses a version that breaks the rules of the site with one line per field, and asks nobody', async () => {
    const details = {
      problems: [{ path: '/body/0', message: 'unknown block type "teaserGrid"' }],
      fields: [{ field: 'title', message: 'required' }],
    }
    const { deps } = fakeDeps([apiError(400, 'pages.body: invalid', details)])
    const { ops, errors, refused } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(false)
    expect(errors[1]).toEqual({
      message: 'revisions.restoreRulesRefused',
      lines: ['Title: validation.required', expect.stringMatching(/: validation\.refused$/)],
      fix: BY_HAND,
      unworded: 'part',
    })
    expect(refused).toEqual([true])
  })

  it('names the block and field of a version that is over a limit or holds a file of another type', async () => {
    const details = {
      problems: [{ path: '/1/props/images', message: 'must NOT have more than 2 items' }],
      refs: [
        {
          field: 'content',
          to: 'media',
          id: 'm2',
          path: [0, 'props', 'image'],
          contentType: 'application/pdf',
          accept: ['image/*'],
        },
      ],
    }
    const { deps } = fakeDeps([apiError(400, 'invalid', details)])
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName: (location, prop) => ({ block: `Gallery ${Number(location[0]) + 1}`, field: `Label of ${prop}` }),
      ops,
      refresh: vi.fn(),
    })

    const text = JSON.stringify(errors[1]).replaceAll('\\', '')
    expect(text).toContain('"block":"Gallery 2","field":"Label of images"')
    expect(text).toContain('"block":"Gallery 1","field":"Label of image"')
    expect(text).toContain('revisions.restoreMediaType')
  })

  it('names every row on the way to a refused field', async () => {
    const answer = answeredFailure('entryRows')
    const { deps } = fakeDeps([
      Object.assign(apiError(answer.status, answer.message), {
        data: {
          error: answer.message,
          code: answer.code,
          retryable: false,
          step: answer.step,
          details: answer.details,
        },
      }),
    ])
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: { links: 'References' },
      blockName,
      ops,
      refresh: vi.fn(),
    })

    const tooLong = 'validation.maxLength:{"max":"12"}'
    expect(errors[1]).toMatchObject({
      lines: [
        `References › gaps.row:{"n":2} › Label: ${tooLong}`,
        `References › gaps.row:{"n":3} › Steps › gaps.row:{"n":2} › Title: ${tooLong}`,
      ],
    })
  })

  it('gives one way out for a refused link address, that of the version', async () => {
    const answer = answeredFailure('navigationLink')
    const { deps } = fakeDeps([
      Object.assign(apiError(answer.status, answer.message), {
        data: {
          error: answer.message,
          code: answer.code,
          retryable: false,
          step: answer.step,
          details: answer.details,
        },
      }),
    ])
    const { ops, errors } = fakeOps()
    await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: { navigation: 'Navigation' },
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(errors[1]).toMatchObject({
      lines: [expect.stringMatching(/^Navigation › .*: validation\.linkAddress$/)],
      fix: BY_HAND,
    })
  })

  it('says that a restore without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { ops, errors } = fakeOps()
    const result = await runAction(restoreRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      confirmed: true,
      fieldLabels: LABELS,
      blockName,
      ops,
      refresh: vi.fn(),
    })

    expect(result.ok).toBe(false)
    expect(errors[1]).toEqual(noAnswerFailure('revisions.restoreFailed', '0a0b0c0d0e0f'))
  })
})

describe('labelRevision', () => {
  it('patches the label and returns the updated summary', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'r1', label: 'Before the relaunch' }])
    const { ops } = fakeOps()
    const result = await runAction(labelRevision, {
      deps,
      ...scope,
      revisionId: 'r1',
      label: 'Before the relaunch',
      ops,
    })

    expect(result).toEqual({ ok: true, result: { id: 'r1', label: 'Before the relaunch' } })
    expect(calls[0]).toEqual({
      route: { method: 'PATCH', path: '/admin/pages/p%201/revisions/r1' },
      body: { label: 'Before the relaunch' },
      query: undefined,
    })
    expect(toast.success).toHaveBeenCalledWith('revisions.labelSaved')
  })

  it('says what was corrected in the label in the same toast', async () => {
    const { deps, toast } = fakeDeps([
      {
        id: 'r1',
        label: 'A',
        _corrected: { corrections: [{ path: '/label', written: 'A', changes: ['edge-white-space'] }], total: 1 },
      },
    ])
    await runAction(labelRevision, { deps, ...scope, revisionId: 'r1', label: ' A', ops: fakeOps().ops })

    expect(toast.success.mock.calls).toEqual([
      [
        {
          message: 'revisions.labelSaved. corrections.alongLead',
          lines: ['revisions.labelField: corrections.edgeWhiteSpace'],
        },
        0,
      ],
    ])
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('clears the label with null and says so', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'r1', label: null }])
    const { ops } = fakeOps()
    await runAction(labelRevision, { deps, ...scope, revisionId: 'r1', label: null, ops })

    expect(calls[0]?.body).toEqual({ label: null })
    expect(toast.success).toHaveBeenCalledWith('revisions.labelCleared')
  })

  it('surfaces a failure on the dialog instead of the toast', async () => {
    const { deps, toast } = fakeDeps([apiError(404, 'gone')])
    const { ops, errors } = fakeOps()
    const result = await runAction(labelRevision, { deps, ...scope, revisionId: 'r1', label: 'x', ops })

    expect(result.ok).toBe(false)
    expect(errors).toEqual([null, referencedFailure(ledFailure('revisions.labelFailed', 'error.status.404'), 404)])
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('says that a label without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { ops, errors } = fakeOps()
    await runAction(labelRevision, { deps, ...scope, revisionId: 'r1', label: 'x', ops })

    expect(errors).toEqual([null, noAnswerFailure('revisions.labelFailed', '0a0b0c0d0e0f')])
  })
})
