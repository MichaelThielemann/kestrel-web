import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { noConflict } from '../__fixtures__/conflict-port'
import { describe, expect, it, vi } from 'vitest'
import type { ActionContext } from '#kestrel-core/app/utils/actions'
import type { ApiFieldError } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { ActionDeps, ApiClient, EditFormPort, SaveFailure, SaveOutcome, WithDeps } from '../types'
import type { ApiRoute } from '../../utils/capabilities'
import { answeredFailure } from '../__fixtures__/error-answers'
import { fullAccessCapabilities } from '../__fixtures__/fake-deps'
import { formMapErrors, formRestoreStatus } from './form'
import type { DisplayText } from '../../utils/display-text'

type Input = WithDeps & { form: EditFormPort }

function run(
  failure: SaveFailure,
  overrides: Partial<EditFormPort> = {},
  change: { status?: string; previousStatus?: string } = {},
) {
  const state: {
    formError: DisplayText
    fieldErrors: Record<string, string>
    reasons: Record<string, string | undefined>
    tone?: string
  } = { formError: '', fieldErrors: {}, reasons: {} }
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
    formError: () => state.formError,
    formErrorTone: () => 'error',
    setField: () => {},
    clearErrors: () => {},
    setFieldError: (name, message, reason) => {
      state.fieldErrors[name] = message
      state.reasons[name] = reason
    },
    setRowErrors: () => {},
    setBlockErrors: () => {},
    setFormError: (message, tone) => {
      state.formError = message
      state.tone = tone
    },
    setSessionExpired: () => {},
    sessionExpired: () => false,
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
    ...overrides,
  }
  const api: ApiClient = <T>(_route: ApiRoute): Promise<T> => {
    throw new Error('api should not be called')
  }
  const t = vi.fn((key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
  )
  const deps: ActionDeps = {
    api,
    t,
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    capabilities: fullAccessCapabilities,
  }
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps, form, ...change },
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

const answer = (fields: Array<Partial<ApiFieldError> & { field: string }>): SaveFailure => ({
  status: 400,
  code: 'VALIDATION',
  retryable: false,
  message: 'server text only the server says',
  details: { fields: fields.map((field) => ({ message: 'server text only the server says', ...field })) },
})

describe('formMapErrors on a refused save that blames the parent field', () => {
  it('words the recorded answer for a page above without a slug from its reason, never the server text or an id', () => {
    const state = run(answeredFailure('pathParentWithoutSlug'))
    expect(state.fieldErrors).toEqual({ parent: 'field.slug.reason.parentWithoutSlug' })
    expect(JSON.stringify(state)).not.toContain('publishing in')
    expect(JSON.stringify(state)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/)
  })

  it('words a refusal without a reason the same way whatever its text says', () => {
    for (const message of [
      'p/1 lies below p/2; that parent would make a cycle',
      'the home page cannot have a parent',
      'pages/p1 cannot be its own parent',
    ]) {
      const state = run(answer([{ field: 'parent', message }]))
      expect(state.fieldErrors).toEqual({ parent: 'field.parent.reason.unknown' })
      expect(JSON.stringify(state)).not.toContain(message)
    }
  })

  it('words a page above without a slug or not stored from the reason of the field error', () => {
    expect(run(answer([{ field: 'parent', reason: 'parentWithoutSlug' }])).fieldErrors).toEqual({
      parent: 'field.slug.reason.parentWithoutSlug',
    })
    expect(run(answer([{ field: 'parent', reason: 'parentMissing' }])).fieldErrors).toEqual({
      parent: 'field.slug.reason.parentMissing',
    })
  })

  it('hands the reason of a field error on to the form beside its sentence', () => {
    const state = run(
      answer([
        { field: 'parent', reason: 'parentMissing' },
        { field: 'title', message: 'is too long' },
      ]),
    )
    expect(state.reasons).toEqual({ parent: 'parentMissing', title: undefined })
  })

  it('words a taken, reserved or locale reason of the parent field like one of the slug field', () => {
    const taken = run(answer([{ field: 'parent', reason: 'taken', path: '/plan', locale: 'de' }]))
    expect(taken.fieldErrors.parent).toBe(
      'editor.pathTaken:{"path":"/plan","locale":"DE"}\nfix.label: field.slug.taken.fix',
    )
  })

  it('words a reason it does not know as a general sentence of its field, never as the server text', () => {
    const state = run(
      answer([
        { field: 'slug', reason: 'somethingNew' },
        { field: 'parent', reason: 'somethingNew' },
      ]),
    )
    expect(state.fieldErrors).toEqual({ slug: 'field.slug.reason.unknown', parent: 'field.parent.reason.unknown' })
    expect(JSON.stringify(state)).not.toContain('only the server says')
  })

  it('reads no reason of a field other than the slug and the parent', () => {
    const state = run(answer([{ field: 'title', message: 'is too long', reason: 'parentMissing' }]))
    expect(state.fieldErrors).toEqual({ title: 'validation.refused' })
  })
})

describe('formMapErrors on a save that would empty a required field of a live entry', () => {
  const refused = boundaryCast<SaveFailure>(
    {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'content/default: pages/p1 cannot stand live',
      details: { reason: 'incomplete', gaps: [{ paths: ['/title'], total: 1 }], total: 1 },
    },
    'json',
  )

  it('reads as an expected refusal that names the field and keeps the fix apart', () => {
    const state = run(refused)

    expect(state.tone).toBe('warning')
    expect(state.formError).toEqual({
      message: 'editor.notSaved gaps.emptyList_one',
      lines: ['Title'],
      fix: 'gaps.fix.fields_one',
      places: [{ label: 'Title', pointer: '/title' }],
    })
    expect(state.fieldErrors).toEqual({ title: 'validation.required' })
  })
})

describe('a refusal for empty required fields', () => {
  const refused = boundaryCast<SaveFailure>(
    {
      status: 400,
      code: 'VALIDATION',
      retryable: false,
      message: 'server text',
      details: { reason: 'incomplete', gaps: [{ paths: ['/title'], total: 1 }], total: 1 },
    },
    'json',
  )
  const published = { field: 'status', live: 'published', draft: 'draft' }

  it('says that a publish did not publish', () => {
    const state = run(refused, { workflow: () => published }, { status: 'published', previousStatus: 'draft' })

    expect(state.formError).toEqual({
      message: 'editor.notPublished gaps.emptyList_one',
      lines: ['Title'],
      fix: 'gaps.fix.fields_one',
      places: [{ label: 'Title', pointer: '/title' }],
    })
  })

  it('calls a field hidden only where the form tells its values', () => {
    const fields = boundaryCast<Record<string, SerializedField>>(
      { title: { type: 'text', condition: { field: 'kind', is: 'long' } }, kind: { type: 'text' } },
      'json',
    )
    const said = (values?: Record<string, unknown>) =>
      run(refused, {
        gapSchema: () => ({ fields, blocks: [] }),
        ...(values === undefined ? {} : { values: () => values }),
      }).formError

    expect(JSON.stringify(said({ kind: 'short' }))).toContain('gaps.hidden')
    expect(said()).toMatchObject({ message: 'editor.notSaved gaps.emptyList_one', lines: ['Title'] })
  })

  it('says that the version online stays where the entry is live', () => {
    const state = run(refused, { workflow: () => published }, { status: 'published', previousStatus: 'published' })

    expect(state.formError).toEqual({
      message: 'editor.notSaved gaps.previousOnline gaps.emptyList_one',
      lines: ['Title'],
      fix: 'gaps.fix.fields_one',
      places: [{ label: 'Title', pointer: '/title' }],
    })
  })
})

describe('a publish refused for empty required fields', () => {
  it('does not say a second time that it was not published', () => {
    const refused = boundaryCast<SaveFailure>(
      { status: 400, code: 'VALIDATION', retryable: false, message: 'server text', details: { reason: 'incomplete' } },
      'json',
    )
    const said = vi.fn()
    const form = boundaryCast<EditFormPort>(
      {
        workflow: () => ({ field: 'status', live: 'published', draft: 'draft' }),
        writeField: () => {},
        formError: () => 'editor.notPublished',
        setFormError: said,
      },
      'host',
    )
    const deps = boundaryCast<ActionDeps>({ t: (key: string) => key }, 'host')

    void formRestoreStatus<{ deps: ActionDeps; form: EditFormPort; status: string; previousStatus: string }>().run({
      input: { deps, form, status: 'published', previousStatus: 'draft' },
      result: { record: null, events: null, failure: refused, failed: true },
      fail: () => {
        throw new Error('unexpected fail')
      },
      done: () => {
        throw new Error('unexpected done')
      },
    })

    expect(said).not.toHaveBeenCalled()
  })
})

describe('the wording of a refused save', () => {
  it('states the empty required fields as the other notices do', () => {
    expect([en['editor.notSaved'], en['gaps.empty'], en['gaps.emptyList']]).toEqual([
      'Not saved.',
      'Required fields are empty: {places}.',
      'Required fields are empty:',
    ])
    expect([de['editor.notSaved'], de['gaps.empty'], de['gaps.emptyList']]).toEqual([
      'Nicht gespeichert.',
      'Pflichtfelder sind leer: {places}.',
      'Pflichtfelder sind leer:',
    ])
  })
})

describe('the notice of a refusal for empty required fields after the next edit', () => {
  const held = (gaps: { locale?: string; paths: string[]; total: number }[]) => {
    const holdGaps = vi.fn()
    run(
      boundaryCast<SaveFailure>(
        {
          status: 400,
          code: 'VALIDATION',
          retryable: false,
          message: 'server text',
          details: { reason: 'incomplete', gaps, total: gaps.length },
        },
        'json',
      ),
      { holdGaps, locales: () => ({ locale: 'de', locales: ['de', 'en'] }) },
    )
    return holdGaps
  }

  it('is recomputed where the refusal names the language shown', () => {
    expect(held([{ locale: 'de', paths: ['/title'], total: 1 }])).toHaveBeenCalled()
    expect(held([{ paths: ['/title'], total: 1 }])).toHaveBeenCalled()
  })

  it('keeps to what was named where only other languages refuse', () => {
    const others = [{ locale: 'en', paths: ['/title'], total: 1 }]

    expect(held(others)).toHaveBeenCalledWith(expect.anything(), others, false)
  })
})
