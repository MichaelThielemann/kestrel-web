import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { noConflict } from '../__fixtures__/conflict-port'
import { describe, expect, it, vi } from 'vitest'
import type { ActionContext } from '#kestrel-core/app/utils/actions'
import type { ApiFieldError } from '#kestrel-admin/types/api'
import type { ActionDeps, ApiClient, EditFormPort, SaveFailure, SaveOutcome, WithDeps } from '../types'
import type { ApiRoute } from '../../utils/capabilities'
import { answeredFailure } from '../__fixtures__/error-answers'
import { fullAccessCapabilities } from '../__fixtures__/fake-deps'
import { formMapErrors } from './form'
import type { DisplayText } from '../../utils/display-text'

type Input = WithDeps & { form: EditFormPort }

function run(failure: SaveFailure) {
  const state: { formError: DisplayText, fieldErrors: Record<string, string>, reasons: Record<string, string | undefined>, tone?: string } = { formError: '', fieldErrors: {}, reasons: {} }
  const form: EditFormPort = {
    collection: 'pages',
    id: 'p1',
    mode: 'multi',
    deliveryEnabled: false,
    hasDelivery: false,
    workflow: () => undefined,
    status: () => '',
    saving: () => false,
    blocksField: () => '',
    fieldKeys: () => ['title', 'slug', 'parent'],
    dirtyKeys: () => ['slug'],
    bodyFor: () => ({}),
    blocks: () => [],
    repeaterField: () => null,
    formError: () => state.formError,
    formErrorTone: () => 'error',
    setField: () => {},
    clearErrors: () => {},
    setFieldError: (name, message, reason) => { state.fieldErrors[name] = message; state.reasons[name] = reason },
    setRowErrors: () => {},
    setBlockErrors: () => {},
    setFormError: (message, tone) => { state.formError = message; state.tone = tone },
    setSessionExpired: () => {},
    sessionExpired: () => false,
    setSaving: () => {},
    validateAll: () => true,
    validateBlocks: () => 0,
    limitsBlock: () => false,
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
  const api: ApiClient = <T>(_route: ApiRoute): Promise<T> => { throw new Error('api should not be called') }
  const t = vi.fn((key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key))
  const deps: ActionDeps = { api, t, toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() }, capabilities: fullAccessCapabilities }
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps, form },
    result: { record: null, events: null, failure, failed: true },
    fail: () => { throw new Error('unexpected fail') },
    done: () => { throw new Error('unexpected done') },
  }
  void formMapErrors<Input>().run(ctx)
  return state
}

const answer = (fields: Array<Partial<ApiFieldError> & { field: string }>): SaveFailure => ({ status: 400, code: 'VALIDATION', retryable: false, message: 'server text only the server says', details: { fields: fields.map((field) => ({ message: 'server text only the server says', ...field })) } })

describe('formMapErrors on a refused save that blames the parent field', () => {
  it('words the recorded answer for a page above without a slug from its reason, never the server text or an id', () => {
    const state = run(answeredFailure('pathParentWithoutSlug'))
    expect(state.fieldErrors).toEqual({ parent: 'field.slug.reason.parentWithoutSlug' })
    expect(JSON.stringify(state)).not.toContain('publishing in')
    expect(JSON.stringify(state)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/)
  })

  it('words a refusal without a reason the same way whatever its text says', () => {
    for (const message of ['p/1 lies below p/2; that parent would make a cycle', 'the home page cannot have a parent', 'pages/p1 cannot be its own parent']) {
      const state = run(answer([{ field: 'parent', message }]))
      expect(state.fieldErrors).toEqual({ parent: 'field.parent.reason.unknown' })
      expect(JSON.stringify(state)).not.toContain(message)
    }
  })

  it('words a page above without a slug or not stored from the reason of the field error', () => {
    expect(run(answer([{ field: 'parent', reason: 'parentWithoutSlug' }])).fieldErrors).toEqual({ parent: 'field.slug.reason.parentWithoutSlug' })
    expect(run(answer([{ field: 'parent', reason: 'parentMissing' }])).fieldErrors).toEqual({ parent: 'field.slug.reason.parentMissing' })
  })

  it('hands the reason of a field error on to the form beside its sentence', () => {
    const state = run(answer([{ field: 'parent', reason: 'parentMissing' }, { field: 'title', message: 'is too long' }]))
    expect(state.reasons).toEqual({ parent: 'parentMissing', title: undefined })
  })

  it('words a taken, reserved or locale reason of the parent field like one of the slug field', () => {
    const taken = run(answer([{ field: 'parent', reason: 'taken', path: '/plan', locale: 'de' }]))
    expect(taken.fieldErrors.parent).toBe('editor.pathTaken:{"path":"/plan","locale":"DE"}')
  })

  it('words a reason it does not know as a general sentence of its field, never as the server text', () => {
    const state = run(answer([{ field: 'slug', reason: 'somethingNew' }, { field: 'parent', reason: 'somethingNew' }]))
    expect(state.fieldErrors).toEqual({ slug: 'field.slug.reason.unknown', parent: 'field.parent.reason.unknown' })
    expect(JSON.stringify(state)).not.toContain('only the server says')
  })

  it('reads no reason of a field other than the slug and the parent', () => {
    const state = run(answer([{ field: 'title', message: 'is too long', reason: 'parentMissing' }]))
    expect(state.fieldErrors).toEqual({ title: 'is too long' })
  })
})

describe('formMapErrors on a save that would empty a required field of a live entry', () => {
  const refused = boundaryCast<SaveFailure>({ status: 400, code: 'VALIDATION', retryable: false, message: 'content/default: pages/p1 cannot stand live', details: { reason: 'incomplete', gaps: [{ paths: ['/title'], total: 1 }], total: 1 } }, 'json')

  it('reads as an expected refusal that names the field and keeps the fix apart', () => {
    const state = run(refused)

    expect(state.tone).toBe('warning')
    expect(state.formError).toEqual({ message: 'editor.incomplete:{"fields":"title"}', fix: 'reason.content.incomplete.fix' })
    expect(state.fieldErrors).toEqual({ title: 'validation.required' })
  })
})

describe('the wording of a refused save', () => {
  it('states the empty required fields as the other notices do', () => {
    expect([en['editor.incomplete'], de['editor.incomplete']]).toEqual(['Nothing was saved. Required fields are empty: {fields}.', 'Nicht gespeichert. Pflichtfelder sind leer: {fields}.'])
  })
})
