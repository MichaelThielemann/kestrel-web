import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { fakeDeps } from '../layers/admin/app/actions/__fixtures__/fake-deps'
import { formMapErrors } from '../layers/admin/app/actions/steps/form'
import type { ActionDeps, EditFormPort, SaveFailure, SaveOutcome } from '../layers/admin/app/actions/types'
import { fixOf, linesOf, messageOf, type DisplayText } from '../layers/admin/app/utils/display-text'
import { restoreProblems, type ProblemWording } from '../layers/admin/app/utils/revision-restore'
import { schemaMessageProblem } from '../layers/admin/app/utils/schema-messages'
import { linkValueSchema } from '../layers/core/block-shape'
import { boundaryCast } from '../layers/core/app/utils/cast'
import type { ActionContext } from '../layers/core/app/utils/actions'

type Input = { deps: ActionDeps; form: EditFormPort; status?: string; previousStatus?: string }

let validator: Validator

beforeAll(async () => {
  const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] })
  validator = await createValidator(
    {
      schemas: {
        'pages.cta': nullable(linkValueSchema()),
        'pages.tags': nullable({ type: 'array', items: { type: 'string' } }),
      },
      maxDepth: 16,
      maxNodes: 1000,
    },
    process.cwd(),
    silentLogger,
  )
})
afterAll(() => validator.close())

function refused(field: 'cta' | 'tags', value: unknown): SaveFailure {
  const { problems } = validator.check(`pages.${field}`, value)
  return {
    status: 400,
    code: 'VALIDATION',
    retryable: false,
    step: `validate.check:pages.${field}`,
    message: 'refused',
    requestId: 'run-7',
    details: { problems },
  }
}

function save(failure: SaveFailure, change: { status?: string; previousStatus?: string } = {}) {
  const fieldErrors: Record<string, string> = {}
  let formError: DisplayText = ''
  const form = boundaryCast<EditFormPort>(
    {
      collection: 'pages',
      fieldKeys: () => ['cta', 'tags'],
      blocksField: () => '',
      blocks: () => [],
      setFieldError: (name: string, message: string) => {
        fieldErrors[name] = message
      },
      markedPlaces: () =>
        Object.entries(fieldErrors).map(([name, cause]) => ({ label: name, pointer: `/${name}`, cause })),
      formError: () => formError,
      setFormError: (text: DisplayText) => {
        formError = text
      },
      setSessionExpired: () => {},
      workflow: () => ({ field: 'status', live: 'live' }),
    },
    'json',
  )
  const ctx: ActionContext<Input, SaveOutcome> = {
    input: { deps: fakeDeps().deps, form, ...change },
    result: { record: null, events: null, failure, failed: true },
    fail: () => {
      throw new Error('unexpected fail')
    },
    done: () => {
      throw new Error('unexpected done')
    },
  }
  void formMapErrors<Input>().run(ctx)
  return { fieldErrors, formError: formError as DisplayText }
}

const step = 'editor.invalidFields.fix_one'
const adminFix = 'reason.details.editor'

describe('a value the installed validator refuses at a field that may be empty', () => {
  it('says once what an incomplete link lacks and asks nobody', () => {
    const shown = save(refused('cta', {}))

    expect(shown.fieldErrors).toEqual({ cta: 'validation.required' })
    expect(messageOf(shown.formError)).toBe('editor.notSaved editor.invalidFields_one')
    expect(linesOf(shown.formError)).toEqual(['cta: validation.required'])
    expect(fixOf(shown.formError)).toBe(step)
  })

  it('says once what is wrong with two entries of a list and asks nobody', () => {
    const shown = save(refused('tags', [1, 2]))

    expect(shown.fieldErrors).toEqual({ tags: 'validation.required' })
    expect(fixOf(shown.formError)).toBe(step)
  })

  it('shows every cause it has words for at the field and asks about the others', () => {
    const failure = refused('cta', {})
    const shown = save({
      ...failure,
      details: {
        problems: [
          ...(failure.details?.problems ?? []),
          { path: '/url', message: 'must match pattern "^https"' },
          { path: '/hash', message: 'is reserved' },
        ],
      },
    })

    expect(shown.fieldErrors.cta).toBe('validation.required validation.invalidFormat')
    expect(fixOf(shown.formError)).toBe(`${step} ${adminFix}`)
  })

  it('leads the form notice of a status change like a refusal at a row does', () => {
    const general = { ...refused('cta', {}), details: { problems: [{ path: '/', message: 'is reserved' }] } }

    expect(messageOf(save(general).formError)).toBe('editor.notSaved editor.invalidFields_one')
    expect(messageOf(save(general, { status: 'live', previousStatus: 'draft' }).formError)).toBe(
      'editor.notPublished editor.invalidFields_one',
    )
  })

  it('names the field and no unexpected value in a refused restore', () => {
    const wording: ProblemWording = {
      message: (text) => schemaMessageProblem(text)?.key ?? null,
      missing: () => 'missing',
      redundant: () => false,
      blockName: () => ({ block: '', field: '' }),
      block: (block, field, text) => `${block} ${field} ${text}`,
      position: () => '',
      mediaType: () => '',
    }

    const refusedCta = (value: unknown) =>
      restoreProblems(
        { problems: validator.check('pages.cta', value).problems },
        { cta: 'Call to action' },
        { ...wording, checked: 'cta' },
      )

    expect(refusedCta({})).toEqual(['Call to action: validation.required'])
    expect(refusedCta({ type: 'external', url: 'javascript:alert(1)' })).toEqual([
      'Call to action: validation.linkAddress',
    ])
  })
})
