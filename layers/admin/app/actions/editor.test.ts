import { describe, expect, it, vi } from 'vitest'
import type { ApiErrorDetails, Document, EventRelayStatus } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import type { BlockErrors } from '../composables/useEditFormValidation'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { BlockRow } from '../utils/block-tree'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import {
  copyTranslation,
  deleteRecord,
  deleteTranslation,
  discardRecord,
  duplicateRecord,
  leaveEditor,
  markTranslationCurrent,
  previewDeleteRecord,
  saveRecord,
  setStatus,
  switchSystemTab,
} from './editor'
import type { ActionDeps, EditFormPort } from './types'
import { rowProblems, type RowErrorMap } from '../utils/row-errors'
import type { RebasePlan, SaveConflict, StoredRecord } from '../utils/save-conflict'
import { noConflict } from './__fixtures__/conflict-port'
import { catalogEntry, catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { en } from '../i18n/en'
import {
  fakeDeps,
  fullAccessSchema,
  ledFailure,
  noAnswerFailure,
  noTrashCapabilities,
  referencedFailure,
  unansweredFetchError,
  askFailure,
  labelInWords,
  refusedFields,
  serverFailure,
  askFix,
} from './__fixtures__/fake-deps'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { fixOf, messageOf, plainText, technicalOf, type DisplayText } from '../utils/display-text'

type RelayEntry = EventRelayStatus['pipelines'][number]

function relayEntry(pipeline: string, status: RelayEntry['status']): RelayEntry {
  return {
    event: 'page.updated',
    pipeline,
    status,
    attempts: status === 'queued' ? 0 : 1,
    dead: false,
    error: status === 'error' ? 'boom' : null,
  }
}

const CODE_OF: Record<number, string> = {
  400: 'VALIDATION',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED',
  429: 'RATE_LIMITED',
  500: 'INTERNAL',
  503: 'TRANSIENT',
}

const apiError = (status: number, message: string, details?: ApiErrorDetails, step?: string) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: {
      error: message,
      code: CODE_OF[status] ?? 'INTERNAL',
      retryable: status === 429 || status === 503,
      ...(details ? { details } : {}),
      ...(step ? { step } : {}),
    },
  })

const pagesReferrers = { method: 'GET' as const, path: '/admin/references/to/pages/:id' }

interface FormState {
  formError: DisplayText
  formErrorTone: 'error' | 'warning'
  saving: boolean
  savingLog: boolean[]
  fieldErrors: Record<string, string>
  rowErrors: Record<string, RowErrorMap>
  blockErrors: unknown
  values: Record<string, unknown>
  applied: Document[]
  deliveryLoads: number
  tracked: Array<[number | null, boolean]>
  revealed: number
  cleared: number
  sessionExpired: boolean
}

const refusedRow = (pointer: string) => ({
  message: 'editor.notSaved editor.invalidFields_one',
  lines: [`${pointer}: validation.rowRefused`],
  fix: 'reason.details.editor',
  places: [{ label: pointer, pointer }],
  unworded: 'part',
})

function fakeForm(
  overrides: Partial<EditFormPort> = {},
  opts: { valid?: boolean; blockProblems?: number; blocks?: BlockRow[] } = {},
) {
  const state: FormState = {
    formError: '',
    formErrorTone: 'error',
    saving: false,
    savingLog: [],
    fieldErrors: {},
    rowErrors: {},
    blockErrors: null,
    values: { title: 'A', status: 'draft' },
    applied: [],
    deliveryLoads: 0,
    tracked: [],
    revealed: 0,
    cleared: 0,
    sessionExpired: false,
  }

  const form: EditFormPort = {
    collection: 'pages',
    id: 'p1',
    mode: 'multi',
    deliveryEnabled: true,
    hasDelivery: true,
    workflow: () => ({ field: 'status', live: 'published', draft: 'draft', done: 'finished' }),
    status: () => String(state.values.status ?? ''),
    saving: () => state.saving,
    blocksField: () => 'body',
    fieldKeys: () => ['title', 'slug', 'status', 'body'],
    dirtyKeys: () => ['title'],
    bodyFor: (keys) => Object.fromEntries(keys.map((k) => [k, state.values[k]])),
    blocks: () => opts.blocks ?? [],
    formError: () => state.formError,
    formErrorTone: () => state.formErrorTone,
    setField: (name, value) => {
      state.values[name] = value
    },
    clearErrors: () => {
      state.cleared++
      state.formError = ''
      state.sessionExpired = false
    },
    setFieldError: (name, message) => {
      state.fieldErrors[name] = message
    },
    setRowErrors: (field, errors) => {
      state.rowErrors[field] = errors
    },
    markedPlaces: () => [
      ...Array.from({ length: opts.blockProblems ?? 0 }, (_, at) => ({ label: `block ${at + 1}`, cause: 'refused' })),
      ...Object.entries(state.fieldErrors).map(([name, cause]) => ({
        label: labelInWords(name),
        pointer: `/${name}`,
        cause: String(cause),
      })),
      ...Object.entries(state.rowErrors)
        .flatMap(([name, rows]) => rowProblems(`/${name}`, rows))
        .map(({ pointer, cause }) => ({ label: pointer, pointer, cause })),
      ...(state.blockErrors instanceof Map
        ? [...boundaryCast<BlockErrors>(state.blockErrors, 'host')].flatMap(([id, marks]) =>
            marks.map(({ message }) => ({ label: id, cause: message })),
          )
        : []),
    ],
    setBlockErrors: (errors) => {
      state.blockErrors = errors
    },
    setFormError: (message, tone = 'error') => {
      state.formError = message
      state.formErrorTone = tone
    },
    setSessionExpired: (on) => {
      state.sessionExpired = on
    },
    sessionExpired: () => state.sessionExpired,
    setSaving: (on) => {
      state.saving = on
      state.savingLog.push(on)
    },
    validateAll: () => opts.valid !== false,
    validateBlocks: () => opts.blockProblems ?? 0,
    marksInput: () =>
      opts.valid === false ||
      (opts.blockProblems ?? 0) > 0 ||
      Object.keys(state.fieldErrors).length > 0 ||
      Object.keys(state.rowErrors).length > 0 ||
      (state.blockErrors instanceof Map && state.blockErrors.size > 0),
    applySaved: (record) => {
      state.applied.push(record)
    },
    loadDelivery: () => {
      state.deliveryLoads++
      return Promise.resolve()
    },
    snapshotDelivery: () => Promise.resolve(),
    trackDelivery: (savedAt, queued) => {
      state.tracked.push([savedAt, queued])
    },
    noteDeliveryToast: () => {},
    wasOnline: () => false,
    revealError: () => {
      state.revealed++
    },
    ...noConflict(2),
    ...overrides,
  }

  return { form, state }
}

const text: SerializedField = { type: 'text', required: false, unique: false }
const listOf = (fields: Record<string, SerializedField>): SerializedField => ({
  type: 'repeater',
  required: false,
  unique: false,
  options: { fields },
})
const withList = (
  name: string,
  fields: Record<string, SerializedField>,
): Pick<EditFormPort, 'fieldKeys' | 'gapSchema'> => ({
  fieldKeys: () => ['title', name],
  gapSchema: () => ({ fields: { title: text, [name]: listOf(fields) }, blocks: [] }),
})

const doc = (extra: Record<string, unknown> = {}): Document => ({ id: 'p1', createdAt: 1, updatedAt: 2, ...extra })

describe('saveRecord', () => {
  it('creates a new record and applies the response', async () => {
    const { deps, calls, toast } = fakeDeps([doc()])
    const { form, state } = fakeForm({ id: 'new' })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/pages' },
        body: { title: 'A', slug: undefined, status: 'draft', body: undefined },
        query: undefined,
      },
    ])
    expect(state.applied).toEqual([doc()])
    expect(toast.success).toHaveBeenCalledWith('toast.saved')
    expect(state.savingLog).toEqual([true, false])
  })

  it('says what was corrected in a new entry in the same toast, and in the form of a stored one', async () => {
    const answer = doc({
      _corrected: { corrections: [{ path: '/title', written: 'A', changes: ['edge-white-space'] }], total: 1 },
    })
    const sayCorrected = vi.fn()
    const { deps, toast } = fakeDeps([answer, answer])
    await runAction(saveRecord, { deps, form: fakeForm({ id: 'new', sayCorrected }).form })
    expect(sayCorrected).not.toHaveBeenCalled()
    expect(toast.success.mock.calls).toEqual([
      [
        {
          message: 'toast.saved. corrections.alongLead',
          lines: [expect.stringContaining('corrections.edgeWhiteSpace')],
        },
        0,
      ],
    ])

    await runAction(saveRecord, { deps, form: fakeForm({ sayCorrected }).form })
    expect(sayCorrected).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenLastCalledWith('toast.saved')
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('says in the form what was corrected in the order in which the form shows the fields', async () => {
    const at = (path: string) => ({ path, written: 'A', changes: ['edge-white-space'] })
    const { deps } = fakeDeps([doc({ _corrected: { corrections: [at('/body'), at('/title')], total: 2 } })])
    const sayCorrected = vi.fn<Required<EditFormPort>['sayCorrected']>()
    await runAction(saveRecord, {
      deps,
      form: fakeForm({
        sayCorrected,
        values: () => ({ title: 'A', body: 'A' }),
        gapSchema: () => ({ fields: { title: text, body: text }, blocks: [] }),
      }).form,
    })
    expect(sayCorrected.mock.calls[0]?.[0].notice).toMatchObject({
      places: [{ pointer: '/title' }, { pointer: '/body' }],
    })
  })

  it('raises no toast for a plain save when the editor shows the saved state itself', async () => {
    const { deps, toast } = fakeDeps([doc()])
    const { form } = fakeForm({ statusShown: true })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(true)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('patches only the dirty keys of an existing record', async () => {
    const { deps, calls } = fakeDeps([doc()])
    const { form } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(calls[0]).toMatchObject({ route: { method: 'PATCH', path: '/pages/p1' }, body: { title: 'A' } })
  })

  it('puts every field key in single mode', async () => {
    const { deps, calls } = fakeDeps([doc()])
    const { form } = fakeForm({
      collection: 'settings',
      mode: 'single',
      deliveryEnabled: false,
      fieldKeys: () => ['title'],
    })

    await runAction(saveRecord, { deps, form })

    expect(calls[0]).toMatchObject({ route: { method: 'PUT', path: '/settings' }, body: { title: 'A' } })
  })

  it('stops at a client validation failure without a request', async () => {
    const { deps, calls, toast } = fakeDeps([])
    const { form, state } = fakeForm({}, { valid: false })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
    expect(state.savingLog).toEqual([])
    expect(state.formError).toEqual(askFix('editor.fixPageFields'))
    expect(state.revealed).toBe(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('asks about stored content the written fields lose, and writes once that is confirmed', async () => {
    const { deps, calls } = fakeDeps([doc()])
    const asked: Array<{ publishing: boolean; saving: boolean }> = []
    const { form, state } = fakeForm({
      confirmRemoval: (publishing) => {
        asked.push({ publishing, saving: state.saving })
        return Promise.resolve(true)
      },
    })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(true)
    expect(asked).toEqual([{ publishing: false, saving: false }])
    expect(calls).toHaveLength(1)
  })

  it.each([
    ['a save', {}, {}, false],
    ['a save that a step publishes', {}, { publishing: true }, true],
    ['the save of a working copy that is applied', { writesCopy: () => true, applyingCopy: () => true }, {}, true],
  ])('says whether %s publishes', async (_name, overrides, input, publishing) => {
    const { deps } = fakeDeps([doc()])
    const confirmRemoval = vi.fn(() => Promise.resolve(false))
    await runAction(saveRecord, { deps, form: fakeForm({ ...overrides, confirmRemoval }).form, ...input })
    expect(confirmRemoval).toHaveBeenCalledExactlyOnceWith(publishing)
  })

  it.each([
    ['published', true],
    ['review', false],
  ])('says whether the status %s publishes', async (status, publishing) => {
    const { deps } = fakeDeps([doc()])
    const confirmRemoval = vi.fn(() => Promise.resolve(false))
    await runAction(setStatus, { deps, form: fakeForm({ confirmRemoval }).form, status, previousStatus: 'draft' })
    expect(confirmRemoval).toHaveBeenCalledExactlyOnceWith(publishing)
  })

  it('writes nothing and reports no failure when the stored content is to stay', async () => {
    const { deps, calls, toast } = fakeDeps([])
    const { form, state } = fakeForm({ confirmRemoval: () => Promise.resolve(false) })

    const result = await runAction(saveRecord, { deps, form })

    expect(result).toMatchObject({ ok: false, error: 'guard.removal', meta: { declined: true } })
    expect(calls).toEqual([])
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(state.formError).toBe('')
    expect(state.savingLog).not.toContain(true)
  })

  it('does not ask while a field is refused', async () => {
    const { deps } = fakeDeps([])
    const confirmRemoval = vi.fn(() => Promise.resolve(true))
    await runAction(saveRecord, { deps, form: fakeForm({ confirmRemoval }, { valid: false }).form })
    expect(confirmRemoval).not.toHaveBeenCalled()
  })

  it('refuses to save while a block has an empty required field, and leads to the block', async () => {
    const { deps, calls, toast } = fakeDeps([doc()])
    const { form, state } = fakeForm({}, { blockProblems: 2 })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(0)
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_other',
      lines: ['block 1: refused', 'block 2: refused'],
      places: [{ label: 'block 1' }, { label: 'block 2' }],
      fix: 'editor.invalidFields.fix',
    })
    expect(state.revealed).toBe(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('refuses to save while a block holds input it cannot turn into a value', async () => {
    const { deps, calls } = fakeDeps([doc()])
    const { form, state } = fakeForm({}, { blockProblems: 1 })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(0)
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_one',
      lines: ['block 1: refused'],
      places: [{ label: 'block 1' }],
      fix: 'editor.invalidFields.fix_one',
    })
  })

  it('says of a block whose type is gone that it has to go, also beside a field the form marks', async () => {
    const said = async (overrides: Partial<EditFormPort>) => {
      const { deps, calls, toast } = fakeDeps([doc()])
      const warning = vi.fn()
      await runAction(saveRecord, { deps: { ...deps, toast: { ...toast, warning } }, form: fakeForm(overrides).form })
      expect(calls).toHaveLength(0)
      return warning.mock.calls
    }
    const gone = {
      message: 'stray.type.refused:{"names":"editor.limit.fieldName:{\\"name\\":\\"Banner\\"}"}',
      fix: 'stray.type.refused.fix_one',
    }

    expect(await said({ goneBlocks: () => ['Banner'] })).toEqual([[gone]])
    expect(await said({ goneBlocks: () => ['Banner'], validateAll: () => false })).toEqual([[gone]])
  })

  it('leaves the word to the server when it refuses a change of the status alone, also beside a block whose type is gone', async () => {
    const { deps, calls, toast } = fakeDeps([apiError(503, 'storage unavailable')])
    const warning = vi.fn()

    await runAction(saveRecord, {
      deps: { ...deps, toast: { ...toast, warning } },
      form: fakeForm({ goneBlocks: () => ['Banner'], statusAlone: () => true }).form,
    })

    expect(calls).toHaveLength(1)
    expect(JSON.stringify([warning.mock.calls, toast.error.mock.calls])).not.toContain('stray.type.refused')
  })

  it('maps a 400 body error onto the blocks', async () => {
    const blocks: BlockRow[] = [{ id: 'b1', type: 'hero', props: { heading: '' } }]
    const { deps } = fakeDeps([
      apiError(
        400,
        'pages.body: /0/props/heading is required',
        { problems: [{ path: '/0/props/heading', message: 'is required' }] },
        'validate.check:pages.body',
      ),
    ])
    const { form, state } = fakeForm({}, { blocks })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect([...boundaryCast<Map<string, unknown[]>>(state.blockErrors, 'json').keys()]).toEqual(['b1'])
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_one',
      lines: ['b1: validation.required'],
      places: [{ label: 'b1' }],
      fix: 'editor.invalidFields.fix_one',
    })
  })

  it('raises no toast for a refusal the form marks at a block, and points a toast to the notice for one it cannot mark', async () => {
    const blocks: BlockRow[] = [{ id: 'b1', type: 'hero', props: { heading: '' } }]
    const marked = fakeDeps([
      apiError(
        400,
        'pages.body: /0/props/heading is required',
        { problems: [{ path: '/0/props/heading', message: 'is required' }] },
        'validate.check:pages.body',
      ),
    ])
    await runAction(saveRecord, { deps: marked.deps, form: fakeForm({}, { blocks }).form })
    expect(marked.toast.error).not.toHaveBeenCalled()

    const unmarked = fakeDeps([apiError(500, '')])
    const { form, state } = fakeForm()
    await runAction(saveRecord, { deps: unmarked.deps, form })
    expect(state.formError).not.toBe('')
    expect(unmarked.toast.error).toHaveBeenCalledWith('editor.notSavedSeeForm')
  })

  it('raises no toast beside the dialog of another account', async () => {
    const { deps, toast } = fakeDeps([new ApiError(400, 'account.write.changed', 'ACCOUNT_CHANGED')])
    const warning = vi.fn()
    deps.toast.warning = warning
    const { form, state } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(state.formError).not.toBe('')
    expect(warning).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows a request that is too large as a warning in the notice and in the toast', async () => {
    const tooLarge = fakeDeps([apiError(413, '')])
    const warning = vi.fn()
    tooLarge.deps.toast.warning = warning
    const { form, state } = fakeForm()
    await runAction(saveRecord, { deps: tooLarge.deps, form })
    expect(state.formErrorTone).toBe('warning')
    expect(warning).toHaveBeenCalledExactlyOnceWith('editor.notSavedSeeForm')
    expect(tooLarge.toast.error).not.toHaveBeenCalled()
  })

  it('maps a 400 row error onto the repeater field', async () => {
    const { deps } = fakeDeps([apiError(400, 'pages: Row 2: from is required')])
    const { form, state } = fakeForm({
      collection: 'pages',
      blocksField: () => '',
      ...withList('rules', { from: text }),
    })

    await runAction(saveRecord, { deps, form })

    expect(state.rowErrors).toEqual({ rules: { 1: 'validation.rowRefused' } })
    expect(state.formError).toEqual(refusedRow('/rules/1'))
  })

  it('names only the part of a row message that names no row', async () => {
    const { deps } = fakeDeps([apiError(400, 'pages: Row 2: from is required; the list is too long')])
    const { form, state } = fakeForm({
      collection: 'pages',
      blocksField: () => '',
      ...withList('rules', { from: text }),
    })

    await runAction(saveRecord, { deps, form })

    expect(state.rowErrors).toEqual({ rules: { 1: 'validation.rowRefused' } })
    expect(state.formError).toEqual(refusedRow('/rules/1'))
    expect(state.formErrorTone).toBe('error')
  })

  it('maps a generic 400 json-schema error onto the repeater field, nested arbitrarily deep', async () => {
    const { deps } = fakeDeps([
      apiError(
        400,
        'pages.blocks: /0/items/1/label must NOT have fewer than 1 characters',
        { problems: [{ path: '/0/items/1/label', message: 'must NOT have fewer than 1 characters' }] },
        'validate.check:pages.blocks',
      ),
    ])
    const { form, state } = fakeForm({
      collection: 'pages',
      blocksField: () => '',
      ...withList('blocks', { items: listOf({ label: text }) }),
    })

    await runAction(saveRecord, { deps, form })

    expect(state.rowErrors).toEqual({
      blocks: { 0: { fields: { items: { rows: { 1: { fields: { label: 'validation.required' } } } } } } },
    })
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_one',
      lines: ['/blocks/0/items/1/label: validation.required'],
      fix: 'editor.invalidFields.fix_one',
      places: [{ label: '/blocks/0/items/1/label', pointer: '/blocks/0/items/1/label' }],
    })
  })

  it('maps a 400 onto the field its details name, and the message goes to the form error', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'slug must be unique', { fields: [{ field: 'slug', message: 'slug must be unique' }] }),
    ])
    const { form, state } = fakeForm({ blocksField: () => '' })

    await runAction(saveRecord, { deps, form })

    expect(state.fieldErrors).toEqual({ slug: 'validation.refused' })
    expect(state.formError).toEqual({
      ...refusedFields({ slug: 'validation.refused' }, 'reason.details.editor'),
      unworded: 'part',
    })
  })

  it('falls back to the conflict and failure messages', async () => {
    const conflict = fakeDeps([apiError(409, '')])
    const conflictForm = fakeForm()
    await runAction(saveRecord, { deps: conflict.deps, form: conflictForm.form })
    expect(conflictForm.state.formError).toEqual({ message: 'editor.saveConflict', unworded: 'all' })

    const failure = fakeDeps([apiError(500, '')])
    const failureForm = fakeForm()
    await runAction(saveRecord, { deps: failure.deps, form: failureForm.form })
    expect(failureForm.state.formError).toEqual(serverFailure('editor.saveFailed'))
  })

  it('keeps the form error of a failed save, with its error id, in the form and only points the toast to it', async () => {
    const refusal = new ApiError(500, '', 'INTERNAL', false, undefined, undefined, undefined, {
      requestId: 'a1b2c3d4e5f6',
    })
    const { deps, toast } = fakeDeps([refusal])
    const { form, state } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(state.formError).toEqual({
      ...serverFailure('editor.saveFailed'),
      technical: [{ text: `error.idSegment:${JSON.stringify({ id: 'a1b2c3d4e5f6' })}`, errorId: 'a1b2c3d4e5f6' }],
    })
    expect(toast.error).toHaveBeenCalledWith('editor.notSavedSeeForm')
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('leaves an expired session to the editor that stayed open, with no toast of its own and an empty form error', async () => {
    const { deps, toast } = fakeDeps([apiError(401, 'not authenticated')])
    const { form, state } = fakeForm()

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(state.sessionExpired).toBe(true)
    expect(state.formError).toBe('')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('toasts only the expired session, without status or error id, when the expired session took the editor to the sign-in page', async () => {
    const { deps, toast } = fakeDeps([apiError(401, 'not authenticated')])
    const { form } = fakeForm({ sessionExpired: () => false })

    await runAction(saveRecord, { deps, form })

    expect(toast.error).toHaveBeenCalledWith('error.sessionExpiredShort')
  })

  it('passes the response through untouched', async () => {
    const { deps } = fakeDeps([doc({ title: 'A' })])
    const { form, state } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(state.applied).toEqual([doc({ title: 'A' })])
  })

  it('refreshes the publish status from the authoritative endpoint after a page save, before rebaselining', async () => {
    const order: string[] = []
    const { deps } = fakeDeps([doc({ _events: { status: 'done', pipelines: [] } })])
    const { form, state } = fakeForm({
      loadDelivery: () => {
        order.push('loadDelivery')
        return Promise.resolve()
      },
      applySaved: () => {
        order.push('applySaved')
      },
    })

    await runAction(saveRecord, { deps, form })

    expect(order).toEqual(['loadDelivery', 'applySaved'])
    expect(state.deliveryLoads).toBe(0)
  })

  it('does not refresh the publish status for a collection with no delivery pipelines', async () => {
    const { deps } = fakeDeps([doc()])
    const { form, state } = fakeForm({ deliveryEnabled: false })

    await runAction(saveRecord, { deps, form })

    expect(state.deliveryLoads).toBe(0)
  })

  it('never refreshes the publish status on the error path', async () => {
    const { deps } = fakeDeps([apiError(500, 'boom')])
    const { form, state } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(state.deliveryLoads).toBe(0)
    expect(state.applied).toEqual([])
    expect(state.savingLog).toEqual([true, false])
  })

  it('toasts a delivery failure, naming the Delivery tab: the answer alone never distinguishes a queue failure from a direct one', async () => {
    const { deps, toast } = fakeDeps([
      doc({
        _events: {
          status: 'error',
          pipelines: [
            {
              event: 'page.updated',
              pipeline: 'publishPage',
              status: 'error',
              attempts: 1,
              dead: false,
              error: 'boom',
            },
          ],
        },
      }),
    ])
    const { form } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.failed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      10_000,
    )
  })

  it('shows one info toast for a delivery the queue still owes, no success toast beside it, and follows the delivery', async () => {
    const { deps, toast } = fakeDeps([
      doc({ updatedAt: 42, _events: { status: 'pending', pipelines: [relayEntry('publishPage', 'pending')] } }),
    ])
    const { form, state } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info).toHaveBeenCalledWith('editorStatus.delivery.pending', 6000)
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(state.tracked).toEqual([[42, true]])
  })

  it('keeps the success toast and follows nothing when the delivery is done', async () => {
    const { deps, toast } = fakeDeps([
      doc({ _events: { status: 'done', pipelines: [relayEntry('publishPage', 'done')] } }),
    ])
    const { form, state } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.success).toHaveBeenCalledWith('toast.saved')
    expect(state.tracked).toEqual([[2, false]])
  })

  it('does not toast when the delivery status is done', async () => {
    const { deps, toast } = fakeDeps([
      doc({ _events: { status: 'done', pipelines: [relayEntry('publishPage', 'done')] } }),
    ])
    const { form } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.error).not.toHaveBeenCalled()
  })

  it("reports only the page's own publishing: marking the pages that show it, queued beside it, raises no toast", async () => {
    const { deps, toast } = fakeDeps([
      doc({
        _events: {
          status: 'pending',
          pipelines: [relayEntry('pageDependents', 'queued'), relayEntry('publishPage', 'done')],
        },
      }),
    ])
    const { form } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.info).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it("reports only the page's own publishing: a failed marking beside a published page raises no toast", async () => {
    const { deps, toast } = fakeDeps([
      doc({
        _events: {
          status: 'error',
          pipelines: [relayEntry('pageDependents', 'error'), relayEntry('publishPage', 'done')],
        },
      }),
    ])
    const { form } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.error).not.toHaveBeenCalled()
  })

  it("still toasts the page's own failed publishing beside a queued marking, naming the Delivery tab", async () => {
    const { deps, toast } = fakeDeps([
      doc({
        _events: {
          status: 'error',
          pipelines: [relayEntry('pageDependents', 'queued'), relayEntry('publishPage', 'error')],
        },
      }),
    ])
    const { form } = fakeForm()

    await runAction(saveRecord, { deps, form })

    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.failed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      10_000,
    )
  })

  it('does not toast for a collection with no delivery pipelines', async () => {
    const { deps, toast } = fakeDeps([
      doc({ _events: { status: 'error', pipelines: [relayEntry('publishPage', 'error')] } }),
    ])
    const { form } = fakeForm({ hasDelivery: false })

    await runAction(saveRecord, { deps, form })

    expect(toast.error).not.toHaveBeenCalled()
  })

  it('still toasts a delivery failure for a caller without the publish-status capability, since the toast only reads the save response', async () => {
    const { deps, toast } = fakeDeps([
      doc({ _events: { status: 'error', pipelines: [relayEntry('publishPage', 'error')] } }),
    ])
    const { form } = fakeForm({ deliveryEnabled: false, hasDelivery: true })

    await runAction(saveRecord, { deps, form })

    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.failed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      10_000,
    )
  })

  it('does not turn saving off again once something else already did', async () => {
    const { deps } = fakeDeps([doc()])
    const { form, state } = fakeForm({ saving: () => false })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(true)
    expect(state.savingLog).toEqual([true])
  })
})

describe('setStatus', () => {
  it('does nothing while saving, without a status field, or when already in that state', async () => {
    for (const overrides of [{ saving: () => true }, { workflow: () => undefined }, { status: () => 'published' }]) {
      const { deps, calls } = fakeDeps([doc()])
      const { form } = fakeForm(overrides)
      const result = await runAction(setStatus, { deps, form, status: 'published' })
      expect(result).toEqual({ ok: false, error: 'guard.status' })
      expect(calls).toEqual([])
    }
  })

  it('writes the new status before the request', async () => {
    const { deps, calls } = fakeDeps([doc()])
    const { form, state } = fakeForm({ dirtyKeys: () => ['status'] })

    const result = await runAction(setStatus, { deps, form, status: 'published' })

    expect(result.ok).toBe(true)
    expect(state.values.status).toBe('published')
    expect(calls[0]).toMatchObject({ route: { method: 'PATCH', path: '/pages/p1' }, body: { status: 'published' } })
  })

  it('shows the sign-in notice when the status change meets an expired session', async () => {
    const { deps, toast } = fakeDeps([apiError(401, 'not authenticated')])
    const { form, state } = fakeForm({ dirtyKeys: () => ['status'] })

    const result = await runAction(setStatus, { deps, form, status: 'published' })

    expect(result.ok).toBe(false)
    expect(state.sessionExpired).toBe(true)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('leaves a running save alone', async () => {
    const { deps } = fakeDeps([])
    const restored: unknown[] = []
    const { form, state } = fakeForm({
      saving: () => true,
      writeField: (name, value) => {
        restored.push([name, value])
      },
    })

    await runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' })

    expect(state.savingLog).toEqual([])
    expect(restored).toEqual([])
  })

  function restoringForm(overrides: Partial<EditFormPort> = {}, opts: Parameters<typeof fakeForm>[1] = {}) {
    const made = fakeForm({ dirtyKeys: () => ['status'], ...overrides }, opts)
    const written: unknown[] = []
    const setField = vi.fn(made.form.setField)
    made.form.setField = setField
    made.form.writeField = (name, value) => {
      written.push([name, value])
      made.state.values[name] = value
    }
    return { ...made, written, setField }
  }

  it('writes the status without an undo entry, so undo and redo cannot stage it again', async () => {
    const { deps } = fakeDeps([doc({ status: 'published' })])
    const { form, written, setField } = restoringForm()

    await runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' })

    expect(written).toEqual([['status', 'published']])
    expect(setField).not.toHaveBeenCalled()
  })

  it('puts the previous status back when the validation refuses the save, and says the entry is still not live', async () => {
    const { deps, calls } = fakeDeps([])
    const { form, state, written } = restoringForm({}, { valid: false })

    const result = await runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' })

    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
    expect(state.values.status).toBe('draft')
    expect(written).toEqual([
      ['status', 'published'],
      ['status', 'draft'],
    ])
    expect(state.formError).toMatchObject({
      message: 'editor.publishFailedLead editor.fixPageFields',
      fix: 'editor.fixPageFields.fix',
    })
  })

  it('puts the previous status back when the server refuses the write, and says the entry is still live', async () => {
    const { deps, calls } = fakeDeps([
      new ApiError(503, 'unavailable', 'TRANSIENT', true, undefined, undefined, undefined, {
        requestId: 'a1b2c3d4e5f6',
      }),
      doc(),
    ])
    const { form, state, written } = restoringForm()
    state.values.status = 'published'

    const result = await runAction(setStatus, { deps, form, status: 'draft', previousStatus: 'published' })

    expect(result.ok).toBe(false)
    expect(written).toEqual([
      ['status', 'draft'],
      ['status', 'published'],
    ])
    expect(state.values.status).toBe('published')
    expect(messageOf(state.formError)).toMatch(/^editor\.unpublishFailedLead /)
    expect(technicalOf(state.formError).find((part) => part.errorId)?.errorId).toBe('a1b2c3d4e5f6')
    expect(calls[0]).toMatchObject({ body: { status: 'draft' } })
  })

  it('leaves a failed status change to the form notice, without a toast that repeats or contradicts it', async () => {
    const { deps, toast } = fakeDeps([new ApiError(503, 'unavailable', 'TRANSIENT', true), doc()])
    const { form, state } = restoringForm()
    state.values.status = 'published'

    await runAction(setStatus, { deps, form, status: 'draft', previousStatus: 'published' })

    expect(messageOf(state.formError)).toMatch(/^editor\.unpublishFailedLead /)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('names a failed change between two states that are not live without saying it went live', async () => {
    const { deps } = fakeDeps([apiError(503, 'unavailable')])
    const { form, state } = restoringForm()

    await runAction(setStatus, { deps, form, status: 'finished', previousStatus: 'draft' })

    expect(messageOf(state.formError)).toMatch(/^editor\.statusFailedLead /)
  })

  it.each([
    ['published', 'draft', 'editor.publishFailedLead'],
    ['draft', 'published', 'editor.unpublishFailedLead'],
    ['finished', 'draft', 'editor.statusFailedLead'],
  ])(
    'says what failed and the cause after a server fault on the way from %s, without advice to repeat',
    async (status, previousStatus, lead) => {
      const { deps } = fakeDeps([
        new ApiError(500, 'boom', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
        doc(),
      ])
      const { form, state } = restoringForm()
      state.values.status = previousStatus

      await runAction(setStatus, { deps, form, status, previousStatus })

      const shown = messageOf(state.formError)
      expect(shown).toBe(`${lead} reason.serverError`)
    },
  )

  describe('refused at a marked place', () => {
    const refusals = [
      [
        'by the server',
        () =>
          fakeDeps([
            apiError(400, 'refused', { problems: [{ path: '/', message: 'required' }] }, 'validate.check:pages.title'),
            doc(),
          ]),
        {},
        'Title: validation.required',
      ],
      ['by the form', () => fakeDeps([]), { blockProblems: 1 }, 'block 1: refused'],
    ] as const

    it.each(refusals)(
      '%s says once that the entry was not published, before the places',
      async (_, answers, opts, line) => {
        const { deps } = answers()
        const { form, state } = restoringForm({}, opts)

        await runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' })

        expect(state.formError).toMatchObject({
          message: 'editor.notPublished editor.invalidFields_one',
          lines: [line],
        })
        expect(state.values.status).toBe('draft')
      },
    )

    it.each(refusals)('%s says once that the entry was not taken back', async (_, answers, opts, line) => {
      const { deps } = answers()
      const { form, state } = restoringForm({}, opts)
      state.values.status = 'published'

      await runAction(setStatus, { deps, form, status: 'draft', previousStatus: 'published' })

      expect(state.formError).toMatchObject({
        message: 'editor.unpublishFailedLead editor.invalidFields_one',
        lines: [line],
      })
    })
  })

  it('keeps the new status once the write is saved', async () => {
    const { deps } = fakeDeps([doc({ status: 'published' })])
    const { form, state, written } = restoringForm()

    const result = await runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' })

    expect(result.ok).toBe(true)
    expect(state.values.status).toBe('published')
    expect(written).toEqual([['status', 'published']])
  })
})

describe('discardRecord', () => {
  it('navigates once the discard is confirmed', async () => {
    const navigate = vi.fn(() => Promise.resolve(undefined))
    const result = await runAction(discardRecord, {
      t: (k: string) => k,
      confirm: () => Promise.resolve(true),
      navigate,
      to: '/admin/pages',
    })

    expect(result.ok).toBe(true)
    expect(navigate).toHaveBeenCalledWith({ kind: 'path', to: '/admin/pages' })
  })

  it('stays put when the discard is rejected', async () => {
    const navigate = vi.fn(() => Promise.resolve(undefined))
    const result = await runAction(discardRecord, {
      t: (k: string) => k,
      confirm: () => Promise.resolve(false),
      navigate,
      to: '/admin/pages',
    })

    expect(result).toEqual({ ok: false, error: 'guard.unsaved' })
    expect(navigate).not.toHaveBeenCalled()
  })
})

describe('leaveEditor', () => {
  it('bypasses the guard before navigating', async () => {
    const order: string[] = []
    const navigate = vi.fn(() => {
      order.push('navigate')
      return Promise.resolve(undefined)
    })
    await runAction(leaveEditor, {
      navigate,
      bypassGuard: () => {
        order.push('bypass')
      },
      to: '/admin/pages/p2',
    })

    expect(order).toEqual(['bypass', 'navigate'])
  })
})

describe('previewDeleteRecord', () => {
  it('checks the references of every id', async () => {
    const { deps, calls } = fakeDeps([
      {
        referrers: [{ type: 'pages', fields: ['body'], id: 'x' }],
        refusals: [{ reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }],
      },
    ])

    const result = await runAction(previewDeleteRecord, {
      deps,
      collection: 'pages',
      ids: ['p1'],
      capability: pagesReferrers,
    })

    expect(calls).toEqual([
      { route: { method: 'GET', path: '/admin/references/to/pages/p1' }, body: undefined, query: undefined },
    ])
    expect(result).toMatchObject({ ok: true, result: { checked: true, count: 1, blocked: [{ id: 'p1' }] } })
  })

  it('skips the lookup when the collection has no referrers route', async () => {
    const { deps, calls } = fakeDeps([])

    const result = await runAction(previewDeleteRecord, {
      deps,
      collection: 'pages',
      ids: ['p1'],
      capability: undefined,
    })

    expect(calls).toEqual([])
    expect(result).toMatchObject({ ok: true, result: { checked: false } })
  })

  it('asks the route of the one record what removing its translation would be refused for', async () => {
    const translation = {
      locale: 'en',
      refusals: [{ reason: 'live', step: 'workflow.guard', type: 'pages', locale: 'en', id: 'p1' }],
    }
    const { deps, calls } = fakeDeps([{ referrers: [], refusals: [], translation }])

    const result = await runAction(previewDeleteRecord, {
      deps,
      collection: 'pages',
      ids: ['p1'],
      capability: pagesReferrers,
      many: pagesReferrers,
      translationLocale: 'en',
    })

    expect(calls).toEqual([
      { route: { method: 'GET', path: '/admin/references/to/pages/p1' }, body: undefined, query: { locale: 'en' } },
    ])
    expect(result).toMatchObject({ ok: true, result: { translation: translation.refusals } })
  })

  it('knows nothing about the translation when the answer does not say, or says it of another language', async () => {
    for (const answer of [
      { referrers: [], refusals: [] },
      { referrers: [], refusals: [], translation: { locale: 'de', refusals: [] } },
    ]) {
      const { deps } = fakeDeps([answer])

      const result = await runAction(previewDeleteRecord, {
        deps,
        collection: 'pages',
        ids: ['p1'],
        capability: pagesReferrers,
        translationLocale: 'en',
      })

      expect(result.ok && result.result && 'translation' in result.result).toBe(false)
    }
  })

  it('discards the partial result on a 403', async () => {
    const { deps } = fakeDeps([apiError(403, 'forbidden')])

    const result = await runAction(previewDeleteRecord, {
      deps,
      collection: 'pages',
      ids: ['p1'],
      capability: pagesReferrers,
    })

    expect(result).toMatchObject({ ok: true, result: { checked: false, blocked: [], broken: [], unknown: [] } })
  })

  it('keeps what it already read when a lookup fails otherwise', async () => {
    const { deps, calls } = fakeDeps([
      {
        referrers: [{ type: 'pages', fields: ['body'], id: 'x' }],
        refusals: [{ reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }],
      },
      apiError(500, 'boom'),
    ])

    const result = await runAction(previewDeleteRecord, {
      deps,
      collection: 'pages',
      ids: ['a', 'b', 'c'],
      capability: pagesReferrers,
    })

    expect(calls).toHaveLength(2)
    expect(result).toMatchObject({ ok: true, result: { checked: false, count: 3, blocked: [{ id: 'a' }] } })
  })
})

describe('deleteRecord', () => {
  function deleteInput(deps: ActionDeps, ids: string[], confirmed = true) {
    let busy = false
    const ops = {
      setBusy: vi.fn((on: boolean) => {
        busy = on
      }),
      busy: () => busy,
      setError: vi.fn(),
    }
    const navigate = vi.fn(() => Promise.resolve(undefined))
    const bypassGuard = vi.fn()
    return {
      input: {
        deps,
        collection: 'pages',
        ids,
        expectedUpdatedAt: 7,
        confirmed,
        ops,
        navigate,
        bypassGuard,
        to: '/admin/pages',
      },
      ops,
      navigate,
      bypassGuard,
    }
  }

  it('does nothing when the dialog was not confirmed', async () => {
    const { deps, calls } = fakeDeps([])
    const { input, navigate } = deleteInput(deps, ['p1'], false)

    const result = await runAction(deleteRecord, input)

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
  })

  it('marks the operation as refused for an expired session and stays in the editor', async () => {
    const { deps } = fakeDeps([apiError(401, 'not authenticated')])
    const setSessionExpired = vi.fn()
    const { input, navigate } = deleteInput(deps, ['p1'])

    const result = await runAction(deleteRecord, { ...input, ops: { ...input.ops, setSessionExpired } })

    expect(result.ok).toBe(false)
    expect(setSessionExpired.mock.calls).toEqual([[false], [true]])
    expect(navigate).not.toHaveBeenCalled()
  })

  it('deletes no record whose version the account does not see, and says why', async () => {
    const { deps, calls } = fakeDeps([])
    const { input, ops, navigate } = deleteInput(deps, ['p1'])

    const result = await runAction(deleteRecord, { ...input, expectedUpdatedAt: null })

    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
    expect(JSON.stringify(ops.setError.mock.calls)).toContain('error.versionHidden.fix')
  })

  it('deletes, toasts and leaves the editor', async () => {
    const { deps, calls, toast } = fakeDeps([null])
    const { input, ops, navigate, bypassGuard } = deleteInput(deps, ['p1'])

    const result = await runAction(deleteRecord, input)

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'DELETE', path: '/pages/p1' }, body: undefined, query: { expectedUpdatedAt: 7 } },
    ])
    expect(bypassGuard).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith({ kind: 'path', to: '/admin/pages' })
    expect(toast.success).toHaveBeenCalledWith('toast.movedToTrash')
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('says deleted, not moved to the trash, where no trash catches the entry', async () => {
    const { deps, toast } = fakeDeps([null], noTrashCapabilities)
    const { input } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, input)

    expect(toast.success).toHaveBeenCalledWith('toast.deleted')
  })

  it('reports a lone failure inline and stays in the editor', async () => {
    const { deps, toast } = fakeDeps([apiError(409, 'pages/p1 is referenced by pages/p2 (body)')])
    const { input, ops, navigate } = deleteInput(deps, ['p1'])

    const result = await runAction(deleteRecord, input)

    expect(result).toEqual({ ok: false, error: 'pages/p1 is referenced by pages/p2 (body)' })
    const shown = askFailure('editor.deleteFailed:{"id":"p1"}')
    expect(toast.error).not.toHaveBeenCalled()
    expect(ops.setError).toHaveBeenCalledWith(shown)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('hands a refusal that names the referring records to the refused view, without an error text or a toast', async () => {
    const { deps, toast } = fakeDeps([
      apiError(409, 'pages/p1 is referenced by pages/p2 (body)', {
        referrers: [{ type: 'pages', id: 'p2', fields: ['body'] }],
      }),
    ])
    const { input, navigate } = deleteInput(deps, ['p1'])
    const onReferenced = vi.fn()

    await runAction(deleteRecord, { ...input, onReferenced })

    const referrers = [{ type: 'pages', id: 'p2', fields: ['body'] }]
    expect(onReferenced).toHaveBeenCalledWith('p1', referrers, { referrers })
    expect(toast.error).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('names the record by its title, never by its id, in the inline failure', async () => {
    const { deps, toast } = fakeDeps([apiError(403, 'forbidden')])
    const { input, ops } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, { ...input, names: () => 'Start' })

    expect(ops.setError).toHaveBeenCalledWith(
      ledFailure('editor.deleteFailed:{"id":"Start"}', 'error.status.403'),
      'warning',
    )
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('reads a record without a title as a nameless failure', async () => {
    const { deps } = fakeDeps([apiError(403, 'forbidden')])
    const { input, ops } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, { ...input, names: () => undefined })

    expect(ops.setError).toHaveBeenCalledWith(ledFailure('editor.deleteFailedUnnamed', 'error.status.403'), 'warning')
  })

  it('says inline that a lone delete without an answer did not reach the server, with its error id', async () => {
    const { deps } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { input, ops } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, input)

    expect(ops.setError).toHaveBeenCalledWith(noAnswerFailure('editor.deleteFailed:{"id":"p1"}', '0a0b0c0d0e0f'))
  })

  it('continues past a failed id when others succeed', async () => {
    const { deps, calls, toast } = fakeDeps([null, apiError(409, 'blocked'), null])
    const { input, navigate } = deleteInput(deps, ['a', 'b', 'c'])

    const result = await runAction(deleteRecord, input)

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(3)
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith(
      askFailure(expect.stringMatching(/^list\.deletePartial:\{"done":2,"total":3\} /)),
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalled()
  })

  it('toasts that a deleted, delivery-enabled record is still online when unpublishing failed', async () => {
    const { deps, toast } = fakeDeps([
      {
        _events: {
          status: 'error',
          pipelines: [
            {
              event: 'page.deleted',
              pipeline: 'unpublishPage',
              status: 'error',
              attempts: 1,
              dead: true,
              error: 'boom',
            },
          ],
        },
      },
    ])
    const { input } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, { ...input, hasDelivery: true, online: true })

    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.deleteFailed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      0,
    )
  })

  it('claims nothing about visitors when the deleted record had no public page', async () => {
    const { deps, toast } = fakeDeps([
      { _events: { status: 'error', pipelines: [relayEntry('unpublishPage', 'error')] } },
    ])
    const { input } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, { ...input, hasDelivery: true, online: false })

    expect(toast.error).toHaveBeenCalledWith(
      'editorStatus.delivery.deleteUpdateFailed' + 'editorStatus.delivery.retryDelivery:{"tab":"system.tabs.delivery"}',
      0,
    )
  })

  it('does not toast when only marking the pages that showed the deleted page failed', async () => {
    const { deps, toast } = fakeDeps([
      {
        _events: {
          status: 'error',
          pipelines: [relayEntry('pageDependents', 'error'), relayEntry('unpublishPage', 'done')],
        },
      },
    ])
    const { input } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, { ...input, hasDelivery: true })

    expect(toast.error).not.toHaveBeenCalledWith(expect.stringContaining('editorStatus.delivery.deleteFailed'))
  })

  it('does not toast a delivery failure for a collection with no delivery pipelines', async () => {
    const { deps, toast } = fakeDeps([
      { _events: { status: 'error', pipelines: [relayEntry('unpublishPage', 'error')] } },
    ])
    const { input } = deleteInput(deps, ['p1'])

    await runAction(deleteRecord, input)

    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('deleteTranslation', () => {
  function translationInput(deps: ActionDeps, confirmed = true) {
    let busy = false
    const ops = {
      setBusy: vi.fn((on: boolean) => {
        busy = on
      }),
      busy: () => busy,
      setError: vi.fn(),
    }
    const navigate = vi.fn(() => Promise.resolve(undefined))
    const bypassGuard = vi.fn()
    return {
      input: {
        deps,
        collection: 'pages',
        id: 'p1',
        locale: 'en',
        expectedUpdatedAt: 7,
        confirmed,
        ops,
        navigate,
        bypassGuard,
        to: '/admin/pages/p1?locale=de',
      },
      ops,
      navigate,
      bypassGuard,
    }
  }

  it('words the refusal for entries published below as a warning, without the server text or an error id', async () => {
    const message =
      'pages (de) is published below and would lose its path; give the page a slug in that locale or withdraw them first'
    const { deps, toast } = fakeDeps([
      apiError(400, message, {
        fields: [
          { field: 'slug', message, reason: 'publishedBelowLosePath', affected: [{ type: 'pages', locale: 'de' }] },
        ],
      }),
    ])
    const { input, ops } = translationInput(deps)

    await runAction(deleteTranslation, input)

    expect(ops.setError).toHaveBeenCalledWith(
      {
        message: `editor.translationDeleteBelow:${JSON.stringify({ locales: 'DE' })}`,
        fix: 'editor.translationDeleteBelow.fix',
      },
      'warning',
    )
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('does nothing when the dialog was not confirmed', async () => {
    const { deps, calls } = fakeDeps([])
    const { input, navigate } = translationInput(deps, false)

    const result = await runAction(deleteTranslation, input)

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
  })

  it('says translation deleted where no trash catches it', async () => {
    const { deps, toast } = fakeDeps([null], noTrashCapabilities)
    const { input } = translationInput(deps)

    await runAction(deleteTranslation, input)

    expect(toast.success).toHaveBeenCalledWith('toast.translationDeleted')
  })

  it('deletes the translation, toasts and navigates to the remaining locale', async () => {
    const { deps, calls, toast } = fakeDeps([null])
    const { input, ops, navigate, bypassGuard } = translationInput(deps)

    const result = await runAction(deleteTranslation, input)

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'DELETE', path: '/pages/p1/translations/en' },
        body: undefined,
        query: { expectedUpdatedAt: 7 },
      },
    ])
    expect(bypassGuard).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith({ kind: 'path', to: '/admin/pages/p1?locale=de' })
    expect(toast.success).toHaveBeenCalledWith('toast.translationMovedToTrash')
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('words a refusal the preview did not announce like the preview would, as a warning', async () => {
    const { deps, toast } = fakeDeps([
      apiError(409, 'the en translation is live; take it offline before removing it', { reason: 'live' }),
      apiError(400, 'x', { fields: [{ field: 'slug', message: 'server words', reason: 'taken' }] }),
    ])
    const first = translationInput(deps)
    await runAction(deleteTranslation, first.input)
    const second = translationInput(deps)
    await runAction(deleteTranslation, second.input)

    expect(first.ops.setError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: `translationRefusal.live:${JSON.stringify({ locale: 'EN', removed: 'EN' })}`,
        fix: `translationRefusal.live.fix:${JSON.stringify({ locale: 'EN', removed: 'EN' })}`,
      }),
      'warning',
    )
    expect(second.ops.setError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: `translationRefusal.taken:${JSON.stringify({ locale: 'EN', removed: 'EN' })}`,
        fix: `translationRefusal.taken.fix:${JSON.stringify({ locale: 'EN', removed: 'EN' })}`,
      }),
      'warning',
    )
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows what failed on a 409 and stays in the editor', async () => {
    const { deps, toast } = fakeDeps([apiError(409, 'en is the last translation – remove the document')])
    const { input, navigate } = translationInput(deps)

    const result = await runAction(deleteTranslation, input)

    expect(result).toEqual({ ok: false, error: 'en is the last translation – remove the document' })
    expect(toast.error).toHaveBeenCalledWith(askFailure('editor.translationDeleteFailed'))
    expect(navigate).not.toHaveBeenCalled()
  })
})

describe('markTranslationCurrent', () => {
  const state = {
    id: 'p1',
    source: 'de',
    sourceChangedAt: 5,
    locales: {
      de: { translated: true, changedAt: 5, basedOn: null, stale: false },
      en: { translated: true, changedAt: 2, basedOn: 5, stale: false },
    },
  }

  function input(deps: ActionDeps) {
    let busy = false
    const ops = {
      setBusy: vi.fn((on: boolean) => {
        busy = on
      }),
      busy: () => busy,
      setError: vi.fn(),
    }
    const onDone = vi.fn()
    const onStale = vi.fn()
    return {
      input: { deps, collection: 'pages', id: 'p1', locale: 'en', expectedUpdatedAt: 7, ops, onDone, onStale },
      ops,
      onDone,
      onStale,
    }
  }

  it('confirms the translation with the updatedAt the editor holds and hands over the new state', async () => {
    const { deps, calls, toast } = fakeDeps([state])
    const run = input(deps)

    const result = await runAction(markTranslationCurrent, run.input)

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/admin/translations/of/pages/p1/en/current' },
        body: undefined,
        query: { expectedUpdatedAt: 7 },
      },
    ])
    expect(run.onDone).toHaveBeenCalledWith(state)
    expect(toast.success).toHaveBeenCalledWith('toast.translationCurrent')
    expect(run.ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('says the entry changed elsewhere on a stale answer and asks the editor to look again', async () => {
    const { deps, toast } = fakeDeps([
      apiError(409, 'pages/p1 was changed since it was read', { reason: 'stale', updatedAt: 9 }),
    ])
    const run = input(deps)

    const result = await runAction(markTranslationCurrent, run.input)

    expect(result.ok).toBe(false)
    expect(run.ops.setError).toHaveBeenCalledWith('editor.translationCurrentStale', 'warning')
    expect(run.onStale).toHaveBeenCalled()
    expect(run.onDone).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('toasts what failed with the answer of the server and keeps the state', async () => {
    const { deps, toast } = fakeDeps([apiError(404, 'pages/p1 has no en translation')])
    const run = input(deps)

    const result = await runAction(markTranslationCurrent, run.input)

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalled()
    expect(run.onDone).not.toHaveBeenCalled()
  })
})

describe('copyTranslation', () => {
  const fields: Record<string, SerializedField> = {
    title: { type: 'text', required: true, unique: false, localized: true },
    slug: { type: 'slug', required: true, unique: true, localized: true },
    status: { type: 'choice', required: true, unique: false, localized: false },
  }

  it('does nothing when not confirmed', async () => {
    const { deps, calls } = fakeDeps([])
    const { form } = fakeForm()

    const result = await runAction(copyTranslation, {
      deps,
      form,
      fields,
      startPage: { field: 'slug', slug: 'home' },
      source: 'de',
      confirmed: false,
    })

    expect(result).toEqual({ ok: false, error: 'dialog.confirm' })
    expect(calls).toEqual([])
  })

  it('loads the source locale and writes its localized fields through setField', async () => {
    const { deps, calls, toast } = fakeDeps([{ title: 'Über uns', slug: 'about-us', status: 'published' }])
    const { form, state } = fakeForm()

    const result = await runAction(copyTranslation, {
      deps,
      form,
      fields,
      startPage: { field: 'slug', slug: 'home' },
      source: 'de',
      confirmed: true,
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      { route: { method: 'GET', path: '/admin/pages/p1' }, body: undefined, query: { locale: 'de' } },
    ])
    expect(state.values.title).toBe('Über uns')
    expect(state.values.slug).toBe('about-us')
    expect(state.values.status).toBe('draft')
    expect(toast.success).toHaveBeenCalledWith('toast.translationCopied:{"locale":"DE"}')
  })

  it('converts a home slug from wire format like a normal load does', async () => {
    const { deps } = fakeDeps([{ title: 'Start', slug: 'home', status: 'published' }])
    const { form, state } = fakeForm()

    await runAction(copyTranslation, {
      deps,
      form,
      fields,
      startPage: { field: 'slug', slug: 'home' },
      source: 'de',
      confirmed: true,
    })

    expect(state.values.slug).toBe('')
  })

  it('converts the configured home slug and keeps "home" as an ordinary slug', async () => {
    const start = fakeDeps([{ title: 'Start', slug: 'start', status: 'published' }])
    const first = fakeForm()
    await runAction(copyTranslation, {
      deps: start.deps,
      form: first.form,
      fields,
      startPage: { field: 'slug', slug: 'start' },
      source: 'de',
      confirmed: true,
    })
    expect(first.state.values.slug).toBe('')

    const home = fakeDeps([{ title: 'Heim', slug: 'home', status: 'published' }])
    const second = fakeForm()
    await runAction(copyTranslation, {
      deps: home.deps,
      form: second.form,
      fields,
      startPage: { field: 'slug', slug: 'start' },
      source: 'de',
      confirmed: true,
    })
    expect(second.state.values.slug).toBe('home')
  })

  it('toasts and fails when the source cannot be loaded', async () => {
    const { deps, toast } = fakeDeps([apiError(404, 'not found')])
    const { form } = fakeForm()

    const result = await runAction(copyTranslation, {
      deps,
      form,
      fields,
      startPage: { field: 'slug', slug: 'home' },
      source: 'de',
      confirmed: true,
    })

    expect(result).toEqual({ ok: false, error: 'not found' })
    expect(toast.error).toHaveBeenCalledWith(
      referencedFailure(ledFailure('localeBar.copyFailed:{"locale":"DE"}', 'error.status.404'), 404),
    )
  })

  it('names what failed when the source request got no answer', async () => {
    const { deps, toast } = fakeDeps([unansweredFetchError('0a0b0c0d0e0f')])
    const { form } = fakeForm()

    await runAction(copyTranslation, {
      deps,
      form,
      fields,
      startPage: { field: 'slug', slug: 'home' },
      source: 'de',
      confirmed: true,
    })

    expect(toast.error).toHaveBeenCalledWith(noAnswerFailure('localeBar.copyFailed:{"locale":"DE"}', '0a0b0c0d0e0f'), 0)
  })
})

describe('switchSystemTab', () => {
  const tabs = ['settings', 'users', 'delivery']

  function tabInput(tab: string, activeTab = 'settings', confirm = () => Promise.resolve(true)) {
    const navigate = vi.fn(() => Promise.resolve(undefined))
    const confirmSpy = vi.fn(confirm)
    return {
      input: { t: (k: string) => k, confirm: confirmSpy, navigate, tabs, activeTab, tab, query: { locale: 'de' } },
      navigate,
      confirmSpy,
    }
  }

  it('ignores an unknown tab id', async () => {
    const { input, navigate, confirmSpy } = tabInput('nope')
    const result = await runAction(switchSystemTab, input)

    expect(result).toEqual({ ok: false, error: 'guard.tab' })
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('ignores the active tab', async () => {
    const { input, navigate, confirmSpy } = tabInput('settings')
    await runAction(switchSystemTab, input)

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('stays on the tab when the discard is rejected', async () => {
    const { input, navigate } = tabInput('users', 'settings', () => Promise.resolve(false))
    const result = await runAction(switchSystemTab, input)

    expect(result).toEqual({ ok: false, error: 'guard.unsaved' })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('replaces the query when accepted', async () => {
    const { input, navigate } = tabInput('users')
    const result = await runAction(switchSystemTab, input)

    expect(result.ok).toBe(true)
    expect(navigate).toHaveBeenCalledWith({ kind: 'query', query: { locale: 'de', tab: 'users' } })
  })
})

describe('duplicateRecord', () => {
  const pages = fullAccessSchema.collections.find((collection) => collection.name === 'pages')!
  const conflict = (path: string) =>
    apiError(409, `${path} is taken`, { conflicts: [{ path, locale: 'de', type: 'pages', id: 'p9', label: 'Other' }] })
  const source = (extra: Record<string, unknown> = {}) => ({
    id: 'p1',
    slug: 'about',
    title: 'About us',
    status: 'published',
    body: [{ id: 'a', type: 'hero', props: {} }],
    _translations: { de: true, en: false },
    ...extra,
  })

  function duplicateInput(deps: ActionDeps, overrides: Record<string, unknown> = {}) {
    let busy = false
    const ops = {
      setBusy: vi.fn((on: boolean) => {
        busy = on
      }),
      busy: () => busy,
    }
    const navigate = vi.fn(() => Promise.resolve(undefined))
    const bypassGuard = vi.fn()
    const confirm = vi.fn(() => Promise.resolve(true))
    let n = 0
    const input = {
      deps,
      collection: 'pages',
      id: 'p1',
      locale: 'de',
      translatable: true,
      fields: pages.fields,
      workflow: pages.workflow,
      blocksEnabled: true,
      blocks: [{ name: 'hero', label: 'Hero', fields: {} }],
      fieldTypes: {},
      titleSuffix: '(copy)',
      genId: () => `new-${++n}`,
      confirm,
      ops,
      navigate,
      bypassGuard,
      to: (copyId: string) => `/admin/pages/${copyId}?locale=de`,
      ...overrides,
    }
    return { input, ops, navigate, bypassGuard, confirm }
  }

  it('reads the record in the current language, creates a draft copy under a numbered slug and opens it', async () => {
    const { deps, calls, toast } = fakeDeps([source(), { id: 'p2' }])
    const { input, ops, navigate, bypassGuard } = duplicateInput(deps)

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(true)
    expect(calls[0]).toEqual({
      route: { method: 'GET', path: '/admin/pages/p1' },
      body: undefined,
      query: { locale: 'de' },
    })
    expect(calls[1]!.route).toEqual({ method: 'POST', path: '/pages' })
    expect(calls[1]!.body).toMatchObject({
      locale: 'de',
      slug: 'about-2',
      title: 'About us (copy)',
      status: 'draft',
      body: [{ id: 'new-1', type: 'hero', props: {} }],
    })
    expect(calls).toHaveLength(2)
    expect(bypassGuard).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith({ kind: 'path', to: '/admin/pages/p2?locale=de' })
    expect(toast.success).toHaveBeenCalledWith('toast.duplicated')
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('says what was corrected in the copy in the same toast', async () => {
    const { deps, toast } = fakeDeps([
      source(),
      {
        id: 'p2',
        _corrected: { corrections: [{ path: '/title', written: 'A', changes: ['edge-white-space'] }], total: 1 },
      },
    ])
    await runAction(duplicateRecord, duplicateInput(deps).input)

    expect(toast.success.mock.calls).toEqual([
      [
        {
          message: 'toast.duplicated. corrections.alongLead',
          lines: [expect.stringContaining('corrections.edgeWhiteSpace')],
        },
        0,
      ],
    ])
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('tries the next number while the server reports a path conflict', async () => {
    const { deps, calls } = fakeDeps([source(), conflict('/about-2'), conflict('/about-3'), { id: 'p2' }])
    const { input, navigate } = duplicateInput(deps)

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(true)
    expect(calls.slice(1).map((call) => boundaryCast<Record<string, unknown>>(call.body, 'json').slug)).toEqual([
      'about-2',
      'about-3',
      'about-4',
    ])
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it('gives up after twenty numbers, says that no path was free and creates nothing', async () => {
    const { deps, calls, toast } = fakeDeps([
      source(),
      ...Array.from({ length: 20 }, (_, i) => conflict(`/about-${i + 2}`)),
    ])
    const { input, navigate, ops } = duplicateInput(deps)

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(21)
    expect(toast.info).toHaveBeenCalledWith(askFix('duplicate.slugTaken'))
    expect(toast.error).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(ops.setBusy.mock.calls).toEqual([[true], [false]])
  })

  it('does not retry a refusal that is not a path conflict, and names the field instead of the server text', async () => {
    const validation = apiError(400, 'pages: /title must be unique', {
      fields: [{ field: 'title', message: 'must be unique' }],
    })
    const { deps, calls, toast } = fakeDeps([source(), validation])
    const { input, navigate } = duplicateInput(deps)

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(2)
    expect(toast.error).toHaveBeenCalledWith('duplicate.fieldInvalid:{"field":"Title"}')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('leaves a reference to a deleted entry out of the copy, keeps the number of its slug and says which field is empty', async () => {
    const details = { refs: [{ field: 'office', to: 'offices', id: 'o1' }] }
    const missing = Object.assign(apiError(400, 'refused', details), {
      data: { error: 'refused', code: 'DANGLING_REF', retryable: false, details },
    })
    const { deps, calls, toast } = fakeDeps([source({ office: 'o1' }), conflict('/about-2'), missing, { id: 'p2' }])
    const { input } = duplicateInput(deps, {
      fields: {
        ...pages.fields,
        office: {
          type: 'relation',
          label: 'Office',
          required: false,
          unique: false,
          single: true,
          relation: { collection: 'offices', many: false },
        },
      },
    })

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(true)
    expect(
      calls
        .slice(1)
        .map((call) => boundaryCast<Record<string, unknown>>(call.body, 'json'))
        .map(({ slug, office }) => [slug, office]),
    ).toEqual([
      ['about-2', 'o1'],
      ['about-3', 'o1'],
      ['about-3', null],
    ])
    expect(JSON.stringify([toast.info.mock.calls, toast.success.mock.calls])).toContain('duplicate.leftOut')
    expect(JSON.stringify([toast.info.mock.calls, toast.success.mock.calls])).toContain('field.relation.missing')
  })

  it('names the field and the file type the server refused for a copy', async () => {
    const details = {
      refs: [{ field: 'title', to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] }],
    }
    const refused = Object.assign(apiError(400, 'refused', details), {
      data: { error: 'refused', code: 'MEDIA_TYPE_NOT_ACCEPTED', retryable: false, details },
    })
    const { deps, toast } = fakeDeps([source(), refused])
    const { input } = duplicateInput(deps)

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('duplicate.fieldInvalid:{"field":"Title"}'))
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('field.media.typeNotAccepted'))
  })

  it('keeps the support reference of an unexpected failure but not the server text', async () => {
    const { deps, toast } = fakeDeps([source(), apiError(500, 'ENOENT: no such file /data/x')])
    const { input } = duplicateInput(deps)

    await runAction(duplicateRecord, input)

    expect(toast.error).toHaveBeenCalledWith(serverFailure('duplicate.failed'))
    expect(JSON.stringify(toast.error.mock.calls)).not.toContain('ENOENT')
  })

  it('keeps pipeline, step and error id of a create that ran out of time on the technical line of its toast', async () => {
    const timedOut = new ApiError(
      503,
      'atomic scope timed out',
      'TRANSIENT',
      true,
      undefined,
      'content.create:pages',
      { reason: 'scope-timeout', pipeline: 'createPage' },
      { requestId: 'a1b2c3d4e5f6' },
    )
    const { deps, toast } = fakeDeps([source(), timedOut])
    const { input } = duplicateInput(deps)

    await runAction(duplicateRecord, input)

    expect(toast.error).toHaveBeenCalledWith(
      expect.objectContaining({
        technical: [
          { text: 'error.scopeTimeoutPipeline:{"pipeline":"createPage"}' },
          { text: 'error.scopeTimeoutStep:{"step":"content.create:pages"}' },
          { text: 'error.idSegment:{"id":"a1b2c3d4e5f6"}', errorId: 'a1b2c3d4e5f6' },
        ],
      }),
      expect.any(Number),
    )
  })

  it('says that the copy may exist when the answer to the create request is lost', async () => {
    const { deps, toast } = fakeDeps([
      source(),
      Object.assign(new Error('fetch failed'), { options: { method: 'POST' } }),
    ])
    const { input } = duplicateInput(deps)

    await runAction(duplicateRecord, input)

    expect(plainText(boundaryCast<DisplayText>(toast.error.mock.calls[0]?.[0], 'host'))).toContain('outcome.duplicate')
  })

  it('leaves out what the website no longer knows and names it in its success toast', async () => {
    const { deps, calls, toast } = fakeDeps([
      source({
        body: [
          { id: 'a', type: 'hero', props: { old: 'Late' } },
          { id: 'b', type: 'teaser', props: { text: 'x' } },
        ],
      }),
      { id: 'p2' },
    ])
    const { input } = duplicateInput(deps)

    await runAction(duplicateRecord, input)

    expect(calls[1]!.body).toMatchObject({ body: [{ id: 'new-1', type: 'hero', props: {} }] })
    expect(toast.info).toHaveBeenCalledExactlyOnceWith(
      {
        message: 'toast.duplicated. duplicate.leftOut',
        lines: [expect.stringMatching(/stray\.text.*Late/), expect.stringMatching(/teaser/i)],
      },
      0,
    )
  })

  it('names the unique fields the copy leaves empty in its success toast', async () => {
    const withUnique = {
      ...pages.fields,
      code: { type: 'text', required: false, unique: true, localized: false, label: 'Code' },
    }
    const { deps, toast } = fakeDeps([source({ code: 'A-1' }), { id: 'p2' }])
    const { input } = duplicateInput(deps, { fields: withUnique })

    await runAction(duplicateRecord, input)

    expect(toast.info).toHaveBeenCalledWith('toast.duplicatedWithout:{"fields":"Code"}')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('says that a copy made by an account that sees the record in part lacks the rest', async () => {
    const { deps, toast } = fakeDeps([source(), { id: 'p2' }])
    const { input } = duplicateInput(deps)

    await runAction(duplicateRecord, { ...input, partial: true })

    expect(toast.info).toHaveBeenCalledWith('toast.duplicatedPartial')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('says that the record is gone as a plain warning without status code or error id, and tells the caller', async () => {
    const { deps, calls, toast } = fakeDeps([apiError(404, 'pages/p1 not found')])
    const warning = vi.fn()
    deps.toast.warning = warning
    const onGone = vi.fn()
    const { input, navigate } = duplicateInput(deps, { onGone })

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(warning).toHaveBeenCalledExactlyOnceWith('duplicate.gone')
    expect(toast.info).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(onGone).toHaveBeenCalledTimes(1)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('shows a refused permission as its sentence alone, without status code or error id', async () => {
    const { deps, calls, toast } = fakeDeps([apiError(403, 'no permission')])
    const warning = vi.fn()
    deps.toast.warning = warning
    const onGone = vi.fn()
    const { input } = duplicateInput(deps, { onGone })

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(warning).toHaveBeenCalledExactlyOnceWith('duplicate.forbidden')
    expect(toast.error).not.toHaveBeenCalled()
    expect(onGone).not.toHaveBeenCalled()
  })

  it('creates nothing for a language the record has no translation in', async () => {
    const { deps, calls, toast } = fakeDeps([source()])
    const { input, navigate } = duplicateInput(deps, { locale: 'en' })

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(toast.info).toHaveBeenCalledWith({
      message: 'duplicate.untranslated:{"locale":"EN"}',
      fix: 'duplicate.untranslated.fix',
    })
    expect(toast.error).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('asks before anything is read and stops without a request when the editor holds unsaved edits and the answer is no', async () => {
    const { deps, calls } = fakeDeps([source(), { id: 'p2' }])
    const { input, navigate, bypassGuard, ops } = duplicateInput(deps, { confirm: vi.fn(() => Promise.resolve(false)) })

    const result = await runAction(duplicateRecord, input)

    expect(result).toEqual({ ok: false, error: 'guard.unsaved' })
    expect(input.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'ask.duplicate.title' }))
    expect(calls).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
    expect(bypassGuard).not.toHaveBeenCalled()
    expect(ops.setBusy).not.toHaveBeenCalledWith(true)
  })

  it('lets the editor leave without its own question once the copy exists, not before', async () => {
    const { deps } = fakeDeps([source(), conflict('/about-2'), { id: 'p2' }])
    const order: string[] = []
    const { input } = duplicateInput(deps, {
      bypassGuard: () => order.push('bypass'),
      navigate: () => {
        order.push('navigate')
        return Promise.resolve(undefined)
      },
    })
    const api = deps.api
    deps.api = (route, options) => {
      order.push(route.method)
      return api(route, options)
    }

    await runAction(duplicateRecord, input)

    expect(order).toEqual(['GET', 'POST', 'POST', 'bypass', 'navigate'])
  })

  it('creates a copy without a slug number for a collection without slugs, in one request', async () => {
    const { deps, calls } = fakeDeps([{ id: 'w1', title: 'Widget' }, { id: 'w2' }])
    const { input } = duplicateInput(deps, {
      fields: { title: pages.fields.title },
      workflow: undefined,
      blocksEnabled: false,
      translatable: false,
    })

    const result = await runAction(duplicateRecord, input)

    expect(result.ok).toBe(true)
    expect(calls[0]!.query).toBeUndefined()
    expect(calls[1]!.body).toEqual({ title: 'Widget (copy)' })
  })
})

describe('saving a record changed or deleted meanwhile', () => {
  const stale = (updatedAt: number | null) =>
    apiError(409, 'pages/p1 was changed since it was read', {
      reason: 'stale',
      ...(updatedAt === null ? {} : { updatedAt }),
    })
  const stored = (updatedAt: number): StoredRecord & { updatedAt: number } => ({
    row: doc({ updatedAt, title: 'Theirs' }),
    values: { title: 'Theirs' },
    updatedAt,
  })

  function conflictForm(plan: RebasePlan, reads: Array<StoredRecord | null> = [stored(9)]) {
    let token: number | null = 2
    const shown: SaveConflict[] = []
    const rebased: Array<{ updatedAt: number | null; keep: Record<string, unknown> }> = []
    const { form, state } = fakeForm({
      expectedUpdatedAt: () => token,
      readStored: () => Promise.resolve(reads.shift() ?? null),
      rebasePlan: () => plan,
      rebaseOnto: (record, keep) => {
        token = record.updatedAt
        rebased.push({ updatedAt: record.updatedAt, keep })
      },
      showConflict: (conflict) => {
        shown.push(conflict)
      },
    })
    return { form, state, shown, rebased }
  }

  it("sends the record's updatedAt with a patch and a put, none with a create, and 0 for a single type never stored", async () => {
    const patch = fakeDeps([doc()])
    await runAction(saveRecord, { deps: patch.deps, form: fakeForm().form })
    expect(patch.calls[0]?.query).toEqual({ expectedUpdatedAt: 2 })

    const put = fakeDeps([doc()])
    await runAction(saveRecord, {
      deps: put.deps,
      form: fakeForm({ collection: 'settings', mode: 'single', deliveryEnabled: false, fieldKeys: () => ['title'] })
        .form,
    })
    expect(put.calls[0]).toMatchObject({ route: { method: 'PUT' }, query: { expectedUpdatedAt: 2 } })

    const create = fakeDeps([doc()])
    await runAction(saveRecord, { deps: create.deps, form: fakeForm({ id: 'new' }).form })
    expect(create.calls[0]?.query).toBeUndefined()

    const fresh = fakeDeps([doc()])
    await runAction(saveRecord, {
      deps: fresh.deps,
      form: fakeForm({
        collection: 'settings',
        mode: 'single',
        deliveryEnabled: false,
        fieldKeys: () => ['title'],
        expectedUpdatedAt: () => null,
      }).form,
    })
    expect(fresh.calls[0]?.query).toEqual({ expectedUpdatedAt: 0 })
  })

  it.each(['multi', 'single'] as const)(
    'sends no save of a %s record whose version the account does not see, and says why instead of calling it deleted',
    async (mode) => {
      const { deps, calls } = fakeDeps([])
      const showConflict = vi.fn()
      const { form, state } = fakeForm({
        mode,
        ...(mode === 'single' ? { collection: 'settings' } : {}),
        expectedUpdatedAt: () => null,
        versionHidden: () => true,
        showConflict,
      })

      const result = await runAction(saveRecord, { deps, form })

      expect(result.ok).toBe(false)
      expect(calls).toEqual([])
      expect(showConflict).not.toHaveBeenCalled()
      expect(state.formError).toEqual({
        message: 'error.detail:{"lead":"editor.notSaved","detail":"error.versionHidden"}',
        fix: 'error.versionHidden.fix',
      })
    },
  )

  it.each(['kept-required', 'kept-invalid', 'kept-undeclared', 'kept-field'])(
    'says as a warning that nothing was saved, and what helps, where the account may not change what is refused (%s)',
    async (reason) => {
      const { deps } = fakeDeps([apiError(400, 'pages: refused', { reason })])
      const { form, state } = fakeForm()
      await runAction(saveRecord, { deps: { ...deps, t: catalogTranslate('en') }, form })
      expect(state.formError).toEqual({
        message: `${en['editor.notSaved']} ${catalogEntry('en', `reason.kept.${reason}`)}`,
        fix: catalogEntry('en', `reason.kept.${reason}.fix`),
      })
      expect(state.formErrorTone).toBe('warning')
    },
  )

  it('marks the field the account may not change and names it above the form', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'pages: refused', {
        reason: 'kept-field',
        fields: [{ field: 'slug', message: 'must not be changed by this account' }],
      }),
    ])
    const { form, state } = fakeForm()
    await runAction(saveRecord, { deps: { ...deps, t: catalogTranslate('en') }, form })
    expect(state.fieldErrors).toEqual({ slug: `${en['validation.kept']}\nFix: ${en['validation.kept.fix']}` })
    expect(messageOf(state.formError)).toBe(`${en['editor.notSaved']} ${en['editor.lockedFields_one']}`)
    expect(fixOf(state.formError)).toBe(en['validation.kept.fix'])
    expect(state.formErrorTone).toBe('warning')
  })

  it('says it above the form alone for a field the form does not show', async () => {
    const { deps } = fakeDeps([
      apiError(400, 'pages: refused', {
        reason: 'kept-field',
        fields: [{ field: 'accent', message: 'must not be changed by this account' }],
      }),
    ])
    const { form, state } = fakeForm()
    await runAction(saveRecord, { deps: { ...deps, t: catalogTranslate('en') }, form })
    expect(state.fieldErrors).toEqual({})
    expect(state.formError).toEqual({
      message: `${en['editor.notSaved']} ${en['reason.kept.kept-field']}`,
      fix: en['reason.kept.kept-field.fix'],
    })
    expect(state.formErrorTone).toBe('warning')
  })

  it('creates a record although the account sees no version', async () => {
    const { deps, calls } = fakeDeps([doc()])
    await runAction(saveRecord, {
      deps,
      form: fakeForm({ id: 'new', expectedUpdatedAt: () => null, versionHidden: () => true }).form,
    })
    expect(calls).toHaveLength(1)
  })

  it('says plainly saved when what is stored is what the form itself sent without getting an answer', async () => {
    const { deps, toast } = fakeDeps([stale(9), doc({ updatedAt: 10 })])
    const { form } = conflictForm({ kind: 'merge', keep: {}, own: true })

    await runAction(saveRecord, { deps, form })

    expect(toast.success).toHaveBeenCalledWith('toast.saved')
    expect(toast.success).not.toHaveBeenCalledWith('toast.savedMerged')
  })

  it('has the form remember what it sent when a write gets no answer', async () => {
    const { deps } = fakeDeps([
      new ApiError(0, 'no answer', 'INTERNAL', false, undefined, undefined, undefined, { reached: false, write: true }),
    ])
    const noteUnanswered = vi.fn()
    const { form } = fakeForm({ noteUnanswered })

    await runAction(saveRecord, { deps, form })

    expect(noteUnanswered).toHaveBeenCalledOnce()
  })

  it('carries the own edits over onto the stored record and saves again with its updatedAt when no field overlaps', async () => {
    const { deps, calls, toast } = fakeDeps([stale(9), doc({ updatedAt: 10 })])
    const { form, state, shown, rebased } = conflictForm({ kind: 'merge', keep: { title: 'A' } })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(true)
    expect(rebased).toEqual([{ updatedAt: 9, keep: { title: 'A' } }])
    expect(calls.map((call) => call.query)).toEqual([{ expectedUpdatedAt: 2 }, { expectedUpdatedAt: 9 }])
    expect(shown).toEqual([])
    expect(state.applied).toEqual([doc({ updatedAt: 10 })])
    expect(toast.success).toHaveBeenCalledWith('toast.savedMerged')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['multi', { mode: 'multi' }],
    ['single', { mode: 'single', collection: 'settings', deliveryEnabled: false }],
  ] as const)(
    'asks again about what goes once the edits lie on the change of another person (%s), and sends nothing on a no',
    async (_mode, kind) => {
      const { deps, calls, toast } = fakeDeps([stale(9)])
      const { form, state, rebased } = conflictForm({ kind: 'merge', keep: { title: 'A' } })
      const confirmRemoval = vi
        .fn<(publishing: boolean) => Promise<boolean>>()
        .mockResolvedValueOnce(true)
        .mockImplementationOnce(() => Promise.resolve(rebased.length === 0))

      const result = await runAction(saveRecord, { deps, form: { ...form, ...kind, confirmRemoval }, publishing: true })

      expect(result).toMatchObject({ ok: false, error: 'guard.removal', meta: { declined: true } })
      expect(confirmRemoval.mock.calls).toEqual([[true], [true]])
      expect(calls).toHaveLength(1)
      expect(state).toMatchObject({ applied: [], formError: '', saving: false })
      expect(toast.error).not.toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
    },
  )

  it('tells the plan whether the stale write publishes, and keeps the status a conflict dialog asks about', async () => {
    const asked: Array<boolean | undefined> = []
    const overlap: RebasePlan = { kind: 'overlap', keep: {}, fields: ['status'], blocks: false }
    for (const [run, sent] of [
      [
        (deps: ActionDeps, form: EditFormPort) =>
          runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' }),
        [['status', 'published']],
      ],
      [
        (deps: ActionDeps, form: EditFormPort) =>
          runAction(setStatus, { deps, form, status: 'draft', previousStatus: 'published' }),
        [['status', 'draft']],
      ],
      [(deps: ActionDeps, form: EditFormPort) => runAction(saveRecord, { deps, form }), []],
    ] as const) {
      const { deps } = fakeDeps([stale(9)])
      const { form, state, shown } = conflictForm(overlap)
      state.values.status = asked.length === 1 ? 'published' : 'draft'
      form.rebasePlan = (_stored, options) => {
        asked.push(options?.publishing)
        return overlap
      }
      const written: unknown[] = []
      form.writeField = (name, value) => {
        written.push([name, value])
      }
      await run(deps, form)
      expect(shown).toHaveLength(1)
      expect(written).toEqual(sent)
    }
    expect(asked).toEqual([true, false, false])
  })

  it('sends nothing more when the stored record already holds every own edit', async () => {
    const { deps, calls } = fakeDeps([stale(9)])
    const { form, state } = conflictForm({ kind: 'merge', keep: {} })
    form.dirtyKeys = () => []

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(1)
    expect(state.applied).toEqual([stored(9).row])
  })

  it('never overwrites a field both sides changed: it asks, saves nothing and shows no error toast', async () => {
    const { deps, calls, toast } = fakeDeps([stale(9)])
    const { form, state, shown, rebased } = conflictForm({
      kind: 'overlap',
      keep: { teaser: 'Mine' },
      fields: ['title'],
      blocks: false,
    })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(rebased).toEqual([])
    expect(shown).toEqual([
      { kind: 'overlap', stored: stored(9), keep: { teaser: 'Mine' }, fields: ['title'], blocks: false },
    ])
    expect(state.formError).toBe('editor.conflictOverlap')
    expect(state.formErrorTone).toBe('warning')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('hands the blocks to choose to the person editing with the stored record, and saves nothing before the choice', async () => {
    const { deps, calls } = fakeDeps([stale(9)])
    const blockChoices = {
      kind: 'choose' as const,
      conflicts: [],
      kept: [
        {
          id: 'b1',
          type: 'prose',
          position: 1,
          order: 0,
          editedBy: 'mine' as const,
          reason: 'edited' as const,
          node: { id: 'b1', type: 'prose' },
          removed: [],
        },
      ],
      resolve: () => ({ blocks: [], aliases: {} }),
    }
    const { form, shown, rebased } = conflictForm({
      kind: 'overlap',
      keep: { title: 'Mine' },
      fields: [],
      blocks: false,
      blockChoices,
    })

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(rebased).toEqual([])
    expect(shown).toEqual([
      { kind: 'overlap', stored: stored(9), keep: { title: 'Mine' }, fields: [], blocks: false, blockChoices },
    ])
  })

  it('reports a record deleted meanwhile and keeps the form', async () => {
    const { deps, calls } = fakeDeps([apiError(404, 'pages/p1 not found')])
    const { form, state, shown } = conflictForm({ kind: 'merge', keep: {} }, [null])

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(shown).toEqual([{ kind: 'gone' }])
    expect(state.formError).toBe('editor.conflictGone')
    expect(state.formErrorTone).toBe('warning')
    expect(state.applied).toEqual([])
  })

  it('reports a single type that is no longer stored as deleted', async () => {
    const { deps } = fakeDeps([stale(null)])
    const { form, shown } = conflictForm({ kind: 'merge', keep: {} }, [null])
    const single = { ...form, collection: 'settings', mode: 'single' as const, deliveryEnabled: false }

    await runAction(saveRecord, { deps, form: single })

    expect(shown).toEqual([{ kind: 'gone' }])
  })

  it('gives up after two attempts on a record that keeps changing and says so as a warning, without an error toast', async () => {
    const { deps, calls, toast } = fakeDeps([stale(9), stale(10), stale(11)])
    const { form, state, rebased } = conflictForm({ kind: 'merge', keep: { title: 'A' } }, [stored(9), stored(10)])

    const result = await runAction(saveRecord, { deps, form })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(3)
    expect(rebased.map((entry) => entry.updatedAt)).toEqual([9, 10])
    expect(state.formError).toEqual(askFix('editor.conflictStale'))
    expect(state.formErrorTone).toBe('warning')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('asks to publish again, not to save, when a status change keeps meeting other saves', async () => {
    const { deps } = fakeDeps([stale(9), stale(10), stale(11)])
    const { form, state } = conflictForm({ kind: 'merge', keep: {} }, [stored(9), stored(10)])
    form.writeField = (name, value) => {
      state.values[name] = value
    }

    await runAction(setStatus, { deps, form, status: 'published', previousStatus: 'draft' })

    expect(messageOf(state.formError)).toBe('editor.publishFailedLead editor.conflictElsewhere')
    expect(fixOf(state.formError ?? '')).toBe('editor.publishRetry')
  })

  it('keeps the message of a path conflict, which is no version conflict', async () => {
    const { deps } = fakeDeps([apiError(409, 'path taken')])
    const { form, state, shown } = conflictForm({ kind: 'merge', keep: {} })

    await runAction(saveRecord, { deps, form })

    expect(shown).toEqual([])
    expect(state.formError).not.toContain('editor.conflict')
  })
})

describe('deleteTranslation of a record changed meanwhile', () => {
  it('refuses with a warning in the dialog and asks the editor to check the record again', async () => {
    const { deps } = fakeDeps([
      apiError(409, 'pages/p1 was changed since it was read', { reason: 'stale', updatedAt: 9 }),
    ])
    const ops = { setBusy: vi.fn(), busy: () => false, setError: vi.fn() }
    const onStale = vi.fn()
    const navigate = vi.fn()

    const result = await runAction(deleteTranslation, {
      deps,
      collection: 'pages',
      id: 'p1',
      locale: 'en',
      expectedUpdatedAt: 7,
      onStale,
      confirmed: true,
      ops,
      navigate,
      bypassGuard: vi.fn(),
      to: '/admin/pages/p1?locale=de',
    })

    expect(result.ok).toBe(false)
    expect(ops.setError).toHaveBeenCalledWith(askFix('editor.translationDeleteStale'), 'warning')
    expect(onStale).toHaveBeenCalledOnce()
    expect(navigate).not.toHaveBeenCalled()
  })
})
