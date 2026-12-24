import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import { answeredMessage, answerTimedOut, errorIdOf, errorIdPart, failureDisplay, retryableMessage, serverDetail, withDetail, withoutFinalPeriod } from '../../utils/api-failure'
import { compactText, joinTexts, plainText, withFix, withMessage, type DisplayText } from '../../utils/display-text'
import type { BlockErrors } from '../../composables/useEditFormValidation'
import { blockErrorFromPointer, bodyErrorsOf, fieldErrorsFromDetails, hasAdditionalPropertiesProblem, otherLocaleProblems, schemaProblemTarget, parseRowErrors, unparsedRowParts } from '../../utils/edit-form'
import { isStaleConflict } from '../../utils/save-conflict'
import { redirectRuleError } from '../../utils/redirect-rule-errors'
import { schemaRowErrorsOf } from '../../utils/row-errors'
import { schemaProblemsOf } from '../../utils/schema-problems'
import { BLOCK_ALIASES_FIELD } from '../../utils/block-fields'
import type { BlockRow } from '../../utils/block-tree'
import { boundaryCast } from '#kestrel/cast'
import { humanizeSchemaMessage } from '../../utils/schema-messages'
import { mediaTypeText } from '../../utils/media-type-text'
import { gapMarks } from '../../utils/gap-marks'
import { gapGroups } from '../../utils/gap-places'
import { placesElsewhere, answeredLinks, answeredPlaces, incompleteNotice, type RefusedWrite } from '../../utils/gap-notice'
import { pluralRule } from '../../utils/validation-text'
import { defineUiStep } from '../define'
import { localizedPathProblems } from '../path-problems'
import type { ActionDeps, EditFormPort, SaveFailure, SaveOutcome, Translate, WithDeps } from '../types'

export function saveOutcome<I>(ctx: ActionContext<I, SaveOutcome>, step: string): SaveOutcome {
  if (ctx.result === undefined) throw new Error(`form.reset must run before ${step}`)
  return ctx.result
}

interface Change { status?: string, previousStatus?: string, applying?: boolean }

function refusedLead(t: Translate, change: Change): string | undefined {
  return change.applying || change.status !== undefined ? undefined : t('editor.notSaved')
}

function blocksProblemText(t: Translate, lang: string | undefined, form: EditFormPort, n: number, lead?: string): DisplayText {
  const said = t(`editor.blocksHaveProblems_${pluralRule(lang, n)}`, { n, blocks: form.markedBlockPlaces?.() ?? '' })
  const places = form.markedBlockLinks?.()
  return { message: [...(lead === undefined ? [] : [lead]), said].join(' '), fix: t(places?.length === 1 ? 'editor.invalidFields.fix_one' : 'editor.invalidFields.fix'), places }
}

function mapBodyError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change): boolean {
  const blocksField = form.blocksField()
  if (!blocksField) return false
  const bodyErrors = bodyErrorsOf(failure, `${form.collection}.${blocksField}`)
  if (!bodyErrors.length) return false

  const blocks = form.blocks()
  const map: BlockErrors = new Map()
  const unknown = failure.details?.unknownProperties ?? []
  for (const bodyError of bodyErrors) {
    const refused = unknown.filter((entry) => entry.path === bodyError.pointer).map((entry) => entry.property)
    const worded = refused.length ? { ...bodyError, message: t(`editor.unknownBlockProperty_${pluralRule(lang, refused.length)}`, { fields: refused.join(', '), n: refused.length }) } : bodyError
    const resolved = blockErrorFromPointer(t, lang, blocks, worded)
    if (!resolved) continue
    const list = map.get(resolved.blockId) ?? []
    list.push({ field: resolved.field, message: resolved.message, path: resolved.path })
    map.set(resolved.blockId, list)
  }
  if (!map.size) return false

  form.setBlockErrors(map)
  form.setFormError(blocksProblemText(t, lang, form, map.size, refusedLead(t, change)), 'warning')
  return true
}

function mapMediaTypeRefusal(t: Translate, lang: string | undefined, form: EditFormPort, details: ApiErrorDetails | undefined, change: Change): boolean {
  const refs = (details?.refs ?? []).filter((ref) => ref.contentType !== undefined && ref.accept !== undefined)
  const blocksField = form.blocksField()
  const blockErrors: BlockErrors = new Map()
  let fieldMapped = false
  for (const ref of refs) {
    const message = mediaTypeText(t, ref.accept ?? [], ref.contentType ?? '')
    if (blocksField !== undefined && ref.field === blocksField && ref.path?.length) {
      const resolved = blockErrorFromPointer(t, lang, form.blocks(), { pointer: `/${ref.path.join('/')}`, message })
      if (!resolved) continue
      blockErrors.set(resolved.blockId, [...(blockErrors.get(resolved.blockId) ?? []), { field: resolved.field, message: resolved.message, path: resolved.path }])
    } else if (form.fieldKeys().includes(ref.field)) {
      form.setFieldError(ref.field, message)
      fieldMapped = true
    }
  }
  if (blockErrors.size) {
    form.setBlockErrors(blockErrors)
    form.setFormError(blocksProblemText(t, lang, form, blockErrors.size, refusedLead(t, change)), 'warning')
  } else if (fieldMapped) form.setFormError(t('editor.fixPageFields'), 'warning')
  return blockErrors.size > 0 || fieldMapped
}

function holdsBlock(blocks: BlockRow[], id: string): boolean {
  return blocks.some((block) => block.id === id || Object.values(block.slots ?? {}).some((children) => Array.isArray(children) && holdsBlock(boundaryCast<BlockRow[]>(children, 'json'), id)))
}

function aliasRefusals(failure: SaveFailure, collection: string): { blockId: string | undefined, message: string }[] {
  return (schemaProblemsOf(failure, `${collection}.${BLOCK_ALIASES_FIELD}`) ?? []).map((problem) => ({
    blockId: problem.path.split(/[./]/).filter(Boolean).at(-1),
    message: problem.message,
  }))
}

function mapAliasError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change): boolean {
  if (!form.fieldKeys().includes(BLOCK_ALIASES_FIELD)) return false
  const refusals = aliasRefusals(failure, form.collection)
  const map: BlockErrors = new Map()
  let unmapped = refusals.length === 0
  for (const { blockId, message } of refusals) {
    if (!blockId || !holdsBlock(form.blocks(), blockId)) {
      unmapped = true
      continue
    }
    const list = map.get(blockId) ?? []
    list.push({ message: humanizeSchemaMessage(t, lang, serverDetail(message)), alias: true })
    map.set(blockId, list)
  }
  if (map.size) form.setBlockErrors(map)
  if (unmapped || !map.size) return false

  form.setFormError(blocksProblemText(t, lang, form, map.size, refusedLead(t, change)), 'warning')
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
  const fields = fieldErrorsFromDetails(details, form.fieldKeys(), form.locales?.())
  for (const field of fields) form.setFieldError(field.field, humanizeSchemaMessage(t, lang, serverDetail(field.message)), field.reason)
  return fields.map((field) => field.field)
}

function mapRows(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure): { unmapped: string[] } | null {
  if (mapRowError(form, failure.message)) return { unmapped: unparsedRowParts(failure.message, form.collection) }
  return mapSchemaRowError(t, lang, form, failure)
}

function mapFieldSchemaError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure): boolean {
  const field = form.fieldKeys().find((key) => failure.step === `validate.check:${form.collection}.${key}`)
  const problem = field === undefined ? undefined : schemaProblemsOf(failure, `${form.collection}.${field}`)?.[0]
  if (field === undefined || problem === undefined) return false
  form.setFieldError(field, humanizeSchemaMessage(t, lang, problem.message))
  form.setFormError(t('editor.fixPageFields'), 'warning')
  return true
}

function problemField(path: string): string {
  return path.replace(/^\$\.?|^\//, '').split(/[./]/)[0] ?? ''
}

function hasOtherLocaleProblem(details: ApiErrorDetails | undefined, form: EditFormPort): boolean {
  const where = form.locales?.()
  return where !== undefined && otherLocaleProblems(details, form.fieldKeys(), where).length > 0
}

function unmappedProblems(details: ApiErrorDetails | undefined, mapped: string[], form: EditFormPort): string[] {
  const parts = (details?.fields ?? []).filter((field) => !mapped.includes(field.field)).map((field) => `${field.field}: ${field.message}`)
  const where = form.locales?.()
  for (const problem of details?.problems ?? []) {
    const target = where ? schemaProblemTarget(problem.path, form.fieldKeys(), where.locales) : null
    if (target?.locale !== undefined && target.locale !== where?.locale) parts.push(`${target.field} (${target.locale.toUpperCase()}): ${problem.message}`)
    else if (!mapped.includes(problemField(problem.path))) parts.push(`${problemField(problem.path)}: ${problem.message}`)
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
  const label = rejected.row !== undefined && repeater ? form.rowLabel?.(repeater, rejected.row - 1) : undefined
  let detail = rejected.text
  if (rejected.row !== undefined) detail = label ? t('redirects.rowReasonNamed', { row: rejected.row, label, text: rejected.text }) : t('redirects.rowReason', { row: rejected.row, text: rejected.text })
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
    if (form.statusAlone?.() === true) return

    const status = 'status' in ctx.input && typeof ctx.input.status === 'string' ? ctx.input.status : undefined
    const previousStatus = 'previousStatus' in ctx.input && typeof ctx.input.previousStatus === 'string' ? ctx.input.previousStatus : undefined
    const refusedForGaps = () => {
      const paths = form.refusedGaps?.() ?? []
      if (!paths.length) return false
      showIncomplete(deps.t, deps.lang?.(), form, [{ paths, total: paths.length }], { status, previousStatus, applying: form.applyingCopy?.() })
      out.led = true
      return true
    }

    if (!form.validateAll()) {
      form.validateBlocks()
      if (!refusedForGaps()) form.setFormError(invalidText(deps.t, form, status !== undefined), 'warning')
      out.failed = true
      ctx.fail(plainText(form.formError()))
    }

    const n = form.validateBlocks()
    if (n > 0) {
      const lead = status === undefined ? deps.t(form.applyingCopy?.() ? 'workingCopy.applyFailed' : 'editor.notSaved') : undefined
      if (!refusedForGaps()) form.setFormError(blocksProblemText(deps.t, deps.lang?.(), form, n, lead), 'warning')
      out.failed = true
      ctx.fail(plainText(form.formError()))
    }

    if (form.limitsBlock()) {
      out.failed = true
      ctx.fail(deps.t('editor.limit.refused'))
    }
  })
}

function invalidText(t: Translate, form: EditFormPort, changesStatus: boolean): DisplayText {
  const fields = form.refusedFields?.() ?? []
  if (fields.length === 0) return t('editor.fixPageFields')
  const lead = changesStatus ? [] : [t(form.applyingCopy?.() ? 'workingCopy.applyFailed' : 'editor.notSaved')]
  return { message: [...lead, t('editor.invalidFields', { fields: fields.join(', ') })].join(' '), fix: t(fields.length === 1 ? 'editor.invalidFields.fix_one' : 'editor.invalidFields.fix') }
}

export function formSetStatus<I extends { form: EditFormPort, status: string }, R = unknown>(): ActionStep<I, R> {
  return defineUiStep<I, R>('form.setStatus', (ctx) => {
    const workflow = ctx.input.form.workflow()
    if (!workflow) return ctx.fail('form.setStatus')
    const { form } = ctx.input
    if (form.writeField) form.writeField(workflow.field, ctx.input.status)
    else form.setField(workflow.field, ctx.input.status)
  })
}

function statusRetry(t: Translate, form: EditFormPort, status: string | undefined, previous: string | undefined): string | undefined {
  const live = form.workflow()?.live
  if (live === undefined || status === undefined || previous === undefined) return undefined
  if (status === live) return t('editor.publishRetry')
  return t(previous === live ? 'editor.unpublishRetry' : 'editor.statusRetry')
}

/** What a status change that was not saved says first: not published, not taken back, or the status not changed; `undefined` when the form has no workflow or no status change ran. */
export function statusFailedLead(t: Translate, form: EditFormPort, status: string, previous: string | undefined): string | undefined {
  const live = form.workflow()?.live
  if (live === undefined || previous === undefined) return undefined
  if (status === live) return t('editor.publishFailedLead')
  if (previous === live) return t('editor.unpublishFailedLead')
  return t('editor.statusFailedLead')
}

/**
 * Puts the status the form held before `form.setStatus` back when the change was not saved, unless a conflict dialog
 * holds it as the version to choose, and leads the form notice with what failed and whether the entry is still live;
 * nothing when `form.setStatus` never ran.
 */
export function formRestoreStatus<I extends WithDeps & { form: EditFormPort, status: string, previousStatus?: string }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.restoreStatus', (ctx) => {
    const { deps, form, status, previousStatus } = ctx.input
    const workflow = form.workflow()
    const out = ctx.result
    if (previousStatus === undefined || !form.writeField || !workflow) return
    if (out === undefined || out.record || out.conflict === 'overlap') return
    form.writeField(workflow.field, previousStatus)
    const shown = form.formError()
    const lead = statusFailedLead(deps.t, form, status, previousStatus)
    if (shown && lead && !out.led && out.failure?.details?.reason !== 'incomplete') form.setFormError(joinTexts([lead, shown]), form.formErrorTone?.())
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


function refusedWrite(form: EditFormPort, change: Change): RefusedWrite {
  const live = form.workflow()?.live
  const stored = live !== undefined && (change.previousStatus ?? form.savedStatus?.()) === live
  if (change.applying) return { lead: 'editor.notApplied', online: true }
  const publishes = live !== undefined && change.status === live && !stored
  return { lead: publishes ? 'editor.notPublished' : 'editor.notSaved', online: stored || form.wasOnline?.() === true }
}

function showIncomplete(t: Translate, lang: string | undefined, form: EditFormPort, gaps: unknown, change: Change): void {
  const write = refusedWrite(form, change)
  const named = [gaps, form.fieldKeys(), form.values?.() ?? {}, form.gapSchema?.() ?? { fields: {}, blocks: [] }, lang ?? 'en', t, form.locales?.().locale] as const
  const paths = gapGroups(gaps).flatMap((group) => group.paths)
  const shown = form.locales?.().locale
  const groups = gapGroups(gaps)
  const elsewhere = placesElsewhere(groups, shown, form.gapSchema?.().fields ?? {})
  form.setFormError(incompleteNotice(t, write, answeredPlaces(...named), { paths, blocksField: form.blocksField(), links: answeredLinks(...named), elsewhere }), 'warning')
  const others = groups.filter((group) => group.locale !== undefined && shown !== undefined && group.locale !== shown)
  form.holdGaps?.(write, others, others.length < groups.length)
}

function mapIncomplete(t: Translate, lang: string | undefined, form: EditFormPort, details: ApiErrorDetails, change: Change): void {
  const current = form.locales?.().locale
  const { gaps } = boundaryCast<{ gaps?: unknown }>(details, 'json')
  const paths = gapGroups(gaps)
    .filter((group) => group.locale === undefined || current === undefined || group.locale === current)
    .flatMap((group) => group.paths)
    .filter((path) => form.fieldKeys().includes(path.split('/')[1] ?? ''))
  const marks = gapMarks(paths, { fields: form.gapSchema?.().fields ?? {}, blocks: form.gapSchema?.().blocks ?? [], blocksField: form.blocksField() }, form.blocks(), t, lang)
  for (const name of marks.fields) form.setFieldError(name, t('validation.required'))
  for (const [name, rows] of Object.entries(marks.rows)) form.setRowErrors(name, rows)
  if (marks.blocks.size) form.setBlockErrors(marks.blocks)
  showIncomplete(t, lang, form, gaps, change)
}

function showSaveFailure(
  deps: ActionDeps,
  form: EditFormPort,
  failure: SaveFailure | null,
  change: { status?: string, previousStatus?: string, conflict?: SaveOutcome['conflict'], applying?: boolean },
): void {
  form.setSessionExpired(failure?.code === 'UNAUTHENTICATED')
  if (!failure) return
  const { code, retryable, details } = failure
  const { t } = deps
  let fix: string | undefined
  const retry = statusRetry(t, form, change.status, change.previousStatus)
  const saveFailed = retry === undefined ? t('editor.saveFailed') : ''
  const setFormError = (text: string, tone?: 'error' | 'warning') => form.setFormError(withFix(failureDisplay(t, text, failure, { save: retry === undefined }), fix), tone)
  const answered = (lead: string) => answeredMessage(t, failure, lead)

  if (code === 'UNAUTHENTICATED') return

  if (code === 'MEDIA_TYPE_NOT_ACCEPTED' && mapMediaTypeRefusal(t, deps.lang?.(), form, details, change)) return

  if (code === 'VALIDATION' && details?.reason === 'tooLarge') {
    setFormError(t('editor.tooLarge'), 'warning')
    return
  }

  if (code === 'VALIDATION' && details?.reason === 'incomplete') {
    mapIncomplete(t, deps.lang?.(), form, details, change)
    return
  }

  if (code === 'VALIDATION' || code === 'DANGLING_REF') {
    const problems = localizedPathProblems(deps, details)
    fix = problems.fix
    const shown = problems.text || answered(saveFailed)
    if (code === 'VALIDATION' && mapRedirectRule(t, form, details, setFormError)) return
    if (mapBodyError(t, deps.lang?.(), form, failure, change)) return
    if (mapAliasError(t, deps.lang?.(), form, failure, change)) return
    const rows = mapRows(t, deps.lang?.(), form, failure)
    if (rows) {
      if (code === 'VALIDATION' && !problems.text && form.collection !== 'redirects') {
        if (rows.unmapped.length === 0) form.setFormError(t('editor.fixPageFields'), 'warning')
        else setFormError(withDetail(t, saveFailed, rows.unmapped.join('; ')), 'warning')
      } else setFormError(shown, problems.text ? 'warning' : undefined)
      return
    }
    if (code === 'VALIDATION' && mapFieldSchemaError(t, deps.lang?.(), form, failure)) return
    const mappedFields = mapFieldDetails(t, deps.lang?.(), form, problems.details)
    if (code === 'VALIDATION' && !problems.text && !hasAdditionalPropertiesProblem(details) && (mappedFields.length || hasOtherLocaleProblem(details, form))) {
      const unmapped = unmappedProblems(problems.details, mappedFields, form)
      if (unmapped.length === 0) form.setFormError(t('editor.fixPageFields'), 'warning')
      else setFormError(withDetail(t, saveFailed, unmapped.join('; ')), 'warning')
      return
    }
    if (hasAdditionalPropertiesProblem(details)) {
      const fields = [...new Set((details?.unknownProperties ?? []).map((entry) => entry.property))]
      setFormError(t(`editor.unknownFieldSent_${pluralRule(deps.lang?.(), fields.length)}`, { fields: fields.join(', '), n: fields.length }))
    } else setFormError(shown, problems.text ? 'warning' : undefined)
    return
  }

  if (change.conflict === 'gone') {
    form.setFormError(t('editor.conflictGone'), 'warning')
    return
  }

  if (isStaleConflict(failure)) {
    const stale = retry === undefined ? t('editor.conflictStale') : `${t('editor.conflictElsewhere')} ${retry}`
    form.setFormError(change.conflict === 'overlap' ? t('editor.conflictOverlap') : stale, 'warning')
    return
  }

  if (code === 'CONFLICT' && details?.reason === 'workingCopy') {
    setFormError(t('workingCopy.liveRefused'), 'warning')
    void form.liveRefused?.()
    return
  }

  if (code === 'CONFLICT') {
    const problems = localizedPathProblems(deps, details)
    fix = problems.fix
    mapFieldDetails(t, deps.lang?.(), form, problems.details)
    setFormError(problems.text || answered(t('editor.saveConflict')), problems.text ? 'warning' : undefined)
    return
  }

  if (code === 'PAYLOAD_TOO_LARGE') {
    setFormError(t('editor.tooLarge'), 'warning')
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

  const detail = answered(saveFailed)
  if (failure.status < 500 || failure.reached === false) {
    form.setFormError(failureDisplay(t, detail, failure))
    return
  }
  const hasId = !!errorIdOf(failure)
  if (change.applying) {
    const again = [...(retry === undefined ? [] : [retry]), ...(hasId ? [t('editor.errorIdHint')] : [])].join(' ')
    form.setFormError(withFix(failureDisplay(t, detail, failure), again))
    return
  }
  const hint = retry === undefined
    ? t(hasId ? 'editor.saveFailedServerHint' : 'editor.saveFailedRetryHint')
    : [retry, ...(hasId ? [t('editor.errorIdHint')] : [])].join(' ')
  const text = failureDisplay(t, detail || hint, failure)
  form.setFormError(detail ? withMessage(text, (message) => t('error.withHint', { message: withoutFinalPeriod(message), hint })) : text)
}

export function formMapErrors<I extends WithDeps & { form: EditFormPort, status?: string, previousStatus?: string }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.mapErrors', (ctx) => {
    const { deps, form, status, previousStatus } = ctx.input
    const out = saveOutcome(ctx, 'form.mapErrors')
    showSaveFailure(deps, form, out.failure, { status, previousStatus, conflict: out.conflict })
  })
}

/**
 * Says why a working copy was not published, as a refused publish of the entry does; without an answer from the server,
 * that the outcome is unknown.
 */
export function showApplyFailure(deps: ActionDeps, form: EditFormPort, failure: SaveFailure): void {
  form.clearErrors()
  if (failure.reached === false || answerTimedOut(failure)) {
    const id = errorIdPart(deps.t, failure)
    form.setFormError(compactText({ message: deps.t('workingCopy.applyUnknown'), fix: deps.t('workingCopy.applyUnknown.fix'), technical: id ? [id] : [] }), 'warning')
    return
  }
  const live = form.workflow()?.live
  showSaveFailure(deps, form, failure, { status: live, previousStatus: live, applying: true })
  const shown = form.formError()
  if (!shown || failure.details?.reason === 'incomplete') return
  const text = withMessage(joinTexts([deps.t('workingCopy.applyFailed'), shown]), (message) => message.trim())
  if (failure.status === 403) form.setFormError(withFix(text, deps.t('workingCopy.discardFailedRight')), 'warning')
  else form.setFormError(text, form.formErrorTone?.())
}

export function formRevealError<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.revealError', (ctx) => {
    if (ctx.result?.failed) ctx.input.form.revealError()
  })
}

export function formOutcome<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.outcome', (ctx) => {
    const { form } = ctx.input
    if (saveOutcome(ctx, 'form.outcome').failed) ctx.fail(plainText(form.formError()) || 'editor.saveFailed', { step: 'form.outcome' })
  })
}
