import type { ApiErrorDetails, ApiFieldError } from '#kestrel-admin/types/api'
import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import { answeredMessage, failureText, retryableMessage, serverDetail, withDetail } from '../../utils/api-failure'
import type { BlockErrors } from '../../composables/useEditFormValidation'
import { blockErrorFromPointer, bodyErrorsOf, fieldErrorsFromDetails, fieldFromErrorMessage, hasAdditionalPropertiesProblem, parseRowErrors, unparsedRowParts } from '../../utils/edit-form'
import { redirectRuleError } from '../../utils/redirect-rule-errors'
import { schemaRowErrorsOf } from '../../utils/row-errors'
import { humanizeSchemaMessage } from '../../utils/schema-messages'
import { pluralRule } from '../../utils/validation-text'
import { defineUiStep } from '../define'
import { PARENT_FIELD } from '../../composables/usePathPreview'
import { parentProblemText } from '../../utils/path-reasons'
import { localizedPathProblems } from '../path-problems'
import type { EditFormPort, SaveFailure, SaveOutcome, Translate, WithDeps } from '../types'

export function saveOutcome<I>(ctx: ActionContext<I, SaveOutcome>, step: string): SaveOutcome {
  if (ctx.result === undefined) throw new Error(`form.reset must run before ${step}`)
  return ctx.result
}

function blocksProblemText(t: Translate, lang: string | undefined, n: number): string {
  return t(pluralRule(lang, n) === 'one' ? 'editor.blocksHaveProblems_one' : 'editor.blocksHaveProblems', { n })
}

function mapBodyError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure): boolean {
  const blocksField = form.blocksField()
  if (!blocksField) return false
  const bodyErrors = bodyErrorsOf(failure, `${form.collection}.${blocksField}`)
  if (!bodyErrors.length) return false

  const blocks = form.blocks()
  const map: BlockErrors = new Map()
  for (const bodyError of bodyErrors) {
    const resolved = blockErrorFromPointer(t, lang, blocks, bodyError)
    if (!resolved) continue
    const list = map.get(resolved.blockId) ?? []
    list.push({ field: resolved.field, message: resolved.message, path: resolved.path })
    map.set(resolved.blockId, list)
  }
  if (!map.size) return false

  form.setBlockErrors(map)
  form.setFormError(blocksProblemText(t, lang, map.size))
  return true
}

function mapRowError(form: EditFormPort, message: string): boolean {
  const repeater = form.repeaterField()
  if (!repeater) return false
  const rows = parseRowErrors(message, form.collection)
  if (!rows.length) return false

  form.setRowErrors(repeater, Object.fromEntries(rows.map((row) => [row.row, row.message])))
  return true
}

function mapFieldDetails(t: Translate, lang: string | undefined, form: EditFormPort, details: ApiErrorDetails | undefined): string[] {
  const fields = fieldErrorsFromDetails(details, form.fieldKeys())
  for (const field of fields) form.setFieldError(field.field, humanizeSchemaMessage(t, lang, serverDetail(field.message)))
  return fields.map((field) => field.field)
}

function mapRows(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure): { unmapped: string[] } | null {
  if (mapRowError(form, failure.message)) return { unmapped: unparsedRowParts(failure.message, form.collection) }
  return mapSchemaRowError(t, lang, form, failure)
}

function problemField(path: string): string {
  return path.replace(/^\$\.?|^\//, '').split(/[./]/)[0] ?? ''
}

function unmappedProblems(details: ApiErrorDetails | undefined, mapped: string[]): string[] {
  const parts = (details?.fields ?? []).filter((field) => !mapped.includes(field.field)).map((field) => `${field.field}: ${field.message}`)
  for (const problem of details?.problems ?? []) {
    const name = problemField(problem.path)
    if (!mapped.includes(name)) parts.push(`${name}: ${problem.message}`)
  }
  return parts
}

function mapSchemaRowError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure): { unmapped: string[] } | null {
  const repeater = form.repeaterField()
  if (!repeater) return null
  const mapped = schemaRowErrorsOf(t, lang, failure, `${form.collection}.${repeater}`)
  if (!mapped) return null

  form.setRowErrors(repeater, mapped.rows)
  return { unmapped: mapped.unplaced }
}

function mapRedirectRule(t: Translate, form: EditFormPort, details: ApiErrorDetails | undefined, setFormError: (text: string) => void): boolean {
  if (form.collection !== 'redirects') return false
  const rejected = redirectRuleError(t, details)
  if (!rejected) return false

  const repeater = form.repeaterField()
  if (rejected.row !== undefined && repeater) {
    const error = rejected.field ? { fields: { [rejected.field]: rejected.text } } : { message: rejected.text }
    form.setRowErrors(repeater, { [rejected.row - 1]: error })
  }
  const detail = rejected.row === undefined ? rejected.text : t('redirects.rowReason', { row: rejected.row, text: rejected.text })
  setFormError(withDetail(t, t('editor.saveFailed'), detail))
  return true
}

export function formReset<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.reset', (ctx) => {
    ctx.result = { record: null, events: null, failure: null, failed: false }
    ctx.input.form.clearErrors()
  })
}

export function formValidate<I extends WithDeps & { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.validate', (ctx) => {
    const { deps, form } = ctx.input
    const out = saveOutcome(ctx, 'form.validate')

    if (!form.validateAll()) {
      form.setFormError(deps.t('editor.fixPageFields'))
      out.failed = true
      ctx.fail(form.formError())
    }

    const n = form.validateBlocks()
    if (n > 0) form.setFormError(blocksProblemText(deps.t, deps.lang?.(), n))
    if (form.invalidBlockInputs() > 0) {
      out.failed = true
      ctx.fail(form.formError())
    }
  })
}

export function formSetStatus<I extends { form: EditFormPort, status: string }, R = unknown>(): ActionStep<I, R> {
  return defineUiStep<I, R>('form.setStatus', (ctx) => {
    const workflow = ctx.input.form.workflow()
    if (!workflow) return ctx.fail('form.setStatus')
    ctx.input.form.setField(workflow.field, ctx.input.status)
  })
}

export function formSaving<I extends { form: EditFormPort }, R = unknown>(on: boolean): ActionStep<I, R> {
  return defineUiStep<I, R>(`form.saving:${on ? 'on' : 'off'}`, (ctx) => {
    if (on) {
      ctx.input.form.setSaving(true)
      return
    }
    if (ctx.result !== undefined && ctx.input.form.saving()) ctx.input.form.setSaving(false)
  })
}

export function formRebaseline<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.rebaseline', (ctx) => {
    const record = saveOutcome(ctx, 'form.rebaseline').record
    if (record) ctx.input.form.applySaved(record)
  })
}

const unexplained = (field: ApiFieldError): boolean => field.field === PARENT_FIELD && field.reason === undefined

function withParentProblem(t: Translate, form: EditFormPort, details: ApiErrorDetails | undefined): Promise<ApiErrorDetails | undefined> | ApiErrorDetails | undefined {
  const context = form.pathContext?.()
  const fields = details?.fields
  if (context === undefined || details === undefined || fields === undefined || !fields.some(unexplained)) return details
  return context.settle().then((preview) => {
    const text = parentProblemText(t, preview, context.parentLabel())
    return text === undefined ? details : { ...details, fields: fields.map((field) => (unexplained(field) ? { ...field, message: text } : field)) }
  })
}

export function formMapErrors<I extends WithDeps & { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.mapErrors', async (ctx) => {
    const { deps, form } = ctx.input
    const failure = saveOutcome(ctx, 'form.mapErrors').failure
    form.setSessionExpired(failure?.code === 'UNAUTHENTICATED')
    if (!failure) return
    const { code, retryable, message, details } = failure
    const { t } = deps
    const setFormError = (text: string) => form.setFormError(failureText(t, text, failure))
    const answered = (leadKey: string) => answeredMessage(t, failure, t(leadKey))

    if (code === 'UNAUTHENTICATED') return

    if (code === 'VALIDATION' || code === 'DANGLING_REF') {
      const asked = withParentProblem(t, form, details)
      const problems = localizedPathProblems(deps, asked instanceof Promise ? await asked : asked, form.pathContext?.()?.parentLabel())
      const shown = problems.text || answered('editor.saveFailed')
      if (code === 'VALIDATION' && mapRedirectRule(t, form, details, setFormError)) return
      if (mapBodyError(t, deps.lang?.(), form, failure)) return
      const rows = mapRows(t, deps.lang?.(), form, failure)
      if (rows) {
        if (code === 'VALIDATION' && !problems.text && form.collection !== 'redirects') {
          if (rows.unmapped.length === 0) form.setFormError(t('editor.fixPageFields'))
          else setFormError(withDetail(t, t('editor.saveFailed'), rows.unmapped.join('; ')))
        } else setFormError(shown)
        return
      }
      const mappedFields = mapFieldDetails(t, deps.lang?.(), form, problems.details)
      if (!mappedFields.length) {
        const key = fieldFromErrorMessage(message, form.fieldKeys())
        if (key) form.setFieldError(key, serverDetail(message))
      }
      if (code === 'VALIDATION' && !problems.text && !hasAdditionalPropertiesProblem(details) && mappedFields.length) {
        const unmapped = unmappedProblems(problems.details, mappedFields)
        if (unmapped.length === 0) form.setFormError(t('editor.fixPageFields'))
        else setFormError(withDetail(t, t('editor.saveFailed'), unmapped.join('; ')))
        return
      }
      setFormError(hasAdditionalPropertiesProblem(details) ? `${t('editor.unknownFieldSent')} ${message}` : shown)
      return
    }

    if (code === 'CONFLICT') {
      const problems = localizedPathProblems(deps, details, form.pathContext?.()?.parentLabel())
      mapFieldDetails(t, deps.lang?.(), form, problems.details)
      setFormError(problems.text || answered('editor.saveConflict'))
      return
    }

    if (code === 'PAYLOAD_TOO_LARGE') {
      setFormError(t('editor.tooLarge'))
      return
    }

    if (code === 'UNSUPPORTED') {
      setFormError(t('editor.unsupportedType'))
      return
    }

    if (retryable) {
      setFormError(retryableMessage(t, details))
      return
    }

    setFormError(answered('editor.saveFailed'))
  })
}

export function formRevealError<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.revealError', (ctx) => {
    if (ctx.result?.failed) ctx.input.form.revealError()
  })
}

export function formOutcome<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.outcome', (ctx) => {
    const { form } = ctx.input
    if (saveOutcome(ctx, 'form.outcome').failed) ctx.fail(form.formError() || 'editor.saveFailed', { step: 'form.outcome' })
  })
}
