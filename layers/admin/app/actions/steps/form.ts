import type { ApiErrorDetails, ApiFieldError } from '#kestrel-admin/types/api'
import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import { answeredMessage, errorIdOf, errorIdPart, failureDisplay, isOutcomeUnknown, outcomeWords, type OutcomeWords, refusedDetail, retryableMessage, serverDetail, withDetail, withServerText, isUnexpectedServerError, withOwnFix } from '../../utils/api-failure'
import { withReferral } from '../../utils/server-error'
import { hiddenFix } from '../../utils/notice-place'
import { checkedField, missingFieldText, missingFix, missingText, refusalLines, type RefusalLines } from '../../utils/refusal-lines'
import { compactText, joinTexts, plainText, withFix, withMessage, type DisplayText } from '../../utils/display-text'
import type { BlockErrors } from '../../composables/useEditFormValidation'
import { bodyErrorsOf, fieldErrorsFromDetails, hasAdditionalPropertiesProblem, otherLocaleProblems, schemaProblemTarget, parseRowErrors, unparsedRowParts } from '../../utils/edit-form'
import { seesServerDetail } from '../../utils/reason-text'
import { isStaleConflict } from '../../utils/save-conflict'
import { pauseOf } from '../../utils/server-pause'
import { REDIRECT_RULES_FIELD, redirectRuleError } from '../../utils/redirect-rule-errors'
import { insert, schemaRowErrorsOf, type LostPlace, type RowErrorMap } from '../../utils/row-errors'
import { schemaProblemsOf, withoutNullBranch } from '../../utils/schema-problems'
import { BLOCK_ALIASES_FIELD } from '../../utils/block-fields'
import type { BlockRow } from '../../utils/block-tree'
import { boundaryCast } from '#kestrel/cast'
import { humanizeSchemaMessage, schemaMessageProblem } from '../../utils/schema-messages'
import { mediaTypeText } from '../../utils/media-type-text'
import { gapMarks } from '../../utils/gap-marks'
import { gapGroups, joinedPlaces, listedPlaces, placeLines, type ListedPlaces, type MarkedPlaces } from '../../utils/gap-places'
import { placesElsewhere, answeredList, incompleteNotice, type RefusedWrite } from '../../utils/gap-notice'
import { pluralRule } from '../../utils/validation-text'
import { humanizeFieldName } from '../../utils/humanize'
import { defineUiStep } from '../define'
import { localizedPathProblems, type PathProblems } from '../path-problems'
import { SLUG_FIELD } from '../../composables/usePathPreview'
import { blockMark, hasRow, isList, lostPlaces, placeIn } from '../refused-places'
import type { ActionDeps, EditFormPort, SaveFailure, SaveOutcome, Translate, WithDeps } from '../types'

export function saveOutcome<I>(ctx: ActionContext<I, SaveOutcome>, step: string): SaveOutcome {
  if (ctx.result === undefined) throw new Error(`form.reset must run before ${step}`)
  return ctx.result
}

interface Change { status?: string, previousStatus?: string, applying?: boolean }

function refusedLead(t: Translate, change: Change): string | undefined {
  return change.applying || change.status !== undefined ? undefined : t('editor.notSaved')
}

function say(t: Translate, lang: string | undefined, unsaid: string[], place: string, message: string): string {
  if (schemaMessageProblem(message) === null) unsaid.push(`${place}: ${message}`)
  return humanizeSchemaMessage(t, lang, message)
}

type SetFormError = (text: DisplayText, tone?: 'error' | 'warning') => void

type Refuse = (text: DisplayText, causes: readonly string[], keepsFix?: boolean) => void

function wordless(t: Translate, causes: readonly string[]): boolean {
  const general = [t('validation.refused'), t('validation.rowRefused')]
  return causes.every((cause) => general.includes(cause))
}

function beforeAdministrator(t: Translate, text: DisplayText, alone: boolean): DisplayText {
  if (typeof text === 'string' || text.unworded) return text
  const { fix, ...rest } = text
  return alone || fix === undefined ? rest : { ...rest, fix: withReferral(t, fix) }
}

const NO_PLACES: ListedPlaces = { lines: [], links: [], rest: 0 }

function placesText(t: Translate, said: string, places: ListedPlaces | undefined, lead: string | undefined, fix?: string): DisplayText {
  const { links } = places ?? NO_PLACES
  const listed = placeLines(t, places ?? NO_PLACES)
  return { message: [...(lead === undefined ? [] : [lead]), said].join(' '), ...(listed.length ? { lines: listed } : {}), ...(fix === undefined ? {} : { fix }), ...(links.length ? { places: links } : {}) }
}

const markedFix = (t: Translate, places: MarkedPlaces | undefined): string => places?.fix ?? t(places?.links.length === 1 ? 'editor.invalidFields.fix_one' : 'editor.invalidFields.fix')

function blocksProblemText(t: Translate, lang: string | undefined, form: EditFormPort, n: number, lead?: string): DisplayText {
  const places = form.markedBlockPlaces?.()
  return placesText(t, t(`editor.blocksHaveProblems_${pluralRule(lang, n)}`, { n }), places, lead, markedFix(t, places))
}

function refuseLost(t: Translate, lang: string | undefined, form: EditFormPort, lost: readonly LostPlace[], marked: { places?: MarkedPlaces, causes: readonly string[], lead?: string }, unsaid: string[], refuse: Refuse): void {
  const found = lostPlaces(t, lang, form, lost)
  unsaid.push(...found.unsaid)
  const { lines, links, rest } = marked.places ?? NO_PLACES
  const places = { lines: [...lines, ...found.lines], links: [...links, ...found.links], rest: rest + found.rest }
  if (found.unlisted) {
    const n = new Set(lost.map(({ path }) => path[0])).size
    refuse(placesText(t, t(`editor.refusedRow_${pluralRule(lang, n)}`, { n }), places, marked.lead, t(n === 1 ? 'editor.refusedRow.fix_one' : 'editor.refusedRow.fix')), found.causes, true)
    return
  }
  const n = places.lines.length + places.rest
  const fixes = [...(marked.places ? [markedFix(t, marked.places)] : []), ...(seesServerDetail() ? [t('editor.refusedPlace.adminFix')] : [])]
  refuse(placesText(t, t(`editor.refusedPlace_${pluralRule(lang, n)}`, { n }), places, marked.lead, fixes.join(' ') || undefined), marked.causes)
}

const causesOf = (marks: BlockErrors): string[] => [...marks.values()].flatMap((list) => list.map((mark) => mark.message))

function mapBodyError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change, unsaid: string[], refuse: Refuse): boolean {
  const blocksField = form.blocksField()
  if (!blocksField) return false
  const bodyErrors = bodyErrorsOf(failure, `${form.collection}.${blocksField}`)
  if (!bodyErrors.length) return false

  const map: BlockErrors = new Map()
  const unknown = failure.details?.unknownProperties ?? []
  const lost: LostPlace[] = []
  for (const bodyError of bodyErrors) {
    const refused = unknown.filter((entry) => entry.path === bodyError.pointer).map((entry) => entry.property)
    const worded = refused.length ? { ...bodyError, message: t(`editor.unknownBlockProperty_${pluralRule(lang, refused.length)}`, { fields: refused.join(', '), n: refused.length }), worded: true } : bodyError
    const resolved = blockMark(t, lang, form, worded)
    if (!resolved) {
      lost.push({ field: blocksField, path: bodyError.pointer.split('/').slice(1), message: worded.message, worded: refused.length > 0 })
      continue
    }
    if (!refused.length && schemaMessageProblem(bodyError.message) === null) unsaid.push(`${bodyError.pointer}: ${bodyError.message}`)
    const list = map.get(resolved.blockId) ?? []
    list.push({ field: resolved.field, message: resolved.message, path: resolved.path })
    map.set(resolved.blockId, list)
  }
  if (map.size) form.setBlockErrors(map)
  const lead = refusedLead(t, change)
  if (lost.length) refuseLost(t, lang, form, lost, { places: map.size ? form.markedBlockPlaces?.() ?? NO_PLACES : undefined, causes: causesOf(map), lead }, unsaid, refuse)
  else refuse(blocksProblemText(t, lang, form, map.size, lead), causesOf(map))
  return true
}

function textsOf(entry: unknown): string[] {
  if (typeof entry === 'string') return [entry]
  return typeof entry === 'object' && entry !== null ? Object.values(entry).flatMap(textsOf) : []
}

function markedPlaces(form: EditFormPort, said: readonly string[] = []): MarkedPlaces | undefined {
  const parts = [form.markedFields?.(), form.markedRows?.(), form.markedBlockPlaces?.()].filter((places) => places !== undefined).filter(({ lines }) => lines.length > 0)
  return parts.length ? joinedPlaces([...parts, ...(said.length ? [{ lines: [...said], links: [], rest: 0 }] : [])]) : undefined
}

const fieldsText = (t: Translate, lang: string | undefined, places: MarkedPlaces, lead: string | undefined): DisplayText =>
  placesText(t, t(`editor.invalidFields_${pluralRule(lang, places.lines.length + places.rest)}`), places, lead, markedFix(t, places))

function markedText(t: Translate, lang: string | undefined, form: EditFormPort, lead: string | undefined, said?: readonly string[]): DisplayText {
  const places = markedPlaces(form, said)
  return places === undefined ? { message: t('editor.fixPageFields'), fix: t('editor.fixPageFields.fix') } : fieldsText(t, lang, places, lead)
}

function rowsText(t: Translate, lang: string | undefined, form: EditFormPort, lead: string | undefined): DisplayText | undefined {
  const marked = form.markedRows?.()
  if (!marked?.count) return undefined
  return placesText(t, t(`editor.rowsHaveProblems_${pluralRule(lang, marked.count)}`, { n: marked.count }), marked, lead, markedFix(t, marked))
}

const namedList = (form: EditFormPort, step: string | undefined): string | undefined => checkedField(step) ?? (form.collection === 'redirects' ? REDIRECT_RULES_FIELD : undefined)

function countedList(form: EditFormPort, step: string | undefined): string | undefined {
  const lists = form.fieldKeys().filter((field) => isList(form, field))
  const named = namedList(form, step)
  if (named !== undefined) return lists.find((field) => field === named)
  return lists.length === 1 && !form.blocksField() ? lists[0] : undefined
}

function mapMediaTypeRefusal(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change, unsaid: string[], refuse: Refuse): boolean {
  const refs = (failure.details?.refs ?? []).filter((ref) => ref.contentType !== undefined && ref.accept !== undefined)
  const blocksField = form.blocksField()
  const blockErrors: BlockErrors = new Map()
  const fieldMessages: string[] = []
  const rowErrors: Record<string, RowErrorMap> = {}
  const lost: LostPlace[] = []
  let plain = false
  for (const ref of refs) {
    const message = mediaTypeText(t, ref.accept ?? [], ref.contentType ?? '')
    const path = (ref.path ?? []).map(String)
    const inBlocks = blocksField !== undefined && ref.field === blocksField && path.length > 0
    const block = inBlocks ? blockMark(t, lang, form, { pointer: `/${path.join('/')}`, message, worded: true }) : null
    if (block) {
      blockErrors.set(block.blockId, [...(blockErrors.get(block.blockId) ?? []), { field: block.field, message: block.message, path: block.path }])
      continue
    }
    const place = isList(form, ref.field) && path.length > 0 ? placeIn(form, ref.field, path) : []
    if (inBlocks || place === null || !form.fieldKeys().includes(ref.field)) {
      lost.push({ field: ref.field, path, message, worded: true })
      continue
    }
    if (place.length > 0) insert(rowErrors[ref.field] ??= {}, place, message)
    else {
      form.setFieldError(ref.field, message)
      plain = true
    }
    fieldMessages.push(message)
  }
  for (const [field, rows] of Object.entries(rowErrors)) form.setRowErrors(field, rows)
  if (blockErrors.size) form.setBlockErrors(blockErrors)
  const lead = refusedLead(t, change)
  const causes = [...causesOf(blockErrors), ...fieldMessages]
  if (lost.length) refuseLost(t, lang, form, lost, { places: markedPlaces(form), causes, lead }, unsaid, refuse)
  else if (blockErrors.size && !fieldMessages.length) form.setFormError(blocksProblemText(t, lang, form, blockErrors.size, lead), 'warning')
  else if (causes.length) form.setFormError((plain || blockErrors.size ? undefined : rowsText(t, lang, form, lead)) ?? markedText(t, lang, form, lead), 'warning')
  return refs.length > 0
}

function mapMissingReferences(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change, unsaid: string[], refuse: Refuse): boolean {
  const refs = failure.details?.refs ?? []
  if (refs.length === 0) return false
  const held = refs.filter(({ field }) => form.fieldKeys().includes(field))
  const lost = refs.filter((ref) => !held.includes(ref)).map(({ field, to }) => ({ field, path: [], message: missingText(t, to), worded: true }))
  for (const { field, to } of held) form.setFieldError(field, missingFieldText(t, to))
  const found = held.map(({ field, to }) => {
    const { where = knownLabel(form, field) ?? '', pointer = `/${field}`, hiddenBy = [] } = form.referencePlace?.(field) ?? {}
    return { label: where, pointer, hiddenBy, cause: missingText(t, to) }
  })
  const fix = [missingFix(t, held.map(({ to }) => to)), hiddenFix(t, lang ?? 'en', found)].filter(Boolean).join(' ')
  const places = { ...listedPlaces(found), fix }
  const causes = found.map(({ cause }) => cause)
  const lead = refusedLead(t, change)
  if (lost.length) refuseLost(t, lang, form, lost, { places: held.length ? places : undefined, causes, lead }, unsaid, refuse)
  else refuse(fieldsText(t, lang, places, lead), causes)
  return true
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

function mapAliasError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change, unsaid: string[], refuse: Refuse): boolean {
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
    list.push({ message: say(t, lang, unsaid, `${BLOCK_ALIASES_FIELD} ${blockId}`, serverDetail(message)), alias: true })
    map.set(blockId, list)
  }
  if (map.size) form.setBlockErrors(map)
  if (unmapped || !map.size) return false

  refuse(blocksProblemText(t, lang, form, map.size, refusedLead(t, change)), causesOf(map))
  return true
}

interface MappedRows { unmapped: string[], marked: string[], lost: LostPlace[] }

function mapRowError(t: Translate, lang: string | undefined, form: EditFormPort, { message, step }: SaveFailure, unsaid: string[]): MappedRows | null {
  const rows = parseRowErrors(message, form.collection)
  if (!rows.length) return null
  const unmapped = unparsedRowParts(message, form.collection)
  const list = countedList(form, step)
  const missing = rows.filter(({ row }) => list === undefined || !hasRow(form, list, row))
  const lost = missing.map((row) => ({ field: list ?? namedList(form, step), path: [String(row.row)], message: row.message }))
  if (list === undefined) return { unmapped, marked: [], lost }

  const shown = rows.filter((row) => !missing.includes(row)).map((row): [number, string] => {
    const said = say(t, lang, unsaid, `Row ${row.row + 1}`, row.message)
    return [row.row, schemaMessageProblem(row.message) === null ? t('validation.rowRefused') : said]
  })
  if (shown.length) form.setRowErrors(list, Object.fromEntries(shown))
  return { unmapped, marked: shown.map(([, text]) => text), lost }
}

function markedDetails(form: EditFormPort, details: ApiErrorDetails | undefined): ApiErrorDetails | undefined {
  if (!details?.fields) return details
  const shown = form.locales?.().locale
  const schema = form.gapSchema?.().fields ?? {}
  const isHere = ({ field, locale }: ApiFieldError) => !locale || shown === undefined || locale === shown || schema[field]?.localized !== true
  return { ...details, fields: details.fields.filter((entry) => entry.reason !== 'translationIncomplete' && isHere(entry)) }
}

function withLanguagePlaces(form: EditFormPort, details: ApiErrorDetails | undefined, text: string): DisplayText {
  const where = form.locales?.()
  const named = [...(details?.fields ?? []), ...(details?.conflicts ?? [])].flatMap((entry) => (entry.locale && entry.locale !== where?.locale && where?.locales.includes(entry.locale) ? [entry.locale] : []))
  const places = [...new Set(named)].map((locale) => ({ label: locale.toUpperCase(), locale })).filter((place) => text.includes(place.label))
  return places.length ? { message: text, places: places.sort((a, b) => text.indexOf(a.label) - text.indexOf(b.label)) } : text
}

function pathNotice(t: Translate, form: EditFormPort, details: ApiErrorDetails | undefined, text: string, change: Change): DisplayText {
  const lead = refusedLead(t, change)
  const said = withLanguagePlaces(form, details, text)
  return lead ? joinTexts([lead, said]) : said
}

function addressNotice(t: Translate, form: EditFormPort, { details, taken }: PathProblems, marked: readonly { field: string, text: string }[], change: Change): DisplayText | undefined {
  if (!taken || !marked.some(({ field, text }) => field === SLUG_FIELD && text === taken.message)) return undefined
  if (typeof withLanguagePlaces(form, details, taken.message) !== 'string') return undefined
  const label = form.fieldLabel?.(SLUG_FIELD) ?? humanizeFieldName(SLUG_FIELD)
  return placesText(t, taken.message, { lines: [label], links: [{ label, pointer: `/${SLUG_FIELD}` }], rest: 0 }, refusedLead(t, change), taken.fix)
}

function mapFieldDetails(t: Translate, lang: string | undefined, form: EditFormPort, { details, texts }: PathProblems, unsaid: string[]): { field: string, text: string }[] {
  const fields = fieldErrorsFromDetails(markedDetails(form, details), form.fieldKeys(), form.locales?.())
  return fields.map(({ field, message, reason }) => {
    const text = texts.includes(message) ? message : say(t, lang, unsaid, field, serverDetail(message))
    form.setFieldError(field, text, reason)
    return { field, text }
  })
}

function mapRows(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, unsaid: string[]): MappedRows | null {
  return mapRowError(t, lang, form, failure, unsaid) ?? mapSchemaRowError(t, lang, form, failure, unsaid)
}

function mapFieldSchemaError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, change: Change, unsaid: string[], refuse: Refuse): boolean {
  const field = form.fieldKeys().find((key) => failure.step === `validate.check:${form.collection}.${key}`)
  const problems = (field === undefined ? null : schemaProblemsOf(failure, `${form.collection}.${field}`)) ?? []
  if (field === undefined || problems.length === 0) return false
  const worded = problems.filter((problem) => schemaMessageProblem(problem.message) !== null)
  for (const { path, message } of problems.filter((problem) => !worded.includes(problem))) unsaid.push(`${path === '/' ? field : `${field} ${path}`}: ${message}`)
  const text = [...new Set((worded.length > 0 ? worded : problems).map((problem) => humanizeSchemaMessage(t, lang, problem.message)))].join(' ')
  form.setFieldError(field, text)
  refuse(markedText(t, lang, form, refusedLead(t, change)), [text])
  return true
}

function problemField(path: string): string {
  return path.replace(/^\$\.?|^\//, '').split(/[./]/)[0] ?? ''
}

function hasOtherLocaleProblem(details: ApiErrorDetails | undefined, form: EditFormPort): boolean {
  const where = form.locales?.()
  return where !== undefined && otherLocaleProblems(details, form.fieldKeys(), where).length > 0
}

const knownLabel = (form: EditFormPort, field: string): string | undefined =>
  form.fieldKeys().includes(field) ? form.fieldLabel?.(field) ?? humanizeFieldName(field) : undefined

function unmappedRefusal(t: Translate, lang: string | undefined, details: ApiErrorDetails | undefined, mapped: string[], form: EditFormPort): { said: RefusalLines, raw: string[] } {
  const said: RefusalLines = { lines: [], rest: false }
  const raw: string[] = []
  const add = (one: ApiErrorDetails, field: string, name: string | undefined, message: string) => {
    const worded = refusalLines(t, one, { label: () => name, lang, blocksField: form.blocksField() })
    said.lines.push(...worded.lines.filter((line) => !said.lines.includes(line)))
    said.rest ||= worded.rest
    raw.push(`${field}: ${message}`)
  }
  const nameOf = (field: string) => knownLabel(form, field)
  for (const field of details?.fields ?? []) {
    if (!mapped.includes(field.field)) add({ fields: [field] }, field.field, nameOf(field.field), field.message)
  }
  const where = form.locales?.()
  for (const problem of withoutNullBranch(details?.problems ?? [])) {
    const target = where ? schemaProblemTarget(problem.path, form.fieldKeys(), where.locales) : null
    if (target?.locale !== undefined && target.locale !== where?.locale) {
      const locale = target.locale.toUpperCase()
      add({ problems: [problem] }, `${target.field} (${locale})`, `${nameOf(target.field) ?? humanizeFieldName(target.field)} (${locale})`, problem.message)
    } else if (!mapped.includes(problemField(problem.path))) add({ problems: [problem] }, problemField(problem.path), nameOf(problemField(problem.path)), problem.message)
  }
  return { said, raw }
}

function nameRowProblems({ details }: SaveFailure): MappedRows | null {
  const problems = withoutNullBranch(details?.problems ?? [])
  if (problems.length === 0 || !problems.every(({ path }) => /^\/\d+(\/|$)/.test(path))) return null
  return { unmapped: [], marked: [], lost: problems.map(({ path, message }) => ({ path: path.split('/').slice(1), message })) }
}

function mapSchemaRowError(t: Translate, lang: string | undefined, form: EditFormPort, failure: SaveFailure, unsaid: string[]): MappedRows | null {
  const field = checkedField(failure.step)
  if (field === undefined) return nameRowProblems(failure)
  if (form.fieldKeys().includes(field) && !isList(form, field)) return null
  const mapped = schemaRowErrorsOf(t, lang, failure, `${form.collection}.${field}`, (path) => placeIn(form, field, path))
  if (!mapped) return null

  if (Object.keys(mapped.rows).length) form.setRowErrors(field, mapped.rows)
  unsaid.push(...mapped.unworded ?? [])
  return { unmapped: mapped.unplaced, marked: textsOf(mapped.rows), lost: mapped.lost ?? [] }
}

function mapRedirectRule(t: Translate, form: EditFormPort, details: ApiErrorDetails | undefined, setFormError: (text: string) => void): boolean {
  if (form.collection !== 'redirects') return false
  const rejected = redirectRuleError(t, details)
  if (!rejected) return false

  const repeater = countedList(form, undefined)
  if (rejected.row !== undefined && repeater && hasRow(form, repeater, rejected.row - 1)) {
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

    const lead = status === undefined ? deps.t(form.applyingCopy?.() ? 'workingCopy.applyFailed' : 'editor.notSaved') : undefined
    const say = (build: (blocks: number) => DisplayText, blocks: number) => {
      form.setFormError(build(blocks), 'warning')
      form.followNotice?.(build)
    }
    if (!form.validateAll()) {
      form.validateBlocks()
      if (!refusedForGaps()) say(() => markedText(deps.t, deps.lang?.(), form, lead), 0)
      out.failed = true
      ctx.fail(plainText(form.formError()))
    }

    const n = form.validateBlocks()
    if (n > 0) {
      if (!refusedForGaps()) say((blocks) => blocksProblemText(deps.t, deps.lang?.(), form, blocks, lead), n)
      out.failed = true
      ctx.fail(plainText(form.formError()))
    }

    if (form.limitsBlock()) {
      out.failed = true
      ctx.fail(deps.t('editor.limit.refused'))
    }
  })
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
    if (shown && lead && !out.led && !(out.failure && isOutcomeUnknown(out.failure)) && out.failure?.details?.reason !== 'incomplete') form.setFormError(joinTexts([lead, shown]), form.formErrorTone?.())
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
  const named = [gaps, form.fieldKeys(), form.values?.() ?? null, form.gapSchema?.() ?? { fields: {}, blocks: [] }, lang ?? 'en', t, form.locales?.().locale] as const
  const paths = gapGroups(gaps).flatMap((group) => group.paths)
  const shown = form.locales?.().locale
  const groups = gapGroups(gaps)
  const elsewhere = placesElsewhere(groups, shown, form.gapSchema?.().fields ?? {})
  form.setFormError(incompleteNotice(t, write, answeredList(...named), { paths, blocksField: form.blocksField(), elsewhere }), 'warning')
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

/** `failure` with the words for what the write did to the entry, should no answer to it have come. */
export function sentAs(t: Translate, form: EditFormPort, failure: SaveFailure, status?: string, previous?: string): SaveFailure & { outcome?: OutcomeWords } {
  const live = form.workflow()?.live
  const moved = live !== undefined && status !== undefined && previous !== undefined && status !== previous
  const name = moved && status === live ? 'publish' : moved && previous === live ? 'unpublish' : form.mode === 'multi' && form.id === 'new' ? 'entryCreate' : undefined
  return name === undefined ? failure : { ...failure, outcome: outcomeWords(t, name) }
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
  const sent = sentAs(t, form, failure, change.status, change.previousStatus)
  let fix: string | undefined
  const retry = statusRetry(t, form, change.status, change.previousStatus)
  const saveFailed = retry === undefined ? t('editor.saveFailed') : ''
  const unsaid: string[] = []
  const show = (text: DisplayText, alone: boolean, tone?: 'error' | 'warning') => {
    const own = seesServerDetail() ? text : beforeAdministrator(t, text, alone)
    const said = unsaid.length === 0 ? text : withServerText(t, own, unsaid.join('; '))
    form.setFormError(withFix(failureDisplay(t, said, sent, { save: retry === undefined }), fix), tone)
  }
  const setFormError: SetFormError = (text, tone) => show(text, true, tone)
  const refuse: Refuse = (text, causes, keepsFix = false) => {
    const alone = wordless(t, causes)
    show(text, alone && !keepsFix, alone ? 'error' : 'warning')
  }
  const answered = (lead: string) => answeredMessage(t, failure, lead, { field: (field) => knownLabel(form, field) })

  if (code === 'UNAUTHENTICATED') return

  if (pauseOf(failure)) {
    show(retryableMessage(t, details, retry === undefined ? t('editor.notSaved') : ''), true, 'warning')
    return
  }

  if (code === 'MEDIA_TYPE_NOT_ACCEPTED' && mapMediaTypeRefusal(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return

  if (code === 'DANGLING_REF' && mapMissingReferences(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return

  if (code === 'VALIDATION' && details?.reason === 'tooLarge') {
    setFormError(t('editor.tooLarge'), 'warning')
    return
  }

  if (code === 'VALIDATION' && details?.reason === 'incomplete') {
    mapIncomplete(t, deps.lang?.(), form, details, change)
    return
  }

  if (code === 'VALIDATION' || code === 'DANGLING_REF') {
    const problems = localizedPathProblems(deps, details, undefined, form.namesStartPage?.())
    fix = problems.fix ?? problems.languageFix
    const shown = problems.text ? pathNotice(t, form, details, problems.text, change) : answered(saveFailed)
    if (code === 'VALIDATION' && mapRedirectRule(t, form, details, setFormError)) return
    if (mapBodyError(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    if (mapAliasError(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    const rows = mapRows(t, deps.lang?.(), form, failure, unsaid)
    if (rows) {
      if (code === 'VALIDATION' && !problems.text) {
        unsaid.unshift(...rows.unmapped)
        const lead = refusedLead(t, change)
        const text = rowsText(t, deps.lang?.(), form, lead)
        if (rows.lost.length) refuseLost(t, deps.lang?.(), form, rows.lost, { places: rows.marked.length ? form.markedRows?.() : undefined, causes: rows.marked, lead }, unsaid, refuse)
        else if (text === undefined) refuse(saveFailed, [])
        else refuse(text, rows.marked)
      } else setFormError(shown, problems.text ? 'warning' : undefined)
      return
    }
    if (code === 'VALIDATION' && mapFieldSchemaError(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    const marked = mapFieldDetails(t, deps.lang?.(), form, problems, unsaid)
    const mappedFields = marked.map(({ field }) => field)
    if (code === 'VALIDATION' && !problems.text && !hasAdditionalPropertiesProblem(details) && (mappedFields.length || hasOtherLocaleProblem(details, form))) {
      const { said, raw } = unmappedRefusal(t, deps.lang?.(), problems.details, mappedFields, form)
      const texts = marked.map(({ text }) => text)
      if (marked.length) {
        if (said.rest) unsaid.unshift(...raw)
        refuse(markedText(t, deps.lang?.(), form, refusedLead(t, change), said.lines), [...texts, ...said.lines])
      } else refuse(refusedDetail(t, saveFailed, { lines: said.lines, rest: said.rest }, raw.join('; ')), said.lines)
      return
    }
    if (hasAdditionalPropertiesProblem(details)) {
      const fields = [...new Set((details?.unknownProperties ?? []).map((entry) => entry.property))]
      setFormError(t(`editor.unknownFieldSent_${pluralRule(deps.lang?.(), fields.length)}`, { fields: fields.join(', '), n: fields.length }))
    } else {
      const address = addressNotice(t, form, problems, marked, change)
      if (address) form.setFormError(failureDisplay(t, address, sent, { save: retry === undefined }), 'warning')
      else setFormError(shown, problems.text ? 'warning' : undefined)
    }
    return
  }

  if (change.conflict === 'gone') {
    form.setFormError(t('editor.conflictGone'), 'warning')
    return
  }

  if (isStaleConflict(failure)) {
    const stale = retry === undefined ? { message: t('editor.conflictStale'), fix: t('editor.conflictStale.fix') } : { message: t('editor.conflictElsewhere'), fix: retry }
    form.setFormError(change.conflict === 'overlap' ? t('editor.conflictOverlap') : stale, 'warning')
    return
  }

  if (code === 'CONFLICT' && details?.reason === 'workingCopy') {
    setFormError({ message: t('workingCopy.liveRefused'), fix: t('workingCopy.liveRefused.fix') }, 'warning')
    void form.liveRefused?.()
    return
  }

  if (code === 'CONFLICT') {
    const problems = localizedPathProblems(deps, details, undefined, form.namesStartPage?.())
    fix = problems.fix
    const marked = mapFieldDetails(t, deps.lang?.(), form, problems, unsaid)
    const address = addressNotice(t, form, problems, marked, change)
    if (address) form.setFormError(failureDisplay(t, address, sent, { save: retry === undefined }), 'warning')
    else setFormError(problems.text ? pathNotice(t, form, details, problems.text, change) : answered(t('editor.saveConflict')), problems.text ? 'warning' : undefined)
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
    setFormError(retryableMessage(t, details, saveFailed))
    return
  }

  const detail = answered(saveFailed)
  if (failure.status < 500 || failure.reached === false || isOutcomeUnknown(failure)) {
    form.setFormError(failureDisplay(t, detail, sent, { save: form.id !== 'new' }))
    return
  }
  const hasId = !!errorIdOf(failure)
  const unexpected = isUnexpectedServerError(failure)
  if (change.applying || unexpected) {
    const again = unexpected ? undefined : [...(retry === undefined ? [] : [retry]), ...(hasId ? [t('editor.errorIdHint')] : [])].join(' ')
    form.setFormError(withFix(failureDisplay(t, detail, failure), again))
    return
  }
  const hint = [retry ?? t('editor.saveFailedRetryHint'), ...(hasId ? [t('editor.errorIdHint')] : [])].join(' ')
  form.setFormError(withOwnFix(failureDisplay(t, detail, failure), failure, hint))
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
  if (isOutcomeUnknown(failure)) {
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
