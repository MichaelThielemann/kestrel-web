import { noConflict } from '../__fixtures__/conflict-port'
import { describe, expect, it, vi } from 'vitest'
import { defineAction, runAction, type ActionContext } from '#kestrel-core/app/utils/actions'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ActionDeps, ApiClient, EditFormPort, SaveFailure, SaveOutcome, WithDeps } from '../types'
import type { ApiRoute } from '../../utils/capabilities'
import type { MarkedPlace } from '../../utils/gap-places'
import { rowProblems, type RowErrorMap } from '../../utils/row-errors'
import type { BlockRow } from '../../utils/block-tree'
import type { BlockErrors } from '../../composables/useEditFormValidation'
import { answeredFailure } from '../__fixtures__/error-answers'
import {
  fullAccessCapabilities,
  fullAccessSchema,
  ledFailure,
  referencedFailure,
  askFailure,
  askFix,
  labelInWords,
  refusedFields,
  serverFailure,
} from '../__fixtures__/fake-deps'
import { capabilityResolver } from '../../utils/capabilities'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { apiWrite } from './api'
import { formMapErrors, formReset, formValidate, showApplyFailure } from './form'
import { blockRowErrors, hasAdditionalPropertiesProblem } from '../../utils/edit-form'
import { de } from '../../i18n/de'
import { en } from '../../i18n/en'
import {
  linesOf,
  plainText,
  technicalOf,
  type DisplayText,
  fixOf,
  messageOf,
  type partsOf,
} from '../../utils/display-text'

type Input = WithDeps & { form: EditFormPort }

function fakeApiClient(): ApiClient {
  function api<T>(_route: ApiRoute): Promise<T> {
    throw new Error('fakeForm: api should not be called')
  }
  return api
}

const field = (type: string, fields?: Record<string, SerializedField>): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...(fields ? { options: { fields } } : {}),
})
const linked = { label: field('text'), link: field('link') }
const repeaters = {
  rules: field('repeater', { from: field('text'), to: field('text'), status: field('choice') }),
  navigation: field('repeater', { ...linked, children: field('repeater', linked) }),
}
const list = field('repeater', {
  label: field('text'),
  picture: field('media'),
  steps: field('repeater', { title: field('text'), files: field('media') }),
})

interface FakeFormOptions {
  fieldKeys?: string[]
  collection?: string
  repeater?: keyof typeof repeaters
  fields?: Record<string, SerializedField>
  blocksField?: string
  blocks?: BlockRow[]
  blockDefs?: SerializedBlock[]
  values?: Record<string, unknown>
  liveRefused?: () => Promise<void>
  blockPlaces?: string[]
  localizedSlug?: boolean
  namesStartPage?: boolean
  marks?: Record<string, Partial<MarkedPlace>>
  noticed?: string[]
}

function fakeForm(options: FakeFormOptions = {}) {
  const fields: Record<string, SerializedField> = {
    ...(options.localizedSlug === undefined
      ? {}
      : { slug: { type: 'slug', required: true, unique: false, localized: options.localizedSlug } }),
    ...(options.repeater === undefined ? {} : { [options.repeater]: repeaters[options.repeater] }),
    ...options.fields,
  }
  const labelOf = (name: string) => {
    const label = fields[name]?.label
    return typeof label === 'string' ? label : labelInWords(name)
  }
  const state: {
    formError: DisplayText
    fieldErrors: Record<string, string>
    rowErrors: Record<string, RowErrorMap>
    blockErrors?: BlockErrors
    sessionExpired: boolean
    tone: 'error' | 'warning'
  } = { formError: '', fieldErrors: {}, rowErrors: {}, sessionExpired: false, tone: 'error' }
  const form: EditFormPort = {
    collection: options.collection ?? 'pages',
    markedPlaces: () => [
      ...Object.entries(state.fieldErrors).map(([name, cause]) => ({
        label: labelOf(name),
        pointer: `/${name}`,
        cause,
        ...options.marks?.[name],
      })),
      ...Object.entries(state.rowErrors)
        .flatMap(([name, rows]) => rowProblems(`/${name}`, rows))
        .map(({ pointer, cause }) => ({ label: pointer, pointer, cause })),
      ...(options.blockPlaces?.map((label) => ({ label, cause: 'refused' })) ??
        [...(state.blockErrors ?? [])].flatMap(([id, marks]) =>
          marks.map(({ message }) => ({ label: id, cause: message })),
        )),
    ],
    noticedFields: () => options.noticed ?? [],
    id: 'p1',
    mode: 'multi',
    deliveryEnabled: true,
    hasDelivery: true,
    workflow: () => undefined,
    status: () => '',
    saving: () => false,
    blocksField: () => options.blocksField ?? '',
    fieldKeys: () => options.fieldKeys ?? [...new Set(['title', 'slug', 'status', ...Object.keys(fields)])],
    locales: () => ({ locale: 'de', locales: ['de', 'en'] }),
    gapSchema: () => ({ fields, blocks: options.blockDefs ?? [] }),
    dirtyKeys: () => ['title', 'slug'],
    bodyFor: (keys: string[]) => Object.fromEntries(keys.map((key) => [key, ''])),
    blocks: () => options.blocks ?? [],
    values: () => ({
      ...(options.blocksField && options.blocks ? { [options.blocksField]: options.blocks } : {}),
      ...options.values,
    }),
    fieldLabel: labelOf,
    namesStartPage: () => options.namesStartPage === true,
    ...(options.liveRefused === undefined ? {} : { liveRefused: options.liveRefused }),
    formError: () => state.formError,
    formErrorTone: () => state.tone,
    setField: () => {},
    clearErrors: () => {
      state.formError = ''
      state.tone = 'error'
      state.fieldErrors = {}
      state.rowErrors = {}
      state.sessionExpired = false
    },
    setFieldError: (name: string, message: string) => {
      state.fieldErrors[name] = message
    },
    setRowErrors: (field: string, errors: RowErrorMap) => {
      state.rowErrors[field] = errors
    },
    setBlockErrors: (errors: BlockErrors) => {
      state.blockErrors = errors
    },
    setFormError: (message: DisplayText, next = 'error') => {
      state.formError = message
      state.tone = next
    },
    setSessionExpired: (on: boolean) => {
      state.sessionExpired = on
    },
    sessionExpired: () => state.sessionExpired,
    setSaving: () => {},
    validateAll: () => true,
    validateBlocks: () => 0,
    marksInput: () => false,
    applySaved: () => {},
    loadDelivery: () => Promise.resolve(),
    snapshotDelivery: () => Promise.resolve(),
    trackDelivery: () => {},
    noteDeliveryToast: () => {},
    wasOnline: () => false,
    revealError: () => {},
    ...noConflict(),
  }
  return { form, state }
}

function runMapErrors(
  failure: SaveFailure | null,
  capabilities = fullAccessCapabilities,
  options: FakeFormOptions = {},
) {
  const { form, state } = fakeForm(options)
  const t = vi.fn((key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
  )
  const deps: ActionDeps = {
    api: fakeApiClient(),
    t,
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    capabilities,
  }
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps, form },
    result: { record: null, events: null, failure, failed: failure !== null },
    fail: () => {
      throw new Error('unexpected fail')
    },
    done: () => {
      throw new Error('unexpected done')
    },
  }
  void formMapErrors<Input>().run(ctx)
  return state
}

function runMapErrorsIn(catalog: Record<string, string>, failure: SaveFailure) {
  const { form, state } = fakeForm()
  const t = (key: string, params?: Record<string, unknown>) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))
  const deps: ActionDeps = {
    api: fakeApiClient(),
    t,
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    capabilities: fullAccessCapabilities,
  }
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps, form },
    result: { record: null, events: null, failure, failed: true },
    fail: () => {
      throw new Error('unexpected fail')
    },
    done: () => {
      throw new Error('unexpected done')
    },
  }
  void formMapErrors<Input>().run(ctx)
  return state
}

describe('formMapErrors with the real catalog', () => {
  const id = { text: de['error.idSegment'].replace('{id}', 'a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }
  const serverError: SaveFailure = {
    status: 500,
    code: 'INTERNAL',
    retryable: false,
    message: '',
    requestId: 'a1b2c3d4e5f6',
  }

  it('says after a server error what failed, the cause, whom to ask and the error id, and nothing else', () => {
    expect(runMapErrorsIn(de, serverError).formError).toEqual({
      message: 'Speichern fehlgeschlagen. Im Server ist ein unerwarteter Fehler aufgetreten.',
      fix: 'Ein Administrator kann das prüfen.',
      technical: [id],
    })
    expect(runMapErrorsIn(en, { ...serverError, requestId: undefined }).formError).toEqual({
      message: 'Save failed. An unexpected error occurred in the server.',
      fix: 'An administrator can check this.',
    })
  })

  it('advises neither to repeat nor to call support after a server error when publishing a working copy', () => {
    const { form, state } = fakeForm()
    const t = (key: string, params?: Record<string, unknown>) =>
      ((de as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) =>
        String(params?.[name] ?? ''),
      )
    const deps: ActionDeps = {
      api: fakeApiClient(),
      t,
      toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
      capabilities: fullAccessCapabilities,
    }

    showApplyFailure(deps, form, serverError)

    expect(plainText(state.formError)).toContain(de['reason.serverError'])
    expect(plainText(state.formError)).not.toMatch(/erneut|Support/)
  })

  it('reads an atomic group that ran out of time as rolled back with the inputs kept, never as a busy server to retry, with pipeline, step and error id on the technical line', () => {
    const failure: SaveFailure = {
      status: 503,
      code: 'TRANSIENT',
      retryable: true,
      message: 'persistence/sqlite: atomic scope timed out',
      step: 'content.update:pages',
      details: { reason: 'scope-timeout', pipeline: 'updatePage' },
      requestId: 'a1b2c3d4e5f6',
    }
    const english = runMapErrorsIn(en, failure)
    expect(english.formError).toEqual({
      message: 'The change took too long and was rolled back. Your entries are kept.',
      fix: 'Save again later or give the error ID to an administrator.',
      technical: [
        { text: 'Pipeline updatePage' },
        { text: 'Step content.update:pages' },
        { text: 'Error ID a1b2c3d4e5f6', errorId: 'a1b2c3d4e5f6' },
      ],
    })
    expect(plainText(english.formError)).not.toContain(en['editor.retryable'])
    expect(runMapErrorsIn(de, failure).formError).toEqual({
      message: 'Die Änderung hat zu lange gedauert und wurde zurückgenommen. Ihre Eingaben sind erhalten.',
      fix: 'Später erneut speichern oder die Fehler‑ID an einen Administrator geben.',
      technical: [
        { text: 'Pipeline updatePage' },
        { text: 'Schritt content.update:pages' },
        { text: 'Fehler‑ID a1b2c3d4e5f6', errorId: 'a1b2c3d4e5f6' },
      ],
    })
  })

  it.each([
    ['de', de],
    ['en', en],
  ] as const)('says in amber that nothing was saved while the server is not ready (%s)', (_lang, catalog) => {
    const state = runMapErrorsIn(catalog, {
      status: 503,
      code: 'TRANSIENT',
      retryable: true,
      message: 'busy',
      step: 'site.indexPath:pages',
      details: { reason: 'site-paths-building' },
    })
    expect(state.tone).toBe('warning')
    expect(plainText(state.formError).startsWith(catalog['editor.notSaved'])).toBe(true)
    expect(plainText(state.formError)).not.toContain(catalog['editor.saveFailed'])
  })

  it('keeps the busy-server message for a retryable failure without the scope-timeout reason', () => {
    expect(
      runMapErrorsIn(en, {
        status: 503,
        code: 'TRANSIENT',
        retryable: true,
        message: 'busy',
        step: 'content.update:pages',
        details: { retryAfterSeconds: 1 },
      }).formError,
    ).not.toContain('content.update:pages')
  })
})

describe('formMapErrors', () => {
  const addressListed = (cause: string, fix: string) => ({
    message: 'editor.notSaved editor.invalidFields_one',
    lines: [`Slug: ${cause}`],
    places: [{ label: 'Slug', pointer: '/slug' }],
    fix,
  })

  it('tells the editor to save into a working copy and hands the refusal to the form when a save to a live entry is refused', () => {
    const liveRefused = vi.fn(() => Promise.resolve())
    const state = runMapErrors(
      { status: 409, code: 'CONFLICT', retryable: false, message: '', details: { reason: 'workingCopy' } },
      fullAccessCapabilities,
      { liveRefused },
    )
    expect(state.formError).toEqual(askFix('workingCopy.liveRefused'))
    expect(state.tone).toBe('warning')
    expect(liveRefused).toHaveBeenCalledTimes(1)
  })

  it('maps structured field errors from details onto the fields', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'pages: title is required; slug is not unique',
      details: {
        fields: [
          { field: 'title', message: 'is required' },
          { field: 'slug', message: 'is not unique' },
        ],
      },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.required', slug: 'validation.refused' })
    expect(state.formError).toEqual({
      ...refusedFields(
        { title: 'validation.required', slug: 'validation.refused' },
        'editor.invalidFields.fix reason.details.editor',
      ),
      unworded: 'part',
    })
  })

  it('words a JSON-schema message of a field error from the catalog, and any other as the general sentence', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'pages: title must NOT have fewer than 3 characters; slug is not unique',
      details: {
        fields: [
          { field: 'title', message: 'must NOT have fewer than 3 characters' },
          { field: 'slug', message: 'is not unique' },
        ],
      },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.minLength:{"min":"3"}', slug: 'validation.refused' })
  })

  it('takes a field of the answer that is not on the form as one without words', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'pages: title is required; nope is bad',
      details: {
        fields: [
          { field: 'title', message: 'is required' },
          { field: 'nope', message: 'required' },
        ],
      },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.required' })
    expect(state.formError).toEqual({
      ...refusedFields({ title: 'validation.required' }, 'editor.invalidFields.fix_one reason.details.editor'),
      unworded: 'part',
    })
  })

  it('names no problem of the answer that belongs to no field of the form', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'pages: title is required; $.other is bad',
      details: {
        fields: [{ field: 'title', message: 'is required' }],
        problems: [
          { path: '$.title', message: 'is required' },
          { path: '$.other', message: 'must be string' },
        ],
      },
    })
    expect(state.formError).toEqual({
      ...refusedFields({ title: 'validation.required' }, 'editor.invalidFields.fix_one reason.details.editor'),
      unworded: 'part',
    })
  })

  it('marks the field named by a schema problem of an answer that carries no field errors', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'content.update:pages: payload does not match schema ($.title must be string)',
      step: 'content.update:pages',
      details: { problems: [{ path: '$.title', message: 'must be string' }] },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.required' })
    expect(state.formError).toEqual(refusedFields({ title: 'validation.required' }))
  })

  it('marks the field for a schema problem of the locale being edited', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      step: 'content.update:pages',
      details: { problems: [{ path: '$.title.de', message: 'must be string' }] },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.required' })
  })

  it('names the language of a schema problem of another locale in the notice and marks no field for it', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      step: 'content.update:pages',
      details: {
        problems: [
          { path: '/title/en', message: 'must be string' },
          { path: '/slug/de', message: 'must be string' },
        ],
      },
    })
    expect(state.fieldErrors).toEqual({ slug: 'validation.required' })
    expect(state.formError).toEqual({
      ...refusedFields({ slug: 'validation.required' }),
      message: 'editor.notSaved editor.invalidFields_other',
      lines: ['Slug: validation.required', 'Title (EN): validation.required'],
    })
  })

  it('names only the marked fields once every problem of the answer is on a field', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'pages: payload does not match schema ($.title is required)',
      details: {
        fields: [{ field: 'title', message: 'is required' }],
        problems: [{ path: '$.title', message: 'is required' }],
      },
    })
    expect(state.formError).toEqual(refusedFields({ title: 'validation.required' }))
  })

  it('names no field for details that name no known field, and shows the message in the form error', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'title must not be empty',
      details: { fields: [{ field: 'nope', message: 'x' }] },
    })
    expect(state.fieldErrors).toEqual({})
  })

  it('keeps the server text of a structured field error away from its field', () => {
    const state = runMapErrors({
      status: 422,
      code: 'VALIDATION',
      retryable: false,
      message: 'pages: invalid',
      details: { fields: [{ field: 'title', message: 'pages: title must not contain a colon' }] },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.refused' })
  })

  it('reads no field from the message when the body carries no details', () => {
    const state = runMapErrors({ status: 400, code: 'VALIDATION', retryable: false, message: 'slug is already taken' })
    expect(state.fieldErrors).toEqual({})
    expect(state.formError).toEqual(askFailure('editor.saveFailed'))
  })

  it('names the property of an additionalProperties schema problem in a plain-language sentence, without the backend text', () => {
    const message =
      'redirects.validate: payload does not match schema ($.locale is not allowed by additionalProperties: false)'
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message,
      details: {
        problems: [{ path: '$.locale', message: 'is not allowed by additionalProperties: false' }],
        unknownProperties: [{ path: '$', property: 'locale' }],
      },
    })
    expect(state.formError).toBe(referencedFailure('editor.unknownFieldSent_one:{"fields":"locale","n":1}', 400))
    expect(JSON.stringify(state.formError)).not.toContain('additionalProperties')
  })

  it('words a server error without a next step and gives its error id as a technical segment', () => {
    const idSegment = (id: string) => ({ text: `error.idSegment:${JSON.stringify({ id })}`, errorId: id })
    expect(
      runMapErrors({ status: 500, code: 'INTERNAL', retryable: false, message: 'boom', requestId: 'a1b2c3d4e5f6' })
        .formError,
    ).toEqual({
      message: serverFailure('editor.saveFailed').message,
      fix: 'reason.details.editor',
      technical: [idSegment('a1b2c3d4e5f6')],
    })
    expect(
      runMapErrors({ status: 500, code: 'INTERNAL', retryable: false, message: '', runId: 'run-1' }).formError,
    ).toEqual({
      message: serverFailure('editor.saveFailed').message,
      fix: 'reason.details.editor',
      technical: [idSegment('run-1')],
    })
  })

  it('says that saving failed and that the request did not reach the server', () => {
    expect(
      runMapErrors({
        status: 502,
        code: 'INTERNAL',
        retryable: false,
        message: 'Request failed',
        requestId: 'f0e1d2c3b4a5',
        reached: false,
      }).formError,
    ).toEqual({
      message: 'error.unavailable error.outcomeUnknown',
      fix: 'error.unavailable.saveFix',
      technical: [{ text: `error.idSegment:${JSON.stringify({ id: 'f0e1d2c3b4a5' })}`, errorId: 'f0e1d2c3b4a5' }],
    })
  })

  it('offers the error id of a failure the editor cannot fix as a technical segment, and none for an answered refusal', () => {
    const idsOf = (failure: SaveFailure) =>
      technicalOf(runMapErrors(failure).formError).flatMap((part) => (part.errorId ? [part.errorId] : []))
    expect(
      idsOf({ status: 500, code: 'INTERNAL', retryable: false, message: 'boom', requestId: 'a1b2c3d4e5f6' }),
    ).toEqual(['a1b2c3d4e5f6'])
    expect(
      idsOf({
        status: 502,
        code: 'INTERNAL',
        retryable: false,
        message: 'Request failed',
        requestId: 'f0e1d2c3b4a5',
        reached: false,
      }),
    ).toEqual(['f0e1d2c3b4a5'])
    expect(idsOf({ status: 500, code: 'INTERNAL', retryable: false, message: '' })).toEqual([])
    expect(idsOf({ status: 403, code: 'INTERNAL', retryable: false, message: '', requestId: 'a1b2c3d4e5f6' })).toEqual(
      [],
    )
    expect(
      idsOf({
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        retryable: false,
        message: 'too large',
        requestId: 'a1b2c3d4e5f6',
      }),
    ).toEqual([])
  })

  it('takes the translated text for a host server answer that carries no message of its own', () => {
    expect(
      runMapErrors({ status: 403, code: 'INTERNAL', retryable: false, message: '', requestId: 'a1b2c3d4e5f6' })
        .formError,
    ).toBe(ledFailure('editor.saveFailed', 'error.status.403'))
  })

  describe('a reference to a file or an entry that is gone', () => {
    const shape = {
      photo: { ...field('media'), label: 'Foto', single: true },
      department: { ...field('relation'), label: 'Abteilung', single: true, options: { collection: 'departments' } },
    }
    const gone = {
      photo: { field: 'photo', to: 'media', id: 'm1' },
      department: { field: 'department', to: 'departments', id: 'd1' },
      unknown: { field: 'badge', to: 'media', id: 'm2' },
    }
    const refused = (...names: (keyof typeof gone)[]): SaveFailure => {
      const refs = names.map((name) => gone[name])
      const messages = refs.map(({ to, id }) => `references ${to}/${id} which does not exist`)
      return {
        status: 400,
        code: 'DANGLING_REF',
        retryable: false,
        message: `team: ${refs.map(({ field }, i) => `${field} ${messages[i]}`).join('; ')}`,
        details: { fields: refs.map(({ field }, i) => ({ field, message: messages[i] ?? '' })), refs },
      }
    }

    it('is an expected refusal whose notice leads to each field with one cause and one way out', () => {
      const state = runMapErrors(refused('photo', 'department'), fullAccessCapabilities, { fields: shape })
      expect(state.tone).toBe('warning')
      expect(messageOf(state.formError)).toBe('editor.notSaved editor.invalidFields_other')
      expect(linesOf(state.formError)).toEqual(['Foto: field.media.missing', 'Abteilung: field.relation.missing'])
      expect(state.formError).toMatchObject({
        places: [
          { label: 'Foto', pointer: '/photo' },
          { label: 'Abteilung', pointer: '/department' },
        ],
      })
      expect(fixOf(state.formError)).toBe('editor.missing.fix.any')
      expect(technicalOf(state.formError)).toEqual([])
    })

    it.each([
      ['photo', 'field.media.missing', 'file'],
      ['department', 'field.relation.missing', 'entry'],
    ] as const)('says at the field %s what the notice says, with the same way out', (name, cause, kind) => {
      const state = runMapErrors(refused(name), fullAccessCapabilities, { fields: shape })
      expect(state.fieldErrors).toEqual({ [name]: `${cause}\nfix.label: editor.missing.fix.${kind}` })
      expect(messageOf(state.formError)).toBe('editor.notSaved editor.invalidFields_one')
      expect(linesOf(state.formError)).toEqual([expect.stringContaining(`: ${cause}`)])
      expect(fixOf(state.formError)).toBe(`editor.missing.fix.${kind}`)
    })

    it('names the field and the way out also when the changes cannot go live because of it', () => {
      const { form, state } = fakeForm({ fields: shape })
      const deps: ActionDeps = {
        api: fakeApiClient(),
        t: (key) => key,
        toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
        capabilities: fullAccessCapabilities,
      }
      showApplyFailure(deps, form, refused('department'))
      expect(linesOf(state.formError)).toEqual(['Abteilung: field.relation.missing'])
      expect(fixOf(state.formError)).toBe('editor.missing.fix.entry')
    })

    it('leads to the field that hides the place and says how to bring it on screen', () => {
      const label = 'Foto (ausgeblendet, abhängig von Layout)'
      const state = runMapErrors(refused('photo'), fullAccessCapabilities, {
        fields: shape,
        marks: { photo: { label, pointer: '/layout', hiddenBy: ['Layout'] } },
      })
      expect(state.formError).toMatchObject({ places: [{ label, pointer: '/layout' }] })
      expect(linesOf(state.formError)).toEqual([`${label}: field.media.missing`])
      expect(fixOf(state.formError)).toBe(
        'editor.missing.fix.file editor.places.fix.hidden:{"fields":"editor.limit.fieldName:{\\"name\\":\\"Layout\\"}"}',
      )
    })

    it('says at a field that misses a file and an entry both, with one way out', () => {
      const both = { ...refused('photo'), details: { refs: [gone.photo, { ...gone.department, field: 'photo' }] } }
      const state = runMapErrors(both, fullAccessCapabilities, { fields: shape })
      expect(state.fieldErrors).toEqual({
        photo: 'field.media.missing field.relation.missing\nfix.label: editor.missing.fix.any',
      })
      expect(linesOf(state.formError)).toEqual(['Foto: field.media.missing field.relation.missing'])
      expect(fixOf(state.formError)).toBe('editor.missing.fix.any')
    })

    it('leaves out a field another notice above the form names, with a way out for the others alone', () => {
      const state = runMapErrors(refused('photo', 'department'), fullAccessCapabilities, {
        fields: shape,
        noticed: ['photo'],
      })
      expect(Object.keys(state.fieldErrors)).toEqual(['photo', 'department'])
      expect(linesOf(state.formError)).toEqual(['Abteilung: field.relation.missing'])
      expect(fixOf(state.formError)).toBe('editor.missing.fix.entry')
      expect(state.formError).toMatchObject({ places: [{ label: 'Abteilung', pointer: '/department' }] })
    })

    it('refers to that notice where it names all of them, without a way out of its own', () => {
      const state = runMapErrors(refused('photo', 'department'), fullAccessCapabilities, {
        fields: shape,
        noticed: ['photo', 'department'],
      })
      expect(state.formError).toEqual('editor.notSaved editor.unshown.refusal')
      expect(state.tone).toBe('warning')
    })

    it('marks nothing for a field the form does not have and says so', () => {
      const state = runMapErrors(refused('unknown', 'photo'), fullAccessCapabilities, { fields: shape })
      expect(Object.keys(state.fieldErrors)).toEqual(['photo'])
      expect(linesOf(state.formError)).toEqual([
        'Foto: field.media.missing',
        'editor.refusedPlace.unknown: field.media.missing',
      ])
      expect(state.formError).toMatchObject({
        places: [{ label: 'Foto', pointer: '/photo' }, { label: 'editor.refusedPlace.unknown' }],
      })
    })
  })

  it('maps a CONFLICT body onto the form error', () => {
    expect(
      runMapErrors({
        status: 409,
        code: 'CONFLICT',
        retryable: false,
        message: 'slug already used',
        requestId: 'a1b2c3d4e5f6',
      }).formError,
    ).toEqual({
      ...askFailure('editor.saveConflict'),
      technical: [{ text: 'error.idSegment:{"id":"a1b2c3d4e5f6"}', errorId: 'a1b2c3d4e5f6' }],
    })
    expect(runMapErrors({ status: 409, code: 'CONFLICT', retryable: false, message: '' }).formError).toEqual({
      message: 'editor.saveConflict',
      unworded: 'all',
    })
  })

  it('maps a taken public path onto the slug field in the admin language, naming the page that holds it', () => {
    const message = '/ueber-uns (de) is taken by pages "About us"'
    const state = runMapErrors({
      status: 409,
      code: 'CONFLICT',
      retryable: false,
      message,
      details: {
        fields: [{ field: 'slug', message, reason: 'taken', path: '/ueber-uns', locale: 'de' }],
        conflicts: [
          {
            path: '/ueber-uns',
            locale: 'de',
            type: 'pages',
            id: 'p2',
            label: 'About us',
            moving: { type: 'pages', id: 'p1' },
          },
        ],
      },
    })
    const taken = 'field.slug.taken:{"path":"/ueber-uns","locale":"DE","label":"About us"}'
    expect(state.fieldErrors).toEqual({ slug: `${taken}\nfix.label: field.slug.taken.fix` })
    expect(state.formError).toEqual(addressListed(taken, 'field.slug.taken.fix'))
    expect(JSON.stringify(state)).not.toContain('is taken by')
  })

  const takenAddressFailure = (path: string): SaveFailure => ({
    status: 409,
    code: 'CONFLICT',
    retryable: false,
    message: 'refused',
    details: {
      fields: [{ field: 'slug', message: 'refused', reason: 'taken', path, locale: 'de' }],
      conflicts: [
        { path, locale: 'de', type: 'pages', id: 'p2', label: 'About us', moving: { type: 'pages', id: 'p1' } },
      ],
    },
  })

  it.each([
    ['a typed address', false, '/ueber-uns', 'field.slug.taken'],
    ['the empty address of the start page', true, '/', 'field.slug.homeTaken'],
  ])(
    'lists %s with what the field says about it, the way to the field and the fix once',
    (_name, namesStartPage, path, key) => {
      const state = runMapErrors(takenAddressFailure(path), fullAccessCapabilities, { namesStartPage })
      const statement = `${key}:{"path":"${path}","locale":"DE","label":"About us"}`
      expect(state.fieldErrors).toEqual({ slug: `${statement}\nfix.label: ${key}.fix` })
      expect(state.formError).toEqual(addressListed(statement, `${key}.fix`))
      expect(state.tone).toBe('warning')
    },
  )

  it('gives the way out of a taken address although no conflict names its holder', () => {
    const state = runMapErrors({
      ...takenAddressFailure('/team'),
      details: { fields: [{ field: 'slug', message: 'refused', reason: 'taken', path: '/team', locale: 'de' }] },
    })
    expect(state.formError).toMatchObject({
      fix: 'field.slug.taken.fix',
      places: [{ label: 'Slug', pointer: '/slug' }],
    })
  })

  it('lays a taken start page on the address although the answer names the parent that was removed', () => {
    const state = runMapErrors(
      {
        ...takenAddressFailure('/'),
        details: { fields: [{ field: 'parent', message: 'refused', reason: 'taken', path: '/', locale: 'de' }] },
      },
      fullAccessCapabilities,
      { namesStartPage: true },
    )
    expect(Object.keys(state.fieldErrors)).toEqual(['slug'])
    expect(state.formError).toMatchObject({
      fix: 'field.slug.homeTaken.fix',
      places: [{ label: 'Slug', pointer: '/slug' }],
    })
  })

  const languageFailure = (reason: string, locale: string, detail?: string): SaveFailure => ({
    status: 400,
    code: 'VALIDATION',
    retryable: false,
    message: 'server text',
    details: {
      fields: [{ field: 'slug', message: 'server text', reason, locale }],
      ...(detail === undefined ? {} : { reason: detail }),
    },
  })

  it.each([
    ['translationFieldsEmpty', 'en', false],
    ['translationFieldsEmpty', 'en', true],
    ['translationFieldsEmpty', 'de', true],
    ['translationIncomplete', 'de', false],
    ['translationIncomplete', 'de', true],
  ])('does not mark the address for %s in %s (address per language: %s)', (detail, locale, localizedSlug) => {
    const state = runMapErrors(languageFailure('translationIncomplete', locale, detail), fullAccessCapabilities, {
      localizedSlug,
    })
    expect(state.fieldErrors).toEqual({})
    expect(messageOf(state.formError)).toContain(`languageRefusal.${detail}`)
    expect(fixOf(state.formError)).toContain(`languageRefusal.${detail}.fix`)
  })

  it('marks the address the shown language lacks', () => {
    const state = runMapErrors(languageFailure('ownSlugMissing', 'de'), fullAccessCapabilities, { localizedSlug: true })
    expect(Object.keys(state.fieldErrors)).toEqual(['slug'])
    expect(fixOf(state.formError)).toContain('languageRefusal.ownSlugMissing.fix')
  })

  const takenIn = (locales: string[], names = 'slug'): SaveFailure => ({
    status: 409,
    code: 'CONFLICT',
    retryable: false,
    message: 'server text',
    details: {
      fields: locales.map((locale) => ({
        field: names,
        message: 'server text',
        reason: 'taken',
        path: `/${locale}/team`,
        locale,
      })),
    },
  })
  const takenCause = (locale: string) =>
    `editor.pathTaken:{"path":"/${locale}/team","locale":"${locale.toUpperCase()}"}`
  const here = { label: 'Slug', pointer: '/slug' }
  const inEnglish = { label: 'Slug (EN)', locale: 'en' }

  it.each([
    [
      'marks one taken in another language where all languages share it',
      false,
      ['en'],
      [takenCause('en')],
      [`Slug: ${takenCause('en')}`],
      [here],
    ],
    [
      'names the language of one taken only there and links to it',
      true,
      ['en'],
      [],
      [`Slug (EN): ${takenCause('en')}`],
      [inEnglish],
    ],
    [
      'lists one taken in both languages for each of them',
      true,
      ['de', 'en'],
      [takenCause('de')],
      [`Slug: ${takenCause('de')}`, `Slug (EN): ${takenCause('en')}`],
      [here, inEnglish],
    ],
    [
      'says both at the one field where all languages share it',
      false,
      ['de', 'en'],
      [`${takenCause('de')} ${takenCause('en')}`],
      [`Slug: ${takenCause('de')} ${takenCause('en')}`],
      [here],
    ],
  ])(
    'lists every place of a taken address with its way out: %s',
    (_name, localizedSlug, locales, marked, lines, places) => {
      const state = runMapErrors(takenIn(locales), fullAccessCapabilities, { localizedSlug })
      expect(state.fieldErrors).toEqual(marked.length ? { slug: `${marked[0]}\nfix.label: field.slug.taken.fix` } : {})
      expect(state.formError).toEqual({
        message: `editor.notSaved editor.invalidFields_${lines.length === 1 ? 'one' : 'other'}`,
        lines,
        fix: 'field.slug.taken.fix',
        places,
      })
      expect(state.tone).toBe('warning')
    },
  )

  it.each([
    [
      'one under a path of the system',
      { reason: 'reserved', path: '/admin/team', reservedPath: '/admin' },
      'field.slug.reason.reserved:{"path":"/admin/team","reserved":"/admin"}',
    ],
    [
      'one that starts with a language code',
      { reason: 'locale', path: '/en', segment: 'en' },
      'field.slug.locale:{"slug":"en"}',
    ],
  ])('lists an address no entry can have like a taken one: %s', (_name, refusal, cause) => {
    const refusedIn = (locales: string[]): SaveFailure => ({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'server text',
      details: { fields: locales.map((locale) => ({ field: 'slug', message: 'server text', locale, ...refusal })) },
    })
    const shown = runMapErrors(refusedIn(['de']), fullAccessCapabilities, { localizedSlug: true })
    expect(shown.fieldErrors).toEqual({ slug: `${cause}\nfix.label: field.slug.taken.fix` })
    expect(shown.formError).toEqual(addressListed(cause, 'field.slug.taken.fix'))
    const both = runMapErrors(refusedIn(['de', 'en']), fullAccessCapabilities, { localizedSlug: true })
    expect(both.formError).toMatchObject({
      lines: [`Slug: ${cause}`, `Slug (EN): ${cause}`],
      fix: 'field.slug.taken.fix',
      places: [here, inEnglish],
    })
  })

  it('names the way out of a taken address at a field the form does not hold', () => {
    const state = runMapErrors(takenIn(['de'], 'parent'))
    expect(state.fieldErrors).toEqual({})
    expect(state.formError).toMatchObject({
      message: `editor.notSaved ${takenCause('de')}`,
      fix: 'field.slug.taken.fix',
    })
  })

  it('names the way out of a taken address at its field also beside another refused one', () => {
    const failure = takenIn(['de'])
    const state = runMapErrors({
      ...failure,
      details: {
        fields: [
          ...(failure.details?.fields ?? []),
          { field: 'title', message: 'must NOT have more than 5 characters' },
        ],
      },
    })
    expect(state.fieldErrors.slug).toBe(`${takenCause('de')}\nfix.label: field.slug.taken.fix`)
    expect(state.formError).toMatchObject({
      lines: [`Slug: ${takenCause('de')}`, 'Title: validation.maxLength:{"max":"5"}'],
      fix: 'editor.invalidFields.fix',
      places: [here, { label: 'Title', pointer: '/title' }],
    })
  })

  it('maps a slug that is a language code onto the slug field in the admin language', () => {
    const message = '"en" is a locale code and cannot start a path'
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message,
      details: { fields: [{ field: 'slug', message, reason: 'locale', path: '/en', locale: 'de', segment: 'en' }] },
    })
    const text = 'field.slug.locale:{"slug":"en"}'
    expect(state.fieldErrors).toEqual({ slug: `${text}\nfix.label: field.slug.taken.fix` })
    expect(state.formError).toEqual(addressListed(text, 'field.slug.taken.fix'))
    expect(JSON.stringify(state)).not.toContain('is a locale code')
  })

  it('names a taken path by its path only when the caller cannot read the collection that holds it', () => {
    const message = '/team (de) is taken by blog "Unreleased launch plan"'
    const withoutBlog = capabilityResolver({
      ...fullAccessSchema,
      collections: fullAccessSchema.collections.map((c) => (c.name === 'blog' ? { ...c, capabilities: {} } : c)),
    })
    const state = runMapErrors(
      {
        status: 409,
        code: 'CONFLICT',
        retryable: false,
        message,
        details: {
          fields: [{ field: 'slug', message, reason: 'taken', path: '/team', locale: 'de' }],
          conflicts: [
            {
              path: '/team',
              locale: 'de',
              type: 'blog',
              id: 'b1',
              label: 'Unreleased launch plan',
              moving: { type: 'pages', id: 'p1' },
            },
          ],
        },
      },
      withoutBlog,
    )
    const pathOnly = 'editor.pathTaken:{"path":"/team","locale":"DE"}'
    expect(state.fieldErrors).toEqual({ slug: `${pathOnly}\nfix.label: field.slug.taken.fix` })
    expect(state.formError).toEqual(addressListed(pathOnly, 'field.slug.taken.fix'))
    expect(JSON.stringify(state)).not.toContain('Unreleased')
  })

  it('maps a conflict of a moved subpage onto the parent field', () => {
    const message = '/team/kontakt (de) is taken by pages "Contact"'
    const { form, state } = fakeForm()
    form.fieldKeys = () => ['title', 'slug', 'parent']
    const deps: ActionDeps = {
      api: fakeApiClient(),
      t: vi.fn((key: string) => key),
      toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
      capabilities: fullAccessCapabilities,
    }
    void formMapErrors<Input>().run({
      input: { deps, form },
      result: {
        record: null,
        events: null,
        failed: true,
        failure: {
          status: 409,
          code: 'CONFLICT',
          retryable: false,
          message,
          details: {
            fields: [{ field: 'parent', message, reason: 'taken', path: '/team/kontakt', locale: 'de' }],
            conflicts: [
              {
                path: '/team/kontakt',
                locale: 'de',
                type: 'pages',
                id: 'p9',
                label: 'Contact',
                moving: { type: 'pages', id: 'p3' },
              },
            ],
          },
        },
      },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    })
    expect(state.fieldErrors).toEqual({ parent: 'field.slug.taken\nfix.label: field.slug.taken.fix' })
    expect(state.formError).toMatchObject({
      lines: ['Parent: field.slug.taken'],
      fix: 'field.slug.taken.fix',
      places: [{ label: 'Parent', pointer: '/parent' }],
    })
  })

  it('turns an expired session into the sign-in notice and leaves the form error empty', () => {
    const state = runMapErrors({
      status: 401,
      code: 'UNAUTHENTICATED',
      retryable: false,
      message: 'not authenticated',
      requestId: 'a1b2c3d4e5f6',
    })
    expect(state.sessionExpired).toBe(true)
    expect(state.formError).toBe('')
    expect(state.fieldErrors).toEqual({})
  })

  it('takes the sign-in notice away when the save fails for another reason', () => {
    const { form, state } = fakeForm()
    state.sessionExpired = true
    const t = vi.fn((key: string) => key)
    const deps: ActionDeps = {
      api: fakeApiClient(),
      t,
      toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
      capabilities: fullAccessCapabilities,
    }
    void formMapErrors<Input>().run({
      input: { deps, form },
      result: {
        record: null,
        events: null,
        failed: true,
        failure: { status: 409, code: 'CONFLICT', retryable: false, message: '' },
      },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    })
    expect(state.sessionExpired).toBe(false)
    expect(state.formError).not.toBe('')
  })

  it('gives 413 and 415 their own messages, with the HTTP status and the error id', () => {
    expect(
      runMapErrors({
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        retryable: false,
        message: 'body exceeds 1048576 bytes',
        requestId: 'a1b2c3d4e5f6',
      }).formError,
    ).toBe(referencedFailure('editor.tooLarge', 413, 'a1b2c3d4e5f6'))
    expect(
      runMapErrors({
        status: 415,
        code: 'UNSUPPORTED',
        retryable: false,
        message: 'type not allowed',
        requestId: 'a1b2c3d4e5f6',
      }).formError,
    ).toBe(referencedFailure('editor.unsupportedType', 415, 'a1b2c3d4e5f6'))
  })

  it('offers a retry for retryable errors and names the Retry-After seconds when present', () => {
    expect(
      runMapErrors({ status: 503, code: 'TRANSIENT', retryable: true, message: 'database is busy', runId: 'run-2' })
        .formError,
    ).toEqual({
      message: 'error.detail:{"lead":"editor.saveFailed","detail":"editor.retryable"}',
      fix: 'editor.retryable.fix',
      technical: [{ text: `error.idSegment:${JSON.stringify({ id: 'run-2' })}`, errorId: 'run-2' }],
    })
    expect(
      runMapErrors({
        status: 429,
        code: 'RATE_LIMITED',
        retryable: true,
        message: 'too many requests',
        details: { retryAfterSeconds: 12 },
      }).formError,
    ).toMatchObject({
      message: 'error.detail:{"lead":"editor.saveFailed","detail":"editor.retryable"}',
      fix: 'editor.retryableIn:{"seconds":12}',
    })
  })

  it('says that a save failed because the server was busy with other requests, with the fix apart', () => {
    const failure: SaveFailure = {
      status: 503,
      code: 'TRANSIENT',
      retryable: true,
      message: 'request body not accepted',
      requestId: 'a1b2c3d4e5f6',
      details: { reason: 'body-budget', retryAfterSeconds: 5 },
    }
    expect(runMapErrorsIn(de, failure).formError).toMatchObject({
      message: 'Speichern fehlgeschlagen. Der Server war mit anderen Anfragen ausgelastet.',
      fix: 'In einigen Sekunden erneut versuchen.',
    })
  })

  it('says first that saving failed when the service is busy', () => {
    const failure: SaveFailure = { status: 503, code: 'TRANSIENT', retryable: true, message: 'database is busy' }
    expect(runMapErrorsIn(de, failure).formError).toEqual({
      message: 'Speichern fehlgeschlagen. Der Dienst ist vorübergehend nicht verfügbar.',
      fix: de['editor.retryable.fix'],
    })
  })

  it('does nothing without a failure', () => {
    expect(runMapErrors(null)).toEqual({
      formError: '',
      fieldErrors: {},
      rowErrors: {},
      sessionExpired: false,
      tone: 'error',
    })
  })
})

const refusedRow = (pointer: string) => ({
  message: 'editor.notSaved editor.invalidFields_one',
  lines: [`${pointer}: validation.rowRefused`],
  fix: 'reason.details.editor',
  places: [{ label: pointer, pointer }],
  unworded: 'part',
})

describe('formMapErrors on a rejected redirect rule', () => {
  const redirects: FakeFormOptions = { collection: 'redirects', repeater: 'rules' }
  const serverText = 'redirects: Row 2: from can match the reserved path /admin'
  const rejected = (details: ApiErrorDetails, message = serverText): SaveFailure => ({
    status: 400,
    code: 'VALIDATION',
    retryable: false,
    message,
    requestId: 'a1b2c3d4e5f6',
    details,
  })
  const text = 'redirects.reason.from.reservedPath:{"path":"/admin"}'
  const fix = 'redirects.reason.from.reservedPath.fix'
  const mark = `${text}\nfix.label: ${fix}`
  const tooMany = 'redirects.reason.tooManyRules\nfix.label: redirects.reason.tooManyRules.fix'

  const reserved = { row: 2, field: 'from', reason: 'reserved-path', path: '/admin' }
  const named = (path: string) => ({ fields: [{ field: 'rules', path, message: serverText }] })
  const banner = (line: string, rest: Partial<ReturnType<typeof partsOf>> = {}) => ({
    message: 'editor.notSaved editor.invalidFields_one',
    lines: [line],
    fix,
    ...rest,
  })

  it('shows the translated reason at the place the answer names and lists it in the notice with a way there', () => {
    const state = runMapErrors(rejected({ ...reserved, ...named('/rules/1/from') }), fullAccessCapabilities, redirects)
    expect(state.rowErrors).toEqual({ rules: { 1: { fields: { from: mark } } } })
    expect(state.formError).toEqual(
      banner(`/rules/1/from: ${text}`, { places: [{ label: '/rules/1/from', pointer: '/rules/1/from' }] }),
    )
    expect(state.tone).toBe('warning')
    expect(state.fieldErrors).toEqual({})
  })

  it('takes the list from the answer, whatever it is called, and only where the form has it', () => {
    const answer = (field: string) =>
      rejected({ ...reserved, fields: [{ field, path: `/${field}/1/from`, message: serverText }] })
    const fields = { moves: field('repeater', { from: field('text'), to: field('text') }), others: list }
    expect(
      runMapErrors(answer('moves'), fullAccessCapabilities, { collection: 'redirects', fields }).rowErrors,
    ).toEqual({ moves: { 1: { fields: { from: mark } } } })
    const lost = runMapErrors(answer('gone'), fullAccessCapabilities, { collection: 'redirects', fields })
    expect(lost.rowErrors).toEqual({})
    expect(lost.formError).toMatchObject({
      message: 'editor.notSaved editor.refusedPlace_one:{"n":1}',
      lines: [`editor.refusedPlace.unknown: ${text}`],
    })
  })

  it('finds the place by the position and the field of the rule for an answer that names no list, where the form has only one', () => {
    expect(runMapErrors(rejected(reserved), fullAccessCapabilities, redirects).rowErrors).toEqual({
      rules: { 1: { fields: { from: mark } } },
    })
    const two = runMapErrors(rejected(reserved), fullAccessCapabilities, {
      collection: 'redirects',
      fields: { moves: list, others: list },
    })
    expect(two.rowErrors).toEqual({})
  })

  it('gives the way out of a reason on a line of its own, and once in the notice', () => {
    const state = runMapErrors(
      rejected({ row: 1, field: 'to', reason: 'redirect-loop', path: '/a', ...named('/rules/0/to') }),
      fullAccessCapabilities,
      redirects,
    )
    const cause = 'redirects.reason.to.redirectLoop:{"path":"/a"}'
    expect(state.rowErrors).toEqual({
      rules: { 0: { fields: { to: `${cause}\nfix.label: redirects.reason.to.chain.fix` } } },
    })
    expect(state.formError).toMatchObject({ lines: [`/rules/0/to: ${cause}`], fix: 'redirects.reason.to.chain.fix' })
  })

  it('shows a reason that belongs to no field at the row, and one about all rules at the list', () => {
    const row = runMapErrors(
      rejected({ row: 3, reason: 'too-many-rules', ...named('/rules/2') }),
      fullAccessCapabilities,
      redirects,
    )
    expect(row.rowErrors).toEqual({ rules: { 2: { message: tooMany } } })
    const whole = runMapErrors(
      rejected({ reason: 'too-many-rules', ...named('/rules') }),
      fullAccessCapabilities,
      redirects,
    )
    expect(whole.rowErrors).toEqual({})
    expect(whole.fieldErrors).toEqual({ rules: tooMany })
    expect(whole.formError).toEqual(
      banner('Rules: redirects.reason.tooManyRules', {
        fix: 'redirects.reason.tooManyRules.fix',
        places: [{ label: 'Rules', pointer: '/rules' }],
      }),
    )
  })

  it('names a rule the form no longer holds and marks nothing', () => {
    const state = runMapErrors(rejected({ ...reserved, ...named('/rules/1/from') }), fullAccessCapabilities, {
      ...redirects,
      values: { rules: [{}] },
    })
    expect(state.rowErrors).toEqual({})
    expect(linesOf(state.formError)).toEqual([expect.stringContaining(text)])
  })

  it('keeps the server text off the row for a reason it does not know, and gives it in the notice of the marked rows', () => {
    const state = runMapErrors(
      rejected({ row: 2, field: 'from', reason: 'something-new' }),
      fullAccessCapabilities,
      redirects,
    )
    expect(state.rowErrors).toEqual({ rules: { 1: 'validation.rowRefused' } })
    expect(state.formError).toEqual({
      ...refusedRow('/rules/1'),
      technical: [{ text: 'error.idSegment:{"id":"a1b2c3d4e5f6"}', errorId: 'a1b2c3d4e5f6' }],
    })
  })

  it('keeps the server text off the row for a rule reason that names no field', () => {
    const state = runMapErrors(rejected({ row: 2, reason: 'blank' }), fullAccessCapabilities, redirects)
    expect(state.rowErrors).toEqual({ rules: { 1: 'validation.rowRefused' } })
  })

  it('keeps the server text off the row for an answer without a reason', () => {
    const state = runMapErrors(rejected({ row: 2 }), fullAccessCapabilities, redirects)
    expect(state.rowErrors).toEqual({ rules: { 1: 'validation.rowRefused' } })
    expect(state.formError).toEqual({
      ...refusedRow('/rules/1'),
      technical: [{ text: 'error.idSegment:{"id":"a1b2c3d4e5f6"}', errorId: 'a1b2c3d4e5f6' }],
    })
  })

  it('leaves the rejection of another collection as it is', () => {
    const state = runMapErrors(
      rejected({ row: 2, field: 'from', reason: 'reserved-path', path: '/admin' }),
      fullAccessCapabilities,
      { collection: 'pages', repeater: 'rules' },
    )
    expect(state.formError).not.toContain('redirects.reason')
  })

  it('leaves another error of the collection as it is', () => {
    const state = runMapErrors(
      { status: 500, code: 'INTERNAL', retryable: false, message: 'boom', details: { reason: 'blank' } },
      fullAccessCapabilities,
      redirects,
    )
    expect(state.rowErrors).toEqual({})
    expect(state.formError).toMatchObject({ message: 'editor.saveFailed', fix: 'editor.saveFailedRetryHint' })
  })
})

describe('api.write to form.mapErrors', () => {
  it('carries details.fields from a 400 through the outcome onto the fields', async () => {
    const { form, state } = fakeForm()
    const api = (() =>
      Promise.reject(
        new ApiError(400, 'pages: title is required', 'VALIDATION', false, 'run-9', 'content.save', {
          fields: [{ field: 'title', message: 'is required' }],
        }),
      )) as ApiClient
    const t = vi.fn((key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    )
    const deps: ActionDeps = {
      api,
      t,
      toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
      capabilities: fullAccessCapabilities,
    }
    const action = defineAction<WithDeps & { form: EditFormPort }, SaveOutcome>({
      name: 'save',
      steps: [formReset(), apiWrite(), formMapErrors()],
    })

    const run = await runAction(action, { deps, form })

    expect(run.ok && run.result?.failure).toMatchObject({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      runId: 'run-9',
      step: 'content.save',
      details: { fields: [{ field: 'title', message: 'is required' }] },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.required' })
    expect(state.formError).toEqual(refusedFields({ title: 'validation.required' }))
  })
})

describe('formMapErrors on answers of a booted kestrel', () => {
  const blocks: BlockRow[] = [
    { id: 'b1', type: 'hero', props: { lead: 'Lead' } },
    { id: 'b2', type: 'hero', props: { heading: 5 } },
    { id: 'b3', type: 'section', props: {}, slots: { items: [{ id: 'b4', type: 'hero', props: {} }] } },
  ]
  const onBlocks = { blocksField: 'body', blocks }
  const reworded = (failure: SaveFailure): SaveFailure => ({ ...failure, message: 'the body does not fit its schema' })
  const withoutStructure = (failure: SaveFailure): SaveFailure => ({ ...failure, step: undefined, details: undefined })
  const blockErrorsOf = (state: { blockErrors?: BlockErrors }) =>
    Object.fromEntries(
      [...(state.blockErrors ?? [])].map(([id, list]) => [id, list.map(({ field, message }) => ({ field, message }))]),
    )
  const expectedBlocks = {
    b1: [{ field: 'heading', message: 'validation.required' }],
    b2: [{ field: 'heading', message: 'validation.required' }],
    b4: [{ field: 'heading', message: 'validation.required' }],
  }

  it('places the block problems of the schema check on their blocks, from the problems of the answer whatever its message says', () => {
    const state = runMapErrors(reworded(answeredFailure('blockSchema')), fullAccessCapabilities, onBlocks)
    expect(blockErrorsOf(state)).toEqual(expectedBlocks)
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_other',
      lines: ['b1', 'b2', 'b4'].map((id) => `${id}: validation.required`),
      places: ['b1', 'b2', 'b4'].map((label) => ({ label })),
      fix: 'editor.invalidFields.fix',
    })
  })

  it('names the blocks and says only once that a working copy was not published', () => {
    const heroes = [1, 2, 4].map((n) => `Hero (position ${n})`)
    const { form, state } = fakeForm({ ...onBlocks, blockPlaces: heroes })
    const t = vi.fn((key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    )
    const deps: ActionDeps = {
      api: fakeApiClient(),
      t,
      toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
      capabilities: fullAccessCapabilities,
    }

    showApplyFailure(deps, form, reworded(answeredFailure('blockSchema')))

    expect(state.formError).toEqual({
      message: 'workingCopy.applyFailed editor.invalidFields_other',
      lines: heroes.map((place) => `${place}: refused`),
      places: heroes.map((label) => ({ label })),
      fix: 'editor.invalidFields.fix',
      technical: [],
    })
  })

  it('places no block problem from the message when the answer carries neither step nor problems', () => {
    const state = runMapErrors(withoutStructure(answeredFailure('blockSchema')), fullAccessCapabilities, onBlocks)
    expect(blockErrorsOf(state)).toEqual({})
  })

  it('places the row problems of a repeater on their rows from the problems of the answer, not from the message', () => {
    const rows = {
      0: { fields: { label: 'validation.required' } },
      2: { fields: { children: { rows: { 0: { fields: { label: 'validation.required' } } } } } },
    }
    const options: FakeFormOptions = { collection: 'settings', repeater: 'navigation' }
    expect(
      runMapErrors(reworded(answeredFailure('navigationRows')), fullAccessCapabilities, options).rowErrors,
    ).toEqual({ navigation: rows })
    const fromText = runMapErrors(withoutStructure(answeredFailure('navigationRows')), fullAccessCapabilities, options)
    expect(fromText.rowErrors).toEqual({})
  })

  it('names a problem below a field that its own schema checks at that field, not at the part of its value', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      step: 'validate.check:pages.title',
      message: 'validate.check:pages.title: payload does not match schema (/to must NOT have fewer than 3 characters)',
      details: { problems: [{ path: '/to', message: 'must NOT have fewer than 3 characters' }] },
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.minLength:{"min":"3"}' })
    expect(state.formError).toEqual(refusedFields({ title: 'validation.minLength:{"min":"3"}' }))
  })

  it('names a problem below a block prop at that prop', () => {
    const state = runMapErrors(
      {
        status: 400,
        code: 'VALIDATION',
        retryable: false,
        step: 'validate.check:pages.body',
        message: 'validate.check:pages.body: payload does not match schema (/0/props/period/to must be number)',
        details: { problems: [{ path: '/0/props/period/to', message: 'must be number' }] },
      },
      fullAccessCapabilities,
      { blocksField: 'body', blocks: [{ id: 'b1', type: 'event', props: { period: { from: 2, to: 1 } } }] },
    )
    expect(
      [...(state.blockErrors ?? [])].map(([id, list]) => [id, list.map(({ field, path }) => ({ field, path }))]),
    ).toEqual([['b1', [{ field: 'period', path: ['to'] }]]])
  })

  const wrongType = 'field.media.typeNotAccepted:{"types":"media.accept.images","type":"PDF"}'
  const wrongTypeFix = 'field.media.typeNotAccepted.fix'
  const plainField = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
    type,
    required: false,
    unique: false,
    ...extra,
  })
  const files = plainField('media', { options: { multiple: true } })
  const panelFields = {
    title: plainField('text'),
    panels: plainField('repeater', {
      options: {
        fields: {
          picture: plainField('media'),
          card: plainField('card'),
          steps: plainField('repeater', { options: { fields: { files } } }),
        },
      },
    }),
  }

  it('marks the whole field of a declared type whose value holds a file of another type, also inside a row', () => {
    const refused = (field: string, path: (string | number)[]): SaveFailure => ({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      retryable: false,
      message: 'refused',
      details: { refs: [{ field, path, to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] }] },
    })
    const options = { fieldKeys: ['title', 'teaser', 'panels'], fields: { ...panelFields, teaser: plainField('card') } }
    const own = runMapErrors(refused('teaser', ['cover']), fullAccessCapabilities, options)
    expect(own.fieldErrors.teaser).toContain('field.media.typeNotAccepted')
    expect(own.rowErrors).toEqual({})
    expect(own.formError).toEqual(refusedFields({ teaser: wrongType }, wrongTypeFix))
    const listed = runMapErrors(refused('teaser', [0, 'cover']), fullAccessCapabilities, options)
    expect(listed.fieldErrors.teaser).toContain('field.media.typeNotAccepted')
    expect(listed.rowErrors).toEqual({})
    const inRow = runMapErrors(refused('panels', [1, 'card', 'cover']), fullAccessCapabilities, options)
    expect(inRow.rowErrors).toEqual({ panels: { 1: { fields: { card: own.fieldErrors.teaser } } } })
  })

  it('marks a file of another type at the field of its row, also in a list of files and below a nested row', () => {
    const at = (path: (string | number)[]) => ({
      field: 'panels',
      path,
      to: 'media',
      id: 'm1',
      contentType: 'application/pdf',
      accept: ['image/*'],
    })
    const state = runMapErrors(
      {
        status: 400,
        code: 'MEDIA_TYPE_NOT_ACCEPTED',
        retryable: false,
        message: 'refused',
        details: { refs: [at([1, 'picture']), at([0, 'steps', 2, 'files', 3])] },
      },
      fullAccessCapabilities,
      { fields: { panels: list } },
    )
    const marked = runMapErrors({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      retryable: false,
      message: 'refused',
      details: { refs: [{ ...at([]), field: 'title' }] },
    }).fieldErrors.title
    expect(marked).toBeTruthy()
    expect(state.fieldErrors).toEqual({})
    expect(state.rowErrors).toEqual({
      panels: {
        0: { fields: { steps: { rows: { 2: { fields: { files: marked } } } } } },
        1: { fields: { picture: marked } },
      },
    })
  })

  it('names a file of another type than a media field accepts on that field and on the block prop, with the types the field takes', () => {
    const refusal = (ref: Record<string, unknown> & { field: string }): SaveFailure => ({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      retryable: false,
      message: 'pages: cover accepts only images',
      details: {
        fields: [{ field: ref.field, message: 'accepts only images' }],
        refs: [{ to: 'media', id: 'm1', ...ref }],
      },
    })
    const field = runMapErrors(
      refusal({ field: 'cover', contentType: 'application/pdf', accept: ['image/*'] }),
      fullAccessCapabilities,
      { fieldKeys: ['title', 'cover'] },
    )
    expect(field.fieldErrors.cover).toContain('field.media.typeNotAccepted')
    expect(field.fieldErrors.cover).toContain('PDF')
    expect(field.fieldErrors.cover).not.toContain('application/pdf')
    expect(field.formError).toEqual(refusedFields({ cover: wrongType }, wrongTypeFix))

    const block = runMapErrors(
      refusal({ field: 'body', path: [0, 'props', 'image'], contentType: 'application/pdf', accept: ['image/*'] }),
      fullAccessCapabilities,
      { blocksField: 'body', blocks: [{ id: 'b1', type: 'hero', props: { image: 'm1' } }] },
    )
    expect([...(block.blockErrors ?? [])].map(([id, list]) => [id, list.map(({ field }) => field)])).toEqual([
      ['b1', ['image']],
    ])
    expect(block.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_one',
      lines: [`b1: ${wrongType}`],
      places: [{ label: 'b1' }],
      fix: wrongTypeFix,
    })
  })

  it('gives the way out of the marked rows or blocks where the form knows one for all of them, else the general one', () => {
    const at = (field: string, path: (string | number)[]): SaveFailure => ({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      retryable: false,
      message: 'refused',
      details: { refs: [{ field, path, to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] }] },
    })
    const rows = { fieldKeys: ['title', 'panels'], fields: panelFields }
    const inBlock = { blocksField: 'body', blocks: [{ id: 'b1', type: 'hero', props: { image: 'm1' } }] }
    expect(fixOf(runMapErrors(at('panels', [1, 'picture']), fullAccessCapabilities, rows).formError)).toBe(wrongTypeFix)
    expect(fixOf(runMapErrors(at('body', [0, 'props', 'image']), fullAccessCapabilities, inBlock).formError)).toBe(
      wrongTypeFix,
    )
    expect(
      fixOf(
        runMapErrors(at('panels', [1, 'picture']), fullAccessCapabilities, { ...rows, blockPlaces: ['Hero'] })
          .formError,
      ),
    ).toBe('editor.invalidFields.fix')
  })

  describe('a text in HTML the server does not read', () => {
    const CAUSE = 'reason.markup.markup-too-deep:{"reason":"markup-too-deep"}'
    const FIX = 'reason.markup.markup-too-deep.fix'
    const refused = (path: string, extra: Record<string, unknown> = {}): SaveFailure => ({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      step: 'validate.sanitize:pages.x',
      message: 'validate/jsonschema: the HTML was not stored',
      details: { reason: 'markup-too-deep', field: path.split('/')[1], path, ...extra },
    })

    it('is marked at its block, at its row or at its field, with the fix once', () => {
      const block = runMapErrors(refused('/body/0/props/body'), fullAccessCapabilities, {
        blocksField: 'body',
        blocks: [{ id: 'b1', type: 'prose', props: { body: '' } }],
      })
      expect([...(block.blockErrors ?? [])].map(([id, list]) => [id, list.map(({ field }) => field)])).toEqual([
        ['b1', ['body']],
      ])
      expect(block.formError).toEqual({
        message: 'editor.notSaved editor.invalidFields_one',
        lines: [`b1: ${CAUSE}`],
        places: [{ label: 'b1' }],
        fix: FIX,
      })

      const row = runMapErrors(refused('/panels/1/steps/2/note'), fullAccessCapabilities, {
        fieldKeys: ['title', 'panels'],
        fields: {
          title: plainField('text'),
          panels: plainField('repeater', {
            options: {
              fields: { steps: plainField('repeater', { options: { fields: { note: plainField('richtext') } } }) },
            },
          }),
        },
      })
      expect(fixOf(row.formError)).toBe(FIX)

      const field = runMapErrors(refused('/intro'), fullAccessCapabilities, { fieldKeys: ['title', 'intro'] })
      expect(field.fieldErrors.intro).toContain(CAUSE)
      expect(row.rowErrors).toMatchObject({
        panels: { 1: { fields: { steps: { rows: { 2: { fields: { note: field.fieldErrors.intro } } } } } } },
      })
      expect(field.formError).toEqual(refusedFields({ intro: CAUSE }, FIX))
    })

    it('is named with its language where it stands in another one, and marks nothing here', () => {
      const options = {
        fieldKeys: ['title', 'intro'],
        fields: { title: plainField('text'), intro: plainField('richtext', { localized: true }) },
      }
      const other = runMapErrors(refused('/intro', { locale: 'en' }), fullAccessCapabilities, options)
      expect(other.fieldErrors).toEqual({})
      expect(other.formError).toMatchObject({
        lines: [`Intro (EN): ${CAUSE}`],
        places: [{ label: 'Intro (EN)', locale: 'en' }],
        fix: FIX,
      })
      expect(
        runMapErrors(refused('/intro', { locale: 'de' }), fullAccessCapabilities, options).fieldErrors.intro,
      ).toContain(CAUSE)
    })

    it('is listed where the form has no such place', () => {
      const gone = runMapErrors(refused('/body/7/props/body'), fullAccessCapabilities, {
        blocksField: 'body',
        blocks: [{ id: 'b1', type: 'prose', props: { body: '' } }],
      })
      expect(plainText(gone.formError)).toContain(CAUSE)
      expect(gone.blockErrors?.size ?? 0).toBe(0)
    })
  })

  it('names the types a media field takes and the type of the file in the admin language', () => {
    const state = runMapErrorsIn(en, {
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      retryable: false,
      message: 'refused',
      details: {
        refs: [{ field: 'title', to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] }],
      },
    })
    expect(state.fieldErrors.title).toBe(
      `${en['field.media.typeNotAccepted'].replace('{types}', 'images').replace('{type}', 'PDF')}\n${en['fix.label']}: ${en['field.media.typeNotAccepted.fix']}`,
    )
    expect(state.fieldErrors.title).not.toContain('application/pdf')
    expect(
      runMapErrorsIn(en, {
        status: 400,
        code: 'MEDIA_TYPE_NOT_ACCEPTED',
        retryable: false,
        message: 'refused',
        details: {
          refs: [
            { field: 'title', to: 'media', id: 'm1', contentType: 'application/x-unknown-thing', accept: ['image/*'] },
          ],
        },
      }).fieldErrors.title,
    ).toContain('the file is File.')
  })

  it('places a malformed redirect rule on its row from the problems of the schema check', () => {
    const state = runMapErrors(reworded(answeredFailure('redirectSchema')), fullAccessCapabilities, {
      collection: 'redirects',
      repeater: 'rules',
    })
    expect(state.rowErrors).toEqual({ rules: { 0: { fields: { from: 'validation.required' } } } })
  })

  it('places a rejected redirect rule on its row from the details of the answer', () => {
    const state = runMapErrors(answeredFailure('redirectRule'), fullAccessCapabilities, {
      collection: 'redirects',
      repeater: 'rules',
    })
    expect(Object.keys(state.rowErrors.rules ?? {})).toEqual(['1'])
  })

  it('recognises an unknown property of the block schema check and of the content model check from the answer', () => {
    expect(hasAdditionalPropertiesProblem(answeredFailure('blockUnknownProperty').details)).toBe(true)
    expect(hasAdditionalPropertiesProblem(answeredFailure('unknownField').details)).toBe(true)
  })

  it('names the unknown property of a block in the admin text, without the backend wording', () => {
    const state = runMapErrors(answeredFailure('blockUnknownProperty'), fullAccessCapabilities, {
      blocksField: 'body',
      blocks: [{ id: 'b1', type: 'prose', props: {} }],
    })
    expect(state.blockErrors?.get('b1')).toEqual([
      { field: undefined, message: 'editor.unknownBlockProperty_one:{"fields":"colour","n":1}', path: undefined },
    ])
    expect(JSON.stringify([...(state.blockErrors ?? [])])).not.toContain('unexpected property')
  })

  it('words a slug that starts with a locale code in the admin language, from the answer as it is', () => {
    const state = runMapErrors(answeredFailure('pathLocale'))
    expect(state.fieldErrors).toEqual({ slug: 'field.slug.locale:{"slug":"en"}\nfix.label: field.slug.taken.fix' })
  })

  it('words a slug that starts with a locale code from the reason of the field error, whatever its message says', () => {
    const failure = answeredFailure('pathLocale')
    const state = runMapErrors({
      ...failure,
      message: 'refused',
      details: {
        fields: [{ field: 'slug', message: 'refused', reason: 'locale', path: '/en', locale: 'de', segment: 'en' }],
      },
    })
    expect(state.fieldErrors).toEqual({ slug: 'field.slug.locale:{"slug":"en"}\nfix.label: field.slug.taken.fix' })
  })

  it('words a reserved path from the reason of the field error', () => {
    const state = runMapErrors({
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      details: {
        fields: [
          {
            field: 'slug',
            message: 'refused',
            reason: 'reserved',
            path: '/admin/team',
            locale: 'de',
            reservedPath: '/admin',
          },
        ],
      },
    })
    expect(state.fieldErrors).toEqual({
      slug: 'field.slug.reason.reserved:{"path":"/admin/team","reserved":"/admin"}\nfix.label: field.slug.taken.fix',
    })
  })

  it('names the holder of a taken path from the answer as it is, and only the path once its title is hidden', () => {
    expect(runMapErrors(answeredFailure('pathTaken')).fieldErrors).toEqual({
      slug: 'field.slug.taken:{"path":"/plan","locale":"DE","label":"Launch plan"}\nfix.label: field.slug.taken.fix',
    })
    expect(
      runMapErrors(
        answeredFailure('pathTakenHidden'),
        capabilityResolver({
          ...fullAccessSchema,
          collections: fullAccessSchema.collections.map((c) => (c.name === 'blog' ? { ...c, capabilities: {} } : c)),
        }),
      ).fieldErrors,
    ).toEqual({ slug: 'editor.pathTaken:{"path":"/plan","locale":"DE"}\nfix.label: field.slug.taken.fix' })
  })

  it('shows the banner of a path problem in the warning tone, and any other failure in the error tone', () => {
    const taken = runMapErrors(answeredFailure('pathTaken'))
    expect(taken.tone).toBe('warning')
    expect(taken.fieldErrors.slug).toBeDefined()
    expect(runMapErrors(answeredFailure('unknownField')).tone).toBe('error')
  })

  it('words several unknown properties in the plural', () => {
    const failure: SaveFailure = {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      details: {
        problems: [],
        unknownProperties: [
          { path: '$', property: 'a' },
          { path: '$', property: 'b' },
        ],
      },
    }
    expect(runMapErrors(failure).formError).toBe(
      referencedFailure('editor.unknownFieldSent_other:{"fields":"a, b","n":2}', 400),
    )
  })

  it('finds the conflict of a taken path by the path and locale of the field error, whatever its message says', () => {
    const failure = answeredFailure('pathTakenHidden')
    const conflicts = failure.details?.conflicts ?? []
    const state = runMapErrors({
      ...failure,
      message: 'refused',
      details: {
        conflicts: conflicts.map((c) => ({ ...c, label: 'Launch plan' })),
        fields: [{ field: 'slug', message: 'refused', reason: 'taken', path: '/plan', locale: 'de' }],
      },
    })
    expect(state.fieldErrors).toEqual({
      slug: 'field.slug.taken:{"path":"/plan","locale":"DE","label":"Launch plan"}\nfix.label: field.slug.taken.fix',
    })
  })
})

describe('formMapErrors on a refused block alias', () => {
  const blocks: BlockRow[] = [
    { id: 'b1', type: 'hero', props: {} },
    { id: 'b2', type: 'columns', props: {}, slots: { left: [{ id: 'b3', type: 'hero', props: {} }] } },
  ]
  const options = { blocks, blocksField: 'body', fieldKeys: ['title', 'body', 'blockAliases'] }
  const aliasOf = (state: { blockErrors?: BlockErrors }) =>
    Object.fromEntries(
      [...(state.blockErrors ?? [])].map(([id, list]) => [id, list.map(({ alias, field }) => ({ alias, field }))]),
    )

  it('marks the refusal of the schema check on blockAliases as the alias error of the block it names', () => {
    const failure: SaveFailure = {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      step: 'validate.check:pages.blockAliases',
      details: { problems: [{ path: '/de/b3', message: 'must NOT have more than 200 characters' }] },
    }
    const state = runMapErrors(failure, fullAccessCapabilities, options)
    expect(aliasOf(state)).toEqual({ b3: [{ alias: true, field: undefined }] })
    expect(state.fieldErrors).toEqual({})
  })

  it('hands the whole refusal to the generic form error when one of its problems names no block of the page', () => {
    const failure: SaveFailure = {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      step: 'validate.check:pages.blockAliases',
      details: {
        problems: [
          { path: '/de/b3', message: 'too long' },
          { path: '/de', message: 'must be object' },
        ],
      },
    }
    const state = runMapErrors(failure, fullAccessCapabilities, options)
    expect(aliasOf(state)).toEqual({ b3: [{ alias: true, field: undefined }] })
    expect(state.formError).not.toBe('')
    expect(state.fieldErrors.blockAliases).toBeDefined()
  })

  it('leaves a refusal naming no block of the page, or a collection without block aliases, alone', () => {
    const unknown: SaveFailure = {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      step: 'validate.check:pages.blockAliases',
      details: { problems: [{ path: '/de/zz', message: 'too long' }] },
    }
    expect(runMapErrors(unknown, fullAccessCapabilities, options).blockErrors).toBeUndefined()
    const known: SaveFailure = {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'refused',
      step: 'validate.check:pages.blockAliases',
      details: { problems: [{ path: '/de/b1', message: 'too long' }] },
    }
    expect(runMapErrors(known, fullAccessCapabilities, { blocks, blocksField: 'body' }).blockErrors).toBeUndefined()
  })
})

describe('a value the server refuses without a known reason', () => {
  const failure = (path: string, message: string, extra: Record<string, unknown> = {}): SaveFailure => ({
    status: 400,
    code: 'VALIDATION',
    retryable: false,
    step: `validate.check:pages.${path}`,
    message: 'refused',
    requestId: 'run-7',
    details: { problems: [{ path: '/', message }] },
    ...extra,
  })

  it('reads as one general sentence at the field, and the server text once in the form notice', () => {
    const state = runMapErrors(failure('title', 'must be a valid title'))
    expect(state.fieldErrors).toEqual({ title: 'validation.refused' })
    expect(state.formError).toMatchObject(refusedFields({ title: 'validation.refused' }, 'reason.details.editor'))
    expect(state.tone).toBe('error')
    expect(technicalOf(state.formError).map((part) => part.errorId)).toEqual(['run-7'])
  })

  it('does the same for a block prop', () => {
    const state = runMapErrors(
      {
        status: 400,
        code: 'VALIDATION',
        retryable: false,
        step: 'validate.check:pages.body',
        message: 'refused',
        details: { problems: [{ path: '/0/props/period', message: 'ends before it starts' }] },
      },
      fullAccessCapabilities,
      { blocksField: 'body', blocks: [{ id: 'b1', type: 'event', props: {} }] },
    )
    expect([...(state.blockErrors ?? [])].map(([, list]) => list.map((entry) => entry.message))).toEqual([
      ['validation.refused'],
    ])
    expect(state.formError).toMatchObject({ fix: 'reason.details.editor' })
  })

  it('does the same for a repeater row', () => {
    const state = runMapErrors(
      { status: 400, code: 'VALIDATION', retryable: false, message: 'settings: Row 2: from is not allowed here' },
      fullAccessCapabilities,
      { collection: 'settings', repeater: 'navigation' },
    )
    expect(state.rowErrors).toEqual({ navigation: { 1: 'validation.rowRefused' } })
    expect(state.formError).toMatchObject({ fix: 'reason.details.editor', places: [{ pointer: '/navigation/1' }] })
  })
})

describe('formMapErrors, a refusal that marks fields of the page', () => {
  const refused = (fields: { field: string; message: string }[]) =>
    runMapErrors({ status: 400, code: 'VALIDATION', retryable: false, message: 'pages: invalid', details: { fields } })

  it('says that nothing was saved and leads to each marked field by its name, with the words it shows', () => {
    const required = 'validation.required'
    const one = refused([{ field: 'title', message: 'required' }])
    expect(one.formError).toEqual(refusedFields({ title: required }))
    expect(one.tone).toBe('warning')
    expect(
      refused([
        { field: 'title', message: 'required' },
        { field: 'slug', message: 'required' },
      ]).formError,
    ).toEqual(refusedFields({ title: required, slug: required }))
  })

  it('asks for no correction, as an error, where the server gave no reason for any marked field', () => {
    const none = 'validation.refused'
    const one = refused([{ field: 'title', message: 'is reserved' }])
    expect(one.formError).toEqual({ ...refusedFields({ title: none }, 'reason.details.editor'), unworded: 'part' })
    expect(one.tone).toBe('error')
    expect(
      refused([
        { field: 'title', message: 'is reserved' },
        { field: 'slug', message: 'is reserved' },
      ]).formError,
    ).toEqual({ ...refusedFields({ title: none, slug: none }, 'reason.details.editor'), unworded: 'part' })
  })

  it('names a refused file of a field, of a row and of a block in one list', () => {
    const at = (field: string, path: (string | number)[]) => ({
      field,
      path,
      to: 'media',
      id: 'm1',
      contentType: 'application/pdf',
      accept: ['image/*'],
    })
    const state = runMapErrors(
      {
        status: 400,
        code: 'MEDIA_TYPE_NOT_ACCEPTED',
        retryable: false,
        message: 'refused',
        details: { refs: [at('body', [0, 'props', 'image']), at('panels', [1, 'picture']), at('cover', [])] },
      },
      fullAccessCapabilities,
      {
        fields: { cover: field('media'), panels: list },
        blocksField: 'body',
        blocks: [{ id: 'b1', type: 'hero', props: { image: 'm1' } }],
        blockPlaces: ['Hero'],
      },
    )
    expect(messageOf(state.formError)).toBe('editor.notSaved editor.invalidFields_other')
    expect(state.formError).toMatchObject({
      places: [{ pointer: '/cover' }, { pointer: '/panels/1/picture' }, { label: 'Hero' }],
    })
  })

  it('keeps asking for a correction where one of the marked fields has words', () => {
    expect(
      refused([
        { field: 'title', message: 'required' },
        { field: 'slug', message: 'is reserved' },
      ]).formError,
    ).toEqual({
      ...refusedFields(
        { title: 'validation.required', slug: 'validation.refused' },
        'editor.invalidFields.fix reason.details.editor',
      ),
      unworded: 'part',
    })
  })
})

describe('formMapErrors, a refusal that marks rows or blocks', () => {
  const both = 'editor.invalidFields.fix reason.details.editor'
  const blocks: BlockRow[] = [
    { id: 'b1', type: 'hero', props: {} },
    { id: 'b2', type: 'event', props: {} },
  ]
  const onBlocks = (problems: { path: string; message: string }[]) =>
    runMapErrors(
      {
        status: 400,
        code: 'VALIDATION',
        retryable: false,
        step: 'validate.check:pages.body',
        message: 'refused',
        details: { problems },
      },
      fullAccessCapabilities,
      { blocksField: 'body', blocks },
    )
  const onRows = (problems: { path: string; message: string }[]) =>
    runMapErrors(
      {
        status: 400,
        code: 'VALIDATION',
        retryable: false,
        step: 'validate.check:redirects.rules',
        message: 'refused',
        details: { problems },
      },
      fullAccessCapabilities,
      { collection: 'redirects', repeater: 'rules' },
    )
  const worded = { path: '/0/props/heading', message: 'must NOT have fewer than 1 characters' }
  const unknown = { path: '/1/props/period', message: 'ends before it starts' }
  const emptyFrom = { path: '/5/from', message: 'must NOT have fewer than 1 characters' }
  const reservedTo = { path: '/7/to', message: 'is reserved by the house style' }

  it('keeps the advice for the marked fields where only part of a block refusal has no words, followed by whom to ask', () => {
    const state = onBlocks([worded, unknown])
    expect(state.formError).toMatchObject({ fix: both })
    expect(state.tone).toBe('warning')
  })

  it('only says whom to ask, as an error, where no marked block problem has words', () => {
    const state = onBlocks([unknown])
    expect(state.formError).toMatchObject({ fix: 'reason.details.editor' })
    expect(state.tone).toBe('error')
  })

  it('names the marked rows and fields as places to lead to, as a block refusal does', () => {
    const state = onRows([emptyFrom])
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.invalidFields_one',
      lines: ['/rules/5/from: validation.required'],
      fix: 'editor.invalidFields.fix_one',
      places: [{ label: '/rules/5/from', pointer: '/rules/5/from' }],
    })
    expect(state.tone).toBe('warning')
  })

  it('gives the number of places by its list alone, and adds whom to ask where one of the named problems has no words', () => {
    const state = onRows([emptyFrom, reservedTo])
    expect(messageOf(state.formError)).toBe('editor.notSaved editor.invalidFields_other')
    expect(state.formError).toMatchObject({ fix: both })
    expect(state.tone).toBe('warning')
  })

  it('reads as an error that only says whom to ask where no marked row has words', () => {
    const state = onRows([reservedTo])
    expect(messageOf(state.formError)).toBe('editor.notSaved editor.invalidFields_one')
    expect(state.formError).toMatchObject({ fix: 'reason.details.editor' })
    expect(state.tone).toBe('error')
  })

  describe('where the server found more problems than it lists', () => {
    const listing = (more: ApiErrorDetails) =>
      linesOf(
        runMapErrors(
          {
            status: 400,
            code: 'VALIDATION',
            retryable: false,
            step: 'validate.check:redirects.rules',
            message: 'refused',
            details: { problems: [emptyFrom], ...more },
          },
          fullAccessCapabilities,
          { collection: 'redirects', repeater: 'rules' },
        ).formError,
      )

    it('says after the places how many are not marked in the form', () => {
      expect(listing({ problemsTotal: 341 })).toEqual([
        '/rules/5/from: validation.required',
        'editor.unmarkedErrors_other:{"n":"340"}',
      ])
      expect(listing({ problemsTotal: 2 })).toEqual([
        '/rules/5/from: validation.required',
        'editor.unmarkedErrors_one:{"n":"1"}',
      ])
    })

    it('says "at least" where the server stopped counting', () => {
      expect(listing({ problemsTotal: 20_000, problemsTotalIsAtLeast: true })).toEqual([
        '/rules/5/from: validation.required',
        'editor.unmarkedErrorsAtLeast_other:{"n":"19,999"}',
      ])
    })

    it('says in the fix that the save is to be made again, so that more errors may follow', () => {
      const refusedRows = (more: ApiErrorDetails, problems = [emptyFrom]) =>
        runMapErrors(
          {
            status: 400,
            code: 'VALIDATION',
            retryable: false,
            step: 'validate.check:redirects.rules',
            message: 'refused',
            details: { problems, ...more },
          },
          fullAccessCapabilities,
          { collection: 'redirects', repeater: 'rules' },
        ).formError
      expect(refusedRows({ problemsTotal: 2 })).toMatchObject({ fix: 'editor.invalidFields.fixAgain_one' })
      expect(refusedRows({ problemsTotal: 4 }, [emptyFrom, reservedTo])).toMatchObject({
        fix: 'editor.invalidFields.fixAgain reason.details.editor',
      })
      expect(refusedRows({})).toMatchObject({ fix: 'editor.invalidFields.fix_one' })
    })

    it('says nothing where the answer lists them all', () => {
      expect(listing({ problemsTotal: 1 })).toEqual(['/rules/5/from: validation.required'])
      expect(listing({})).toEqual(['/rules/5/from: validation.required'])
    })
  })
})

describe('formMapErrors on a list in a block', () => {
  const options: FakeFormOptions = {
    fields: { body: field('blocks') },
    blocksField: 'body',
    blocks: [{ id: 'b1', type: 'cards', props: {} }],
    blockDefs: [{ name: 'cards', fields: { items: field('repeater', linked) } }],
  }
  const marks = (state: ReturnType<typeof runMapErrors>) =>
    [...(state.blockErrors ?? [])].map(([id, errors]) => [id, blockRowErrors(errors)])

  it('marks the field of a row whose value holds the refused part', () => {
    const state = runMapErrors(answeredFailure('blockRowLink'), fullAccessCapabilities, options)
    expect(marks(state)).toEqual([
      ['b1', { items: { 0: { fields: { link: 'validation.linkAddress\nfix.label: validation.linkAddress.fix' } } } }],
    ])
  })

  it('marks no row where the block lacks the field the path leads to, and names the row', () => {
    const answer = answeredFailure('blockRowLink')
    const state = runMapErrors(
      {
        ...answer,
        details: { problems: [{ path: '/0/props/items/0/colour', message: 'must NOT have more than 12 characters' }] },
      },
      fullAccessCapabilities,
      options,
    )
    expect(marks(state)).toEqual([])
    expect(state.fieldErrors).toEqual({})
    expect(linesOf(state.formError)).toEqual([
      expect.stringMatching(/^editor\.refusedPlace\.beyond:.*Cards.* › Items › gaps\.row.*: validation\.maxLength/),
    ])
  })

  it('names the blocks field where the form has no such block', () => {
    const state = runMapErrors(
      {
        ...answeredFailure('blockRowLink'),
        details: { problems: [{ path: '/7/props/items', message: 'must be array' }] },
      },
      fullAccessCapabilities,
      options,
    )
    expect(marks(state)).toEqual([])
    expect(linesOf(state.formError)).toEqual([
      expect.stringMatching(/^editor\.refusedPlace\.beyond:\{"place":"Body"\}: /),
    ])
  })
})

describe('formMapErrors on a form with several lists', () => {
  const lists = { facts: list, links: list }
  const tooLong = 'validation.maxLength:{"max":"12"}'
  const marked = {
    1: { fields: { label: tooLong } },
    2: { fields: { steps: { rows: { 1: { fields: { title: tooLong } } } } } },
  }
  const refusal = (extra: Partial<SaveFailure>): SaveFailure => ({
    status: 400,
    code: 'VALIDATION',
    retryable: false,
    message: 'refused',
    ...extra,
  })
  const lost = (place: string) => ({
    message: 'editor.notSaved editor.refusedPlace_one:{"n":1}',
    lines: [`${place}: ${tooLong}`],
    places: [{ label: place }],
  })
  const beyond = (place: string) => `editor.refusedPlace.beyond:${JSON.stringify({ place })}`
  const row = (n: number) => `gaps.row:${JSON.stringify({ n })}`

  it.each([
    ['page settings', 'pageRows', { collection: 'pages', fields: lists, blocksField: 'body' }],
    ['a collection entry', 'entryRows', { collection: 'exhibits', fields: lists }],
    ['a single collection', 'singleRows', { collection: 'imprint', fields: lists }],
    [
      'the settings',
      'settingsRows',
      { collection: 'settings', fields: { navigation: repeaters.navigation, links: list } },
    ],
  ] as const)('marks the rows of the list the answer names, also a row within a row: %s', (_, answer, options) => {
    const state = runMapErrors(answeredFailure(answer), fullAccessCapabilities, options)
    expect(state.rowErrors).toEqual({ links: marked })
    expect(state.fieldErrors).toEqual({})
    expect(state.formError).toMatchObject({
      places: [{ pointer: '/links/1/label' }, { pointer: '/links/2/steps/1/title' }],
    })
  })

  it('marks a file of another type in the list the answer names', () => {
    const state = runMapErrors(answeredFailure('pageRowFile'), fullAccessCapabilities, { fields: lists })
    expect(Object.keys(state.rowErrors)).toEqual(['links'])
    expect(rowProblems('/links', state.rowErrors.links ?? {})).toMatchObject([{ pointer: '/links/1/picture' }])
    expect(state.formError).toMatchObject({ places: [{ pointer: '/links/1/picture' }] })
  })

  it('marks the field of a row whose value holds the refused part', () => {
    const state = runMapErrors(answeredFailure('navigationLink'), fullAccessCapabilities, {
      collection: 'settings',
      repeater: 'navigation',
    })
    expect(state.rowErrors).toEqual({
      navigation: { 0: { fields: { link: 'validation.linkAddress\nfix.label: validation.linkAddress.fix' } } },
    })
    expect(state.formError).toMatchObject({ places: [{ pointer: '/navigation/0/link' }] })
  })

  it('marks the rules of the redirects beside another list', () => {
    const options = { collection: 'redirects', fields: { facts: list, rules: repeaters.rules } }
    expect(
      Object.keys(runMapErrors(answeredFailure('redirectRule'), fullAccessCapabilities, options).rowErrors),
    ).toEqual(['rules'])
    expect(runMapErrors(answeredFailure('redirectSchema'), fullAccessCapabilities, options).rowErrors).toEqual({
      rules: { 0: { fields: { from: 'validation.required' } } },
    })
  })

  it('marks the list a step names for an answer that only counts rows', () => {
    const state = runMapErrors(
      refusal({ step: 'rows.check:pages.links', message: 'pages: Row 2: from is not allowed here' }),
      fullAccessCapabilities,
      { fields: lists },
    )
    expect(state.rowErrors).toEqual({ links: { 1: 'validation.rowRefused' } })
  })

  it('names a row the list does not have without a mark', () => {
    for (const options of [
      { fields: { links: list }, values: { links: [{}] } },
      { fields: lists, values: { facts: [{}, {}, {}, {}, {}], links: [{}] } },
    ]) {
      const state = runMapErrors(
        refusal({ step: 'rows.check:pages.links', message: 'pages: Row 5: from is not allowed here' }),
        fullAccessCapabilities,
        options,
      )
      expect(state.rowErrors).toEqual({})
      expect(state.formError).toMatchObject({
        message: 'editor.notSaved editor.refusedPlace_one:{"n":1}',
        lines: [`Links › ${row(5)}: editor.refusedPlace.rowGone`],
        unworded: 'part',
      })
    }
    const rule = runMapErrors(
      refusal({ message: 'redirects: Row 5: from is required', details: { row: 5, field: 'from', reason: 'blank' } }),
      fullAccessCapabilities,
      { collection: 'redirects', repeater: 'rules', values: { rules: [{}] } },
    )
    expect(rule.rowErrors).toEqual({})
  })

  it('marks nothing and names the lists a row may be in where the answer does not say which one it counts', () => {
    for (const [options, line] of [
      [{ fields: lists }, `Facts › ${row(2)} or Links › ${row(2)}`],
      [{ fields: { links: list }, blocksField: 'body' }, `Links › ${row(2)}`],
      [
        {
          fields: { links: list, body: field('blocks') },
          blocksField: 'body',
          blocks: ['b1', 'b2'].map((id) => ({ id, type: 'cards', props: {} })),
        },
        `Links › ${row(2)}`,
      ],
    ] as const satisfies [FakeFormOptions, string][]) {
      const state = runMapErrors(
        refusal({ message: 'pages: Row 2: from is not allowed here' }),
        fullAccessCapabilities,
        options,
      )
      expect(state.rowErrors).toEqual({})
      expect(state.fieldErrors).toEqual({})
      expect(state.formError).toEqual({
        message: 'editor.notSaved editor.refusedRow_one:{"n":1}',
        lines: [`${line}: validation.rowRefused`],
        places: [{ label: line }],
        fix: 'editor.refusedRow.fix_one reason.details.editor',
        unworded: 'part',
      })
      expect(state.tone).toBe('error')
    }
  })

  it('counts the rows, not what is wrong in them', () => {
    const problems = ['/1/label', '/1/picture', '/2/label'].map((path) => ({
      path,
      message: 'must NOT have more than 12 characters',
    }))
    const at = (count: number) =>
      runMapErrors(refusal({ details: { problems: problems.slice(0, count) } }), fullAccessCapabilities, {
        fields: lists,
      }).formError
    expect(at(2)).toMatchObject({
      message: 'editor.notSaved editor.refusedRow_one:{"n":1}',
      fix: 'editor.refusedRow.fix_one',
    })
    expect(at(3)).toMatchObject({
      message: 'editor.notSaved editor.refusedRow_other:{"n":2}',
      fix: 'editor.refusedRow.fix',
    })
  })

  it('names no list that has fewer rows than the answer counts', () => {
    const state = runMapErrors(refusal({ message: 'pages: Row 2: from is not allowed here' }), fullAccessCapabilities, {
      fields: lists,
      values: { facts: [{}], links: [{}, {}] },
    })
    expect(state.formError).toMatchObject({ lines: [`Links › ${row(2)}: validation.rowRefused`] })
  })

  it('names the row alone where more lists come into question than a notice names', () => {
    const state = runMapErrors(refusal({ message: 'pages: Row 2: from is not allowed here' }), fullAccessCapabilities, {
      fields: { ...lists, more: list, others: list },
    })
    expect(state.formError).toMatchObject({ lines: [`${row(2)}: validation.rowRefused`] })
  })

  it('marks nothing and names the part of the way the form knows where it lacks the field', () => {
    const at = (path: string, step = 'validate.check:pages.links') =>
      runMapErrors(
        refusal({ step, details: { problems: [{ path, message: 'must NOT have more than 12 characters' }] } }),
        fullAccessCapabilities,
        { fields: lists },
      )
    for (const [state, place] of [
      [at('/1/colour'), beyond(`Links › ${row(2)}`)],
      [at('/2/steps/1/colour'), beyond(`Links › ${row(3)} › Steps › ${row(2)}`)],
      [at('/1/label', 'validate.check:pages.notes'), 'editor.refusedPlace.unknown'],
    ] as const) {
      expect(state.rowErrors).toEqual({})
      expect(state.fieldErrors).toEqual({})
      expect(state.formError).toEqual({ ...lost(place), fix: 'reason.details.editor', unworded: 'part' })
      expect(state.tone).toBe('error')
    }
  })

  it('names the lists that have the place where neither the step nor the path names a field', () => {
    const at = (path: string, fields: Record<string, SerializedField> = lists) =>
      runMapErrors(
        refusal({
          step: 'rows.check',
          details: { problems: [{ path, message: 'must NOT have more than 12 characters' }] },
        }),
        fullAccessCapabilities,
        { fields },
      )
    const label = `${row(2)} › Label`
    expect(at('/1/label').rowErrors).toEqual({})
    expect(at('/1/label').formError).toEqual({
      message: 'editor.notSaved editor.refusedRow_one:{"n":1}',
      lines: [`Facts › ${label} or Links › ${label}: ${tooLong}`],
      places: [{ label: `Facts › ${label} or Links › ${label}` }],
      fix: 'editor.refusedRow.fix_one',
    })
    expect(at('/1/label').tone).toBe('warning')
    expect(at('/1/label', { ...lists, facts: field('repeater', {}) }).formError).toMatchObject({
      lines: [`Links › ${label}: ${tooLong}`],
    })
    expect(at('/1/colour').formError).toEqual({
      ...lost(beyond(row(2))),
      fix: 'reason.details.editor',
      unworded: 'part',
    })
  })

  it('names what the form knows of the way to a file whose place it lacks', () => {
    const ref = (field: string, path: (string | number)[]) => ({
      field,
      path,
      to: 'media',
      id: 'm1',
      contentType: 'application/pdf',
      accept: ['image/*'],
    })
    const refs = [ref('notes', [0, 'picture']), ref('links', [1, 'photo']), ref('body', [4, 'props', 'image'])]
    const state = runMapErrors(
      refusal({ code: 'MEDIA_TYPE_NOT_ACCEPTED', details: { refs } }),
      fullAccessCapabilities,
      { fields: { ...lists, body: field('blocks') }, blocksField: 'body' },
    )
    expect(state.rowErrors).toEqual({})
    expect(linesOf(state.formError).map((line) => line.replace(/: field\.media.*$/, ''))).toEqual([
      'editor.refusedPlace.unknown',
      beyond(`Links › ${row(2)}`),
      beyond('Body'),
    ])
  })

  it('counts places that read alike once, as it lists them', () => {
    const problem = (path: string) => ({ path, message: 'must NOT have more than 12 characters' })
    const state = runMapErrors(
      refusal({
        step: 'validate.check:pages.links',
        details: { problems: [problem('/1/colour'), problem('/1/shape')] },
      }),
      fullAccessCapabilities,
      { fields: lists },
    )
    expect(state.formError).toMatchObject({
      message: 'editor.notSaved editor.refusedPlace_one:{"n":1}',
      lines: [`${beyond(`Links › ${row(2)}`)}: ${tooLong}`],
    })
  })

  it('lists what it could not place after what it marks, and counts what is left', () => {
    const problem = (path: string) => ({ path, message: 'must NOT have more than 12 characters' })
    const state = runMapErrors(
      refusal({
        step: 'validate.check:pages.links',
        details: {
          problems: [
            problem('/1/label'),
            problem('/1/colour'),
            problem('/2/colour'),
            problem('/3/colour'),
            problem('/4/colour'),
            problem('/5/colour'),
          ],
        },
      }),
      fullAccessCapabilities,
      { fields: lists },
    )
    expect(state.rowErrors).toEqual({ links: { 1: { fields: { label: tooLong } } } })
    expect(state.formError).toEqual({
      message: 'editor.notSaved editor.refusedPlace_other:{"n":6}',
      lines: [
        `/links/1/label: ${tooLong}`,
        ...[2, 3].map((n) => `${beyond(`Links › ${row(n)}`)}: ${tooLong}`),
        'gaps.rest:{"n":3}',
      ],
      fix: 'editor.invalidFields.fix_one reason.details.editor',
      places: [
        { label: '/links/1/label', pointer: '/links/1/label' },
        ...[2, 3].map((n) => ({ label: beyond(`Links › ${row(n)}`) })),
      ],
      unworded: 'part',
    })
    expect(state.tone).toBe('warning')
  })
})

describe('the notice of a form with invalid fields', () => {
  it('names each field as a place to lead to', async () => {
    const { form, state } = fakeForm()
    form.validateAll = () => {
      form.setFieldError('slug', 'too long')
      form.setFieldError('title', 'too short')
      return false
    }
    const run = defineAction<Input, SaveOutcome>({ name: 'validate', steps: [formReset(), formValidate()] })

    const t = (key: string, values?: object) => (values === undefined ? key : `${key}:${JSON.stringify(values)}`)
    const deps: ActionDeps = {
      api: fakeApiClient(),
      t,
      toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
      capabilities: fullAccessCapabilities,
    }
    await runAction(run, { deps, form })

    expect(messageOf(state.formError)).toBe('editor.notSaved editor.invalidFields_other')
    expect(linesOf(state.formError)).toEqual(['Slug: too long', 'Title: too short'])
    expect(state.formError).toMatchObject({
      places: [
        { label: 'Slug', pointer: '/slug' },
        { label: 'Title', pointer: '/title' },
      ],
    })
  })
})
