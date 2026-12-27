import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { SAFE_LINK_URL_PATTERN } from '#kestrel-core/app/utils/link-url'
import { runAction } from '#kestrel-core/app/utils/actions'
import { emptyCollectionTrash, purgeTrash, restoreTrash } from './collectionTrash'
import { answeredFailure } from './__fixtures__/error-answers'
import { fakeDeps, ledFailure } from './__fixtures__/fake-deps'
import { messageOf } from '../utils/display-text'

const manages = vi.hoisted(() => ({ system: false }))
vi.mock('../utils/reason-text', async (original) => ({
  ...(await original<typeof import('../utils/reason-text')>()),
  seesServerDetail: () => manages.system,
}))

const apiError = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: { error: message, code, retryable: false, ...(details ? { details } : {}) },
  })

function row(over: Partial<CollectionTrashItem> = {}): CollectionTrashItem {
  return boundaryCast<CollectionTrashItem>(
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
      ...over,
    },
    'json',
  )
}

const stored = (updatedAt: number) => ({ id: 'd1', updatedAt })
const CONFIRMED = new Map(['e1', 'b'].map((id) => [id, { confirmed: true }]))

describe('restoreTrash', () => {
  afterEach(() => {
    manages.system = false
  })

  it('restores a document, then each translation with the updatedAt of the write before it', async () => {
    const { deps, calls } = fakeDeps([stored(10), stored(20), stored(30)])
    const refresh = vi.fn(() => undefined)

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [
        row({
          translations: [
            { id: 'e2', locale: 'de' },
            { id: 'e3', locale: 'fr' },
          ],
        }),
      ],
      refresh,
    })

    expect(calls.map((c) => c.route)).toEqual([
      { method: 'POST', path: '/admin/pages/trash/e1/restore' },
      { method: 'POST', path: '/admin/pages/trash/e2/restore-translation' },
      { method: 'POST', path: '/admin/pages/trash/e3/restore-translation' },
    ])
    expect(calls[1]?.query).toEqual({ expectedUpdatedAt: 10 })
    expect(calls[2]?.query).toEqual({ expectedUpdatedAt: 20 })
    expect(result.ok && result.result?.outcomes).toEqual([
      { id: 'e1', kind: 'document', restored: true, locales: ['en', 'de', 'fr'], kept: [], lines: [] },
    ])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('reads the stored entry for its updatedAt before it restores a removed translation', async () => {
    const { deps, calls } = fakeDeps([stored(40), stored(50)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ kind: 'translation', locale: 'de' })],
      refresh: vi.fn(() => undefined),
    })

    expect(calls[0]?.route).toEqual({ method: 'GET', path: '/admin/pages/d1' })
    expect(calls[0]?.query).toEqual({ locale: 'de' })
    expect(calls[1]?.query).toEqual({ expectedUpdatedAt: 40 })
    expect(result.ok && result.result?.outcomes[0]?.restored).toBe(true)
  })

  it('reports a refused path with the path and carries on with the next row', async () => {
    const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'taken', { reason: 'path', path: '/about' }), stored(10)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ id: 'a' }), row({ id: 'b' })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes.map((o) => [o.id, o.restored, o.refusal, o.path])).toEqual([
      ['a', false, 'path', '/about'],
      ['b', true, undefined, undefined],
    ])
  })

  it.each([
    ['unique', apiError(409, 'CONFLICT', 'dup', { reason: 'unique' })],
    ['exists', apiError(409, 'CONFLICT', 'there', { reason: 'exists' })],
    ['gone', apiError(404, 'NOT_FOUND', 'gone')],
    ['other', apiError(500, 'INTERNAL', 'boom')],
  ])('classifies a %s refusal', async (reason, error) => {
    const { deps } = fakeDeps([error])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ restored: false, refusal: reason })
  })

  it.each([
    ['the only one that has a value here', null, {}, 'Short code'],
    ['the one the answer names', '7', { field: 'number' }, 'Number'],
    ['none where two come into question', '7', {}, undefined],
  ])('names the field of a value that is taken: %s', async (_case, number, details, field) => {
    const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'dup', { reason: 'unique', ...details })])
    const fields = boundaryCast<Record<string, SerializedField>>(
      {
        title: { type: 'text' },
        code: { type: 'text', unique: true, label: { en: 'Short code' } },
        number: { type: 'text', unique: true },
      },
      'json',
    )
    const item = row({ fields: { title: 'Harbour', code: 'HB', number } })

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      fields,
      items: [item],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.field).toBe(field)
  })

  it('keeps the error id of a refused row apart from its sentence', async () => {
    const failed = Object.assign(apiError(500, 'INTERNAL', 'boom'), {
      options: { headers: new Headers({ 'x-request-id': 'a1b2c3d4e5f6' }) },
    })
    const { deps } = fakeDeps([failed])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.message).toMatchObject({ technical: [{ errorId: 'a1b2c3d4e5f6' }] })
  })

  it('words a refused restore by field labels and block names, and gives what has no words once, apart from the sentence', async () => {
    const refusal = apiError(400, 'VALIDATION', 'content/default: pages: invalid', {
      fields: [{ field: 'status', message: 'cannot be "published" for de: metaTitle missing' }],
      problems: [
        { path: '/title', message: 'must be string' },
        { path: '/0/props/heading', message: 'must be string' },
      ],
    })
    const { deps } = fakeDeps([refusal])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { title: { type: 'text', label: 'Title' }, body: { type: 'blocks', label: 'Content' } },
      'json',
    )
    const blockDefinitions = boundaryCast<SerializedBlock[]>(
      [{ name: 'hero', label: 'Hero', fields: { heading: { label: 'Heading' } } }],
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      blockDefinitions,
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.lines).toEqual([
      'Status: validation.refused',
      'Title: validation.required',
      'revisions.restoreBlockUnnamed:{"n":1}: validation.required',
    ])
    expect(outcome?.lines.join(' ')).not.toMatch(/\/title|\/0\/props|must be string|metaTitle/)
    expect(outcome?.named).toBe(true)
    expect(outcome?.message).toMatchObject({ unworded: 'part' })
    expect(outcome?.fix).toBeUndefined()
  })

  it('names the field a refused row is about, which only the step with its argument says', async () => {
    const refusal = apiError(400, 'VALIDATION', 'pages.links: /1/href must be string', {
      problems: [{ path: '/1/href', message: 'must be string' }],
    })
    Object.assign(refusal.data, { step: 'validate.check:pages.links?origin=trash' })
    const { deps } = fakeDeps([refusal])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { links: { type: 'repeater', label: 'Links' } },
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.lines).toEqual([
      'Links › gaps.row:{"n":2} › Href: validation.required',
    ])
  })

  it('names every row on the way to a refused field by the labels of its fields', async () => {
    const answer = answeredFailure('entryRows')
    const { deps } = fakeDeps([
      Object.assign(apiError(answer.status, answer.code ?? '', answer.message), {
        data: {
          error: answer.message,
          code: answer.code,
          retryable: false,
          step: answer.step,
          details: answer.details,
        },
      }),
    ])
    const list = {
      type: 'repeater',
      label: 'References',
      options: {
        fields: {
          label: { type: 'text', label: 'Caption' },
          steps: {
            type: 'repeater',
            label: 'Stages',
            options: { fields: { title: { type: 'text', label: 'Heading' } } },
          },
        },
      },
    }
    const fields = boundaryCast<Record<string, SerializedField>>({ links: list }, 'json')

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ refusal: 'other', fix: 'trash.refusal.rules.fix' })
    const tooLong = 'validation.maxLength:{"max":"12"}'
    expect(result.ok && result.result?.outcomes[0]?.lines).toEqual([
      `References › gaps.row:{"n":2} › Caption: ${tooLong}`,
      `References › gaps.row:{"n":3} › Stages › gaps.row:{"n":2} › Heading: ${tooLong}`,
    ])
  })

  const LINK_REFUSED = { path: '/0/target/url', message: `must match pattern "${SAFE_LINK_URL_PATTERN}"` }
  const TOO_LONG = { path: '/1/label', message: 'must NOT have more than 12 characters' }

  it.each([
    [
      'a refused link address, whose rule nobody can loosen',
      [LINK_REFUSED],
      'trash.refusal.link.fix',
      'trash.refusal.link.fix',
    ],
    [
      'a refused link address beside another refused value',
      [LINK_REFUSED, TOO_LONG],
      'trash.refusal.link.fix trash.refusal.rules.othersFix',
      'trash.refusal.link.fix trash.refusal.rules.othersAdminFix',
    ],
    ['a refused value', [TOO_LONG], 'trash.refusal.rules.fix', 'trash.refusal.rules.adminFix'],
  ])('names the way out of %s, to an editor and to an administrator', async (_case, problems, fix, adminFix) => {
    const refusal = apiError(400, 'VALIDATION', 'pages.links: invalid', { problems })
    Object.assign(refusal.data, { step: 'validate.check:pages.links?origin=trash' })
    const { deps } = fakeDeps([refusal, refusal])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { links: { type: 'repeater', label: 'Links' } },
      'json',
    )
    const refusedOutcome = async () => {
      const result = await runAction(restoreTrash, {
        deps,
        collection: 'pages',
        items: [row()],
        fields,
        refresh: vi.fn(() => undefined),
      })
      return result.ok ? result.result?.outcomes[0] : undefined
    }

    const outcome = await refusedOutcome()
    manages.system = true
    expect((await refusedOutcome())?.fix).toBe(adminFix)
    expect(outcome?.lines).toHaveLength(problems.length)
    if (problems.includes(LINK_REFUSED))
      expect(outcome?.lines[0]).toMatch(/^Links › gaps\.row:\{"n":1\} › .*: validation\.linkAddress$/)
    expect(outcome?.fix).toBe(fix)
  })

  it('words a file of another type a field takes as that, and not as a deleted entry', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'MEDIA_TYPE_NOT_ACCEPTED', 'wrong type', {
        refs: [{ field: 'hero', to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] }],
      }),
    ])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { hero: { type: 'media', label: 'Hero image' } },
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.refusal).toBe('other')
    expect(outcome?.lines).toEqual([expect.stringMatching(/^Hero image: trash\.refusal\.mediaType:/)])
    expect(outcome?.fix).toBe('trash.refusal.rules.fix')
    expect(outcome?.named).toBe(true)
  })

  it('names the row and the field of a file of another type in a list', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'MEDIA_TYPE_NOT_ACCEPTED', 'wrong type', {
        refs: [
          {
            field: 'gallery',
            to: 'media',
            id: 'm1',
            path: [1, 'photo'],
            contentType: 'application/pdf',
            accept: ['image/*'],
          },
        ],
      }),
    ])
    const fields = boundaryCast<Record<string, SerializedField>>(
      {
        gallery: {
          type: 'repeater',
          label: 'Gallery',
          options: { fields: { photo: { type: 'media', label: 'Photo' } } },
        },
      },
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.lines).toEqual([
      expect.stringMatching(/^Gallery › gaps\.row:\{"n":2\} › Photo: trash\.refusal\.mediaType:/),
    ])
  })

  it('names the text that keeps an entry in the trash, and to create the entry again, since it cannot be changed there', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'VALIDATION', 'validate/jsonschema: the HTML at /intro keeps the entry in the trash', {
        reason: 'markup-too-deep',
        field: 'intro',
        path: '/intro',
        depth: 513,
        limit: 512,
      }),
    ])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { intro: { type: 'richtext', label: 'Introduction' } },
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome).toMatchObject({
      refusal: 'other',
      lines: ['Introduction: reason.markup.markup-too-deep:{"reason":"markup-too-deep"}'],
      message: 'trash.refusal.other',
      named: true,
      fix: 'trash.unreadFix.markup-too-deep',
    })
  })

  it('names the place of such a text in a block as the other views do', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'VALIDATION', 'validate/jsonschema: the HTML at /body/1/props/body keeps the entry in the trash', {
        reason: 'frames-too-complex',
        field: 'body',
        path: '/body/1/props/body',
        limit: 1000,
      }),
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields: {},
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.lines).toEqual([
      expect.stringMatching(
        /^editor\.conflictBlockLabel:\{"block":"gaps\.block","position":2\} › Body: reason\.markup\.frames-too-complex/,
      ),
    ])
    expect(outcome?.fix).toBe('trash.unreadFix.frames-too-complex')
  })

  it('keeps the sentence and whom to ask where nothing the server names has words', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'VALIDATION', 'content/default: pages: invalid', {
        fields: [{ field: 'title', message: 'is reserved by the house style' }],
      }),
    ])
    const fields = boundaryCast<Record<string, SerializedField>>({ title: { type: 'text', label: 'Title' } }, 'json')

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      fields,
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.lines).toEqual(['Title: validation.refused'])
    expect(outcome?.named).toBeUndefined()
    expect(outcome?.fix).toBeUndefined()
    expect(outcome?.message).toMatchObject({
      message: 'trash.refusal.other',
      fix: 'reason.details.editor',
      unworded: 'all',
    })
  })

  it('says what a language lacks to go live, without asking to fill in an entry that lies in the trash', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'VALIDATION', 'server text', {
        fields: [{ field: 'slug', message: 'server text', reason: 'ownSlugMissing', locale: 'de' }],
      }),
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.lines).toEqual(['languageRefusal.ownSlugMissing:{"locales":"DE"}'])
    expect(outcome?.fix).toBeUndefined()
  })

  it.each([
    ['a translation of an entry with a state', 'translation', true, 'trash.refusal.languageFix'],
    ['a translation of an entry without one', 'translation', false, undefined],
    ['a whole entry', 'document', true, undefined],
  ] as const)('advises to take the entry offline first only for %s', async (_what, kind, stateful, fix) => {
    const refusal = apiError(400, 'VALIDATION', 'server text', {
      reason: 'incomplete',
      fields: [{ field: 'slug', message: 'server text', reason: 'translationIncomplete', locale: 'de' }],
    })
    const { deps } = fakeDeps(kind === 'translation' ? [stored(40), refusal] : [refusal])
    const workflow = stateful ? { field: 'status', live: 'published', draft: 'draft' } : undefined

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      workflow,
      items: [row({ kind, locale: 'de' })],
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.lines).toEqual(['languageRefusal.incomplete:{"locales":"DE"}'])
    expect(outcome?.fix).toBe(fix)
  })

  it('names no empty field of a language that came back after the entry', async () => {
    const gaps = [
      { locale: 'de', paths: ['/title'], total: 1 },
      { locale: 'fr', paths: ['/title'], total: 1 },
    ]
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const live = row({
      fields: { title: 'Home', status: 'published' },
      translations: [
        { id: 'e2', locale: 'de' },
        { id: 'e3', locale: 'fr' },
      ],
    })
    const answers = [
      { ...stored(10), status: 'draft', _incomplete: { gaps } },
      { ...stored(20), status: 'draft' },
    ]
    const restored = async (last: unknown) => {
      const result = await runAction(restoreTrash, {
        deps: fakeDeps([...answers, last]).deps,
        collection: 'pages',
        agreed: CONFIRMED,
        workflow,
        items: [live],
        refresh: vi.fn(() => undefined),
      })
      return result.ok ? result.result?.outcomes[0] : undefined
    }

    const whole = await restored({ ...stored(30), status: 'draft' })
    expect(whole).toMatchObject({ offline: true, locales: ['en', 'de', 'fr'], draftCauses: ['translations'] })
    expect(whole?.gaps).toBeUndefined()
    expect((await restored(apiError(500, 'INTERNAL', 'boom')))?.gaps?.map((group) => group.locale)).toEqual(['fr'])
  })

  it('words a refused page tree like the editor does, without the server text or an English field name', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'VALIDATION', 'server text', {
        fields: [{ field: 'parent', message: 'server text only', reason: 'tooDeep', count: 2, maxDepth: 3 }],
      }),
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.message).toBe('trash.refusal.other')
    const lines = result.ok ? result.result?.outcomes[0]?.lines : undefined
    expect(lines).toEqual([
      `field.parent.reason.tooDeepMany:${JSON.stringify({ depth: `field.parent.reason.depthMany:${JSON.stringify({ depth: 3 })}`, count: 2, action: `trash.tree.changeParent:${JSON.stringify({ parent: 'trash.tree.parent' })}` })}`,
    ])
  })

  it('names the parent page of a trashed page by its title when the tree refuses it', async () => {
    const { deps, calls } = fakeDeps([
      apiError(400, 'VALIDATION', 'server text', {
        fields: [{ field: 'parent', message: 'server text only', reason: 'homeHasNoChildren' }],
      }),
      { id: 'p9', title: 'Über uns' },
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ fields: { parent: 'p9' } })],
      refresh: vi.fn(() => undefined),
    })

    expect(calls[1]?.route.path).toBe('/admin/pages/p9')
    expect(result.ok && result.result?.outcomes[0]?.lines).toEqual([
      `trash.tree.homeHasNoChildren:${JSON.stringify({ parent: `trash.tree.namedParent:${JSON.stringify({ title: 'Über uns' })}` })}`,
    ])
  })

  it('names a missing reference by its field only', async () => {
    const { deps } = fakeDeps([
      apiError(422, 'VALIDATION', 'missing', {
        refs: [
          { field: 'hero', to: 'media', id: '3f2a' },
          { field: 'hero', to: 'media', id: '9c1b' },
        ],
      }),
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ refusal: 'references', lines: ['Hero'] })
  })

  it('names a missing reference by the label of its field', async () => {
    const { deps } = fakeDeps([
      apiError(422, 'VALIDATION', 'missing', { refs: [{ field: 'hero', to: 'media', id: '3f2a' }] }),
    ])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { hero: { type: 'media', label: { en: 'Header image' } } },
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      fields,
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ lines: ['Header image'] })
  })

  it('keeps a translation in the trash when its write is refused, and reports it', async () => {
    const { deps } = fakeDeps([stored(10), apiError(404, 'NOT_FOUND', 'gone'), stored(30)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [
        row({
          translations: [
            { id: 'e2', locale: 'de' },
            { id: 'e3', locale: 'fr' },
          ],
        }),
      ],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({
      restored: true,
      locales: ['en', 'fr'],
      kept: [{ locale: 'de', refusal: 'gone' }],
    })
  })

  it('says what to do about a translation whose address another entry has taken', async () => {
    const details = {
      fields: [{ field: 'slug', message: 'raw', reason: 'taken', path: '/de/harbour', locale: 'de' }],
      conflicts: [{ path: '/de/harbour', locale: 'de', type: 'pages', id: 'barge', label: 'Barge' }],
    }
    const { deps } = fakeDeps([stored(10), apiError(409, 'CONFLICT', 'raw', details)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.kept).toMatchObject([
      {
        locale: 'de',
        refusal: 'path',
        path: '/de/harbour',
        lines: [],
        heldBy: { type: 'pages', id: 'barge', locales: ['de'] },
      },
    ])
  })

  it('leaves the entry that has the address of a translation out for a person who may not read it', async () => {
    const details = {
      fields: [{ field: 'slug', message: 'raw', reason: 'taken', path: '/de/harbour', locale: 'de' }],
      conflicts: [{ path: '/de/harbour', locale: 'de', type: 'secrets', id: 'plan', label: 'Launch plan' }],
    }
    const { deps } = fakeDeps([stored(10), apiError(409, 'CONFLICT', 'raw', details)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
      refresh: vi.fn(() => undefined),
    })

    const [kept] = (result.ok && result.result?.outcomes[0]?.kept) || []
    expect(kept).toMatchObject({ refusal: 'path', path: '/de/harbour' })
    expect(kept?.heldBy).toBeUndefined()
    expect(JSON.stringify(kept)).not.toContain('Launch plan')
  })

  it('keeps a sentence for each address where a translation meets several entries', async () => {
    const taken = ['/de/harbour', '/de/harbour/pier']
    const details = {
      fields: taken.map((path) => ({ field: 'slug', message: 'raw', reason: 'taken', path, locale: 'de' })),
      conflicts: taken.map((path, n) => ({ path, locale: 'de', type: 'pages', id: `barge-${n}`, label: `Barge ${n}` })),
    }
    const { deps } = fakeDeps([stored(10), apiError(409, 'CONFLICT', 'raw', details)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.kept).toMatchObject([
      {
        locale: 'de',
        refusal: 'other',
        lines: taken.map((path) => expect.stringContaining(path) as unknown),
        fix: 'trash.refusal.path.fix',
      },
    ])
  })

  it('names the entry of another collection that has the address of an entry', async () => {
    const details = {
      fields: [{ field: 'slug', message: 'raw', reason: 'taken', path: '/news/harbour', locale: 'en' }],
      conflicts: [{ path: '/news/harbour', locale: 'en', type: 'blog', id: 'post', label: 'Harbour news' }],
    }
    const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'raw', details)])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({
      refusal: 'path',
      path: '/news/harbour',
      heldBy: { type: 'blog', id: 'post', locale: 'en', locales: ['en'] },
    })
  })

  it('sends the confirmation with a document only when the person gave it', async () => {
    const { deps, calls } = fakeDeps([stored(10), stored(11)])

    await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ id: 'a' })],
      refresh: vi.fn(() => undefined),
    })
    await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      items: [row({ id: 'b' })],
      refresh: vi.fn(() => undefined),
    })

    expect(calls[0]?.query).toBeUndefined()
    expect(calls[1]?.query).toEqual({ confirmed: true })
  })

  it('names the fields and blocks an entry cannot come back with, a line per cause', async () => {
    const omit = [
      { field: 'body', path: '/body/0/props/text', reason: 'markup-too-deep' },
      { field: 'teaserLine', reason: 'no-field' },
      { field: 'size', reason: 'value-mismatch' },
      { field: 'note', reason: 'no-field' },
      { field: 'code', reason: 'later' },
    ]
    const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'cannot come back', { reason: 'markup-too-deep', omit })])
    const fields = boundaryCast<Record<string, SerializedField>>(
      { size: { type: 'number', label: 'Size of it' }, body: { type: 'blocks' } },
      'json',
    )
    const blockDefinitions = boundaryCast<SerializedBlock[]>(
      [{ name: 'text', label: 'Text', fields: { text: { type: 'text', label: 'Copy' } } }],
      'json',
    )

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      fields,
      blockDefinitions,
      items: [row({ fields: { title: 'Home', body: [{ id: 'b1', type: 'text', props: { text: 'x' } }] } })],
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome).toMatchObject({ restored: false, refusal: 'omit', omit })
    expect(outcome?.lines).toEqual([
      expect.stringMatching(/^trash\.omitted\.markup-too-deep.*Copy/),
      expect.stringMatching(/^trash\.omitted\.no-field.*Note, Teaser Line/),
      expect.stringMatching(/^trash\.omitted\.value-mismatch.*Size of it/),
      expect.stringMatching(/^trash\.omitted\.other.*Code/),
    ])
    expect(JSON.stringify(outcome?.lines)).not.toContain('/body')
  })

  it('names in a consent exactly the parts it was asked about, and none of them for the translations that follow', async () => {
    const { deps, calls } = fakeDeps([stored(10), stored(20), stored(30), stored(40)])
    const agreed = new Map([
      [
        'e1',
        {
          confirmed: true,
          omit: [
            { field: 'teaser', reason: 'no-field' as const },
            { field: 'body', path: '/body/0/props/text', reason: 'markup-too-deep' as const },
          ],
        },
      ],
      ['e3', { omit: [{ field: 'note', reason: 'no-field' as const }] }],
    ])

    await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed,
      items: [
        row({ translations: [{ id: 'e2', locale: 'de' }] }),
        row({ id: 'e3', kind: 'translation', locale: 'fr' }),
      ],
      refresh: vi.fn(() => undefined),
    })

    expect(calls.map((call) => call.query)).toEqual([
      { confirmed: true, omitFields: 'teaser,/body/0/props/text' },
      { confirmed: true, expectedUpdatedAt: 10 },
      { locale: 'fr' },
      { omitFields: 'note', expectedUpdatedAt: 30 },
    ])
  })

  it('reports the choices that came back as another one, of the entry and of its translations', async () => {
    const english = { locale: 'en', path: '/status', value: 'review', written: 'draft' }
    const german = { locale: 'de', path: '/tone', value: 'loud', written: 'calm' }
    const { deps } = fakeDeps([
      { ...stored(10), _replaced: [english] },
      { ...stored(20), _replaced: [german, 'odd'] },
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.replaced).toEqual([english, german])
  })

  it('reports a live entry the server wants confirmed', async () => {
    const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'live', { reason: 'confirm' })])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ restored: false, refusal: 'confirm' })
    expect(result.ok && result.result?.outcomes[0]?.draftCauses).toBeUndefined()
  })

  it('reads from the question which entry comes back as a draft and why', async () => {
    const gap = (locale: string) => ({ locale, paths: ['/title'], total: 1 })
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const asked = async (details: Record<string, unknown>) => {
      const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'live', { reason: 'confirm', ...details })])
      const result = await runAction(restoreTrash, {
        deps,
        collection: 'pages',
        workflow,
        items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
        refresh: vi.fn(() => undefined),
      })
      return result.ok ? result.result?.outcomes[0] : undefined
    }

    const later = await asked({ written: 'draft', gaps: [gap('de')] })
    expect(later?.draftCauses).toEqual(['translations'])
    expect(later?.gaps).toBeUndefined()
    const both = await asked({ written: 'draft', gaps: [gap('en'), gap('de')] })
    expect(both?.draftCauses).toEqual(['fields', 'translations'])
    expect(both?.gaps?.map((group) => group.locale)).toEqual(['en'])
    const hidden = await asked({ written: 'draft', gaps: [], total: 0 })
    expect(hidden?.draftCauses).toEqual(['hiddenFields'])
    expect(hidden?.gaps).toBeUndefined()
    const unstated = await asked({ gaps: [gap('en'), gap('de')] })
    expect(unstated?.draftCauses).toBeUndefined()
    expect(unstated?.gaps?.map((group) => group.locale)).toEqual(['en', 'de'])
  })

  it('marks an entry that was live and came back in another state, and one that came back live', async () => {
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const live = row({ id: 'a', fields: { title: 'A', status: 'published' } })
    const { deps } = fakeDeps([
      { id: 'd1', updatedAt: 10, status: 'draft' },
      { id: 'd1', updatedAt: 11, status: 'published' },
      { id: 'd1', updatedAt: 12, status: 'draft' },
    ])

    const demoted = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      workflow,
      items: [live],
      refresh: vi.fn(() => undefined),
    })
    const kept = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      workflow,
      items: [live],
      refresh: vi.fn(() => undefined),
    })
    const draft = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      workflow,
      items: [row({ id: 'b', fields: { title: 'B', status: 'draft' } })],
      refresh: vi.fn(() => undefined),
    })

    expect(demoted.ok && demoted.result?.outcomes[0]).toMatchObject({ offline: true, draftCauses: ['permission'] })
    expect(kept.ok && kept.result?.outcomes[0]).toMatchObject({ live: true })
    expect(kept.ok && kept.result?.outcomes[0]?.offline).toBeUndefined()
    expect(draft.ok && draft.result?.outcomes[0]?.offline).toBeUndefined()
    expect(draft.ok && draft.result?.outcomes[0]?.live).toBeUndefined()
  })

  it('says that a restored entry is offline for an empty field the account does not see, unless a translation filled it', async () => {
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const live = { fields: { title: 'A', status: 'published' } }
    const back = { id: 'd1', updatedAt: 10, status: 'draft', _incomplete: { gaps: [], total: 0 } }
    const { deps } = fakeDeps([back, back, { id: 'd1', updatedAt: 11, status: 'draft' }])
    const restored = async (item: ReturnType<typeof row>) => {
      const result = await runAction(restoreTrash, {
        deps,
        collection: 'pages',
        confirmed: true,
        workflow,
        items: [item],
        refresh: vi.fn(() => undefined),
      })
      return result.ok ? result.result?.outcomes[0] : undefined
    }

    expect((await restored(row(live)))?.draftCauses).toEqual(['hiddenFields'])
    expect((await restored(row({ ...live, translations: [{ id: 'e2', locale: 'de' }] })))?.draftCauses).toEqual([
      'translations',
    ])
  })

  it('marks a translation that was live and came back in another state', async () => {
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const { deps } = fakeDeps([stored(40), { id: 'd1', updatedAt: 50, status: 'draft' }])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      workflow,
      items: [row({ kind: 'translation', locale: 'de', fields: { title: 'A', status: 'published' } })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ offline: true, draftCauses: ['permission'] })
  })

  it('says that the entry of a translation is offline where that is why it came back offline', async () => {
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const { deps } = fakeDeps([
      { ...stored(40), status: 'draft' },
      { id: 'd1', updatedAt: 50, status: 'draft' },
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      workflow,
      items: [row({ kind: 'translation', locale: 'de', fields: { title: 'A', status: 'published' } })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]).toMatchObject({ offline: true, draftCauses: ['entry'] })
  })

  it('does not call an entry that was in review public when it comes back as a draft', async () => {
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const { deps } = fakeDeps([{ id: 'd1', updatedAt: 10, status: 'draft' }])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      agreed: CONFIRMED,
      workflow,
      items: [row({ fields: { title: 'A', status: 'review' } })],
      refresh: vi.fn(() => undefined),
    })

    expect(result.ok && result.result?.outcomes[0]?.restored).toBe(true)
    expect(result.ok && result.result?.outcomes[0]?.offline).toBeUndefined()
    expect(result.ok && result.result?.outcomes[0]?.live).toBeUndefined()
  })

  it('names the entry that holds a refused path, in the language of the row', async () => {
    const { deps, calls } = fakeDeps([
      apiError(409, 'CONFLICT', 'taken', { reason: 'path', path: '/about', holderId: 'h1' }),
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ locale: 'en' })],
      refresh: vi.fn(() => undefined),
    })

    expect(calls).toHaveLength(1)
    expect(result.ok && result.result?.outcomes[0]).toMatchObject({
      refusal: 'path',
      path: '/about',
      heldBy: { type: 'pages', id: 'h1', locale: 'en', locales: ['en'] },
    })
  })

  it('leaves the entry that holds a refused path out for a person who may not read the collection', async () => {
    const { deps } = fakeDeps([apiError(409, 'CONFLICT', 'taken', { reason: 'path', path: '/about', holderId: 'h1' })])
    const { capabilities } = deps
    const blind = {
      ...deps,
      capabilities: {
        ...capabilities,
        hasVerb: (...[name, verb]: Parameters<typeof capabilities.hasVerb>) =>
          verb !== 'readAny' && capabilities.hasVerb(name, verb),
      },
    }

    const result = await runAction(restoreTrash, {
      deps: blind,
      collection: 'pages',
      items: [row()],
      refresh: vi.fn(() => undefined),
    })

    const [outcome] = (result.ok && result.result?.outcomes) || []
    expect(outcome).toMatchObject({ refusal: 'path', path: '/about' })
    expect(outcome?.heldBy).toBeUndefined()
  })

  it('hands its report out before the reload', async () => {
    const { deps } = fakeDeps([stored(10)])
    const report = vi.fn()

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row()],
      report,
      refresh: () => Promise.reject(new Error('reload failed')),
    })

    expect(result.ok).toBe(false)
    expect(report).toHaveBeenCalledWith({ outcomes: [expect.objectContaining({ id: 'e1', restored: true })] })
  })
})

describe('purgeTrash', () => {
  it('sends the ids in blocks of 200 and adds up what was deleted', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `e${i}`)
    const { deps, calls } = fakeDeps([
      { ids: ids.slice(0, 200), skipped: [] },
      { ids: ['e200'], skipped: [] },
    ])
    const progress = vi.fn()

    const result = await runAction(purgeTrash, {
      deps,
      collection: 'pages',
      ids,
      refresh: vi.fn(() => undefined),
      onProgress: progress,
    })

    expect(calls.map((c) => c.route.path)).toEqual(['/admin/pages/trash/purge', '/admin/pages/trash/purge'])
    expect(calls[1]?.body).toEqual({ ids: ['e200'] })
    expect(progress.mock.calls).toEqual([
      [200, 201],
      [201, 201],
    ])
    expect(result.ok && result.result).toEqual({ purged: 201, skipped: 0, used: [], failure: null, cancelled: false })
  })

  it('sends with each block how many entries may lose what it deletes', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `e${i}`)
    const { deps, calls } = fakeDeps([
      { ids: [], skipped: [] },
      { ids: [], skipped: [] },
    ])

    await runAction(purgeTrash, {
      deps,
      collection: 'pages',
      ids,
      agreed: new Map([['e3', 4]]),
      refresh: vi.fn(() => undefined),
    })

    expect(calls.map((call) => call.body)).toEqual([
      { ids: ids.slice(0, 200), breakReferences: { e3: 4 } },
      { ids: ['e200'] },
    ])
  })

  it('stops at the first failing block and reports it', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `e${i}`)
    const { deps, calls } = fakeDeps([apiError(500, 'INTERNAL', 'boom')])

    const result = await runAction(purgeTrash, { deps, collection: 'pages', ids, refresh: vi.fn(() => undefined) })

    expect(calls).toHaveLength(1)
    expect(result.ok && result.result?.purged).toBe(0)
    expect(messageOf(result.ok ? (result.result?.failure ?? '') : '')).toBe(
      ledFailure('trash.purgeFailed', 'reason.serverError'),
    )
  })

  it('stops between blocks once the signal aborted', async () => {
    const controller = new AbortController()
    const ids = Array.from({ length: 450 }, (_, i) => `e${i}`)
    const { deps, calls } = fakeDeps([{ ids: ids.slice(0, 200), skipped: [] }])

    const result = await runAction(purgeTrash, {
      deps,
      collection: 'pages',
      ids,
      refresh: vi.fn(() => undefined),
      signal: controller.signal,
      onProgress: () => controller.abort(),
    })

    expect(calls).toHaveLength(1)
    expect(result.ok && result.result).toMatchObject({ purged: 200, cancelled: true })
  })
})

describe('emptyCollectionTrash', () => {
  it('empties the trash with one request and reports the count and the rows that stayed because they are in use', async () => {
    const { deps, calls } = fakeDeps([{ ids: ['a', 'b'], skipped: [{ id: 'c', reason: 'referenced', total: 2 }] }])

    const result = await runAction(emptyCollectionTrash, { deps, collection: 'pages', refresh: vi.fn(() => undefined) })

    expect(calls[0]?.route).toEqual({ method: 'POST', path: '/admin/pages/trash/empty' })
    expect(result.ok && result.result).toEqual({
      purged: 2,
      skipped: 1,
      used: [{ id: 'c', total: 2 }],
      failure: null,
      cancelled: false,
    })
  })
})

describe('restoreTrash with values no longer offered', () => {
  it('names each field once per language and lets the answer of a translation replace what the one of the entry said', async () => {
    const entry = {
      gaps: [
        { locale: 'en', paths: ['/tones/0', '/tones/2', '/blocks/0/props/tone'], total: 5 },
        { locale: 'de', paths: ['/tones/0'], total: 1 },
      ],
    }
    const translation = { gaps: [{ locale: 'de', paths: ['/blocks/1/props/tones/0'], total: 1 }] }
    const { deps } = fakeDeps([
      { ...stored(10), heading: 'en', _unoffered: entry },
      { ...stored(20), heading: 'de', _unoffered: translation },
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
      refresh: vi.fn(() => undefined),
    })

    const outcome = result.ok ? result.result?.outcomes[0] : undefined
    expect(outcome?.unoffered?.map(({ document, ...group }) => [group, document?.heading])).toEqual([
      [{ locale: 'en', paths: ['/tones', '/blocks/0/props/tone'], total: 4 }, 'en'],
      [{ locale: 'de', paths: ['/blocks/1/props/tones'], total: 1 }, 'de'],
    ])
    expect(outcome?.gaps).toBeUndefined()
  })

  it.each([undefined, null, 'x', { gaps: 'x' }, { gaps: [] }])(
    'takes an answer with %j for one without',
    async (_unoffered) => {
      const { deps } = fakeDeps([{ ...stored(10), _unoffered }])

      const result = await runAction(restoreTrash, {
        deps,
        collection: 'pages',
        items: [row()],
        refresh: vi.fn(() => undefined),
      })

      expect(result.ok && result.result?.outcomes[0]).not.toHaveProperty('unoffered')
    },
  )
})

describe('restoreTrash with empty required fields in several languages', () => {
  it('keeps the answered document of each language with its group', async () => {
    const gaps = [
      { locale: 'en', paths: ['/title'], total: 1 },
      { locale: 'de', paths: ['/title'], total: 1 },
    ]
    const { deps } = fakeDeps([
      { ...stored(10), heading: 'en', _incomplete: { gaps } },
      { ...stored(20), heading: 'de', _incomplete: { gaps } },
    ])

    const result = await runAction(restoreTrash, {
      deps,
      collection: 'pages',
      items: [row({ translations: [{ id: 'e2', locale: 'de' }] })],
      refresh: vi.fn(() => undefined),
    })

    const groups = result.ok ? result.result?.outcomes[0]?.gaps : undefined
    expect(groups?.map((group) => [group.locale, group.document?.heading])).toEqual([
      ['en', 'en'],
      ['de', 'de'],
    ])
  })
})
