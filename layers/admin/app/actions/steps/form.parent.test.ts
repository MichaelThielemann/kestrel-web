import { describe, expect, it, vi } from 'vitest'
import type { ActionContext } from '#kestrel-core/app/utils/actions'
import type { PathPreview } from '#kestrel-admin/types/api'
import type { ActionDeps, ApiClient, EditFormPort, SaveFailure, SaveOutcome, WithDeps } from '../types'
import type { ApiRoute } from '../../utils/capabilities'
import { answeredFailure, answeredPreview } from '../__fixtures__/error-answers'
import { fullAccessCapabilities } from '../__fixtures__/fake-deps'
import { formMapErrors } from './form'

type Input = WithDeps & { form: EditFormPort }

interface Asked { preview: PathPreview | null, label?: string }

function run(failure: SaveFailure, asked?: Asked) {
  const state: { formError: string, fieldErrors: Record<string, string> } = { formError: '', fieldErrors: {} }
  const settle = vi.fn(() => Promise.resolve(asked?.preview ?? null))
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
    setField: () => {},
    clearErrors: () => {},
    setFieldError: (name, message) => { state.fieldErrors[name] = message },
    setRowErrors: () => {},
    setBlockErrors: () => {},
    setFormError: (message) => { state.formError = message },
    setSessionExpired: () => {},
    sessionExpired: () => false,
    setSaving: () => {},
    validateAll: () => true,
    validateBlocks: () => 0,
    invalidBlockInputs: () => 0,
    applySaved: () => {},
    loadDelivery: () => Promise.resolve(),
    deliveryEntry: () => null,
    trackDelivery: () => {},
    noteDeliveryToast: () => {},
    revealError: () => {},
    pathContext: asked === undefined ? undefined : () => ({ settle, parentLabel: () => asked.label }),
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
  return { done: Promise.resolve(formMapErrors<Input>().run(ctx)).then(() => state), settle }
}

const refused = answeredFailure('pathParentWithoutSlug')

describe('formMapErrors on a refused save that blames the parent field', () => {
  it('names the page above from the path preview, by its title when the form knows it', async () => {
    const { done, settle } = run(refused, { preview: answeredPreview('previewParentWithoutSlug'), label: 'Only German' })
    const state = await done
    expect(settle).toHaveBeenCalledTimes(1)
    expect(state.fieldErrors).toEqual({ parent: 'field.slug.reason.parentWithoutSlugNamed:{"parent":"Only German"}' })
    expect(state.formError).toBe('editor.fixPageFields')
    expect(JSON.stringify(state)).not.toContain('publishing in')
  })

  it('names the page above without a title while the form does not know it', async () => {
    const { done } = run(refused, { preview: answeredPreview('previewParentWithoutSlug') })
    expect((await done).fieldErrors).toEqual({ parent: 'field.slug.reason.parentWithoutSlug' })
  })

  it('tells a page above that is not stored from one without a slug', async () => {
    const { done } = run(refused, { preview: answeredPreview('previewParentMissing'), label: 'Only German' })
    expect((await done).fieldErrors).toEqual({ parent: 'field.slug.reason.parentMissing' })
  })

  it('keeps the answer for the parent field when the preview blames something else or cannot be had', async () => {
    const taken = await run(refused, { preview: answeredPreview('previewTaken') }).done
    expect(taken.fieldErrors.parent).toContain('publishing in')
    const none = await run(refused, { preview: null }).done
    expect(none.fieldErrors.parent).toContain('publishing in')
    const without = await run(refused).done
    expect(without.fieldErrors.parent).toContain('publishing in')
  })

  it('asks the preview only for a parent field error without a reason', async () => {
    const other = { status: 400, code: 'VALIDATION', retryable: false, message: 'title is required', details: { fields: [{ field: 'title', message: 'is required' }] } }
    const { done, settle } = run(other, { preview: answeredPreview('previewParentMissing') })
    await done
    expect(settle).not.toHaveBeenCalled()
  })

  it('words a reason of the field error itself, the title of the page above included', async () => {
    const failure = (reason: string) => ({ status: 400, code: 'VALIDATION', retryable: false, message: 'refused', details: { fields: [{ field: 'parent', message: 'refused', reason }] } })
    const named = run(failure('parentWithoutSlug'), { preview: null, label: 'Only German' })
    expect((await named.done).fieldErrors).toEqual({ parent: 'field.slug.reason.parentWithoutSlugNamed:{"parent":"Only German"}' })
    expect(named.settle).not.toHaveBeenCalled()
    expect((await run(failure('parentMissing')).done).fieldErrors).toEqual({ parent: 'field.slug.reason.parentMissing' })
  })

  it('words a reason it does not know as a general sentence, never as the server text', async () => {
    const failure = { status: 400, code: 'VALIDATION', retryable: false, message: 'refused', details: { fields: [{ field: 'slug', message: 'something only the server says', reason: 'somethingNew' }] } }
    const state = await run(failure).done
    expect(state.fieldErrors).toEqual({ slug: 'field.slug.reason.unknown' })
    expect(JSON.stringify(state)).not.toContain('only the server says')
  })
})
