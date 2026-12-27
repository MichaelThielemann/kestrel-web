import type { ApiErrorDetails, ApiFieldError } from '#kestrel-admin/types/api'
import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import {
  answeredMessage,
  errorIdOf,
  errorIdPart,
  failureDisplay,
  isOutcomeUnknown,
  outcomeWords,
  type OutcomeWords,
  refusedDetail,
  retryableMessage,
  serverDetail,
  withServerText,
  isUnexpectedServerError,
  withOwnFix,
} from '../../utils/api-failure'
import { withReferral } from '../../utils/server-error'
import { hiddenFix, liesIn } from '../../utils/notice-place'
import {
  checkedField,
  missingFieldText,
  missingFix,
  missingText,
  refusalLines,
  type RefusalLines,
} from '../../utils/refusal-lines'
import {
  compactText,
  joinTexts,
  linesOf,
  messageOf,
  partsOf,
  plainText,
  withFix,
  withMessage,
  type DisplayText,
} from '../../utils/display-text'
import type { BlockErrors } from '../../composables/useEditFormValidation'
import {
  bodyErrorsOf,
  fieldErrorsFromDetails,
  hasAdditionalPropertiesProblem,
  otherLocaleProblems,
  schemaProblemTarget,
  parseRowErrors,
  unparsedRowParts,
} from '../../utils/edit-form'
import { isKeptReason, seesServerDetail } from '../../utils/reason-text'
import { isStaleConflict, isVersionHidden } from '../../utils/save-conflict'
import { pauseOf } from '../../utils/server-pause'
import { redirectRuleError, redirectRuleList, redirectRulePlace } from '../../utils/redirect-rule-errors'
import { besides, insert, schemaRowErrorsOf, type LostPlace, type RowErrorMap } from '../../utils/row-errors'
import { schemaProblemsOf, withoutNullBranch } from '../../utils/schema-problems'
import { BLOCK_ALIASES_FIELD } from '../../utils/block-fields'
import type { BlockRow } from '../../utils/block-tree'
import { boundaryCast } from '#kestrel/cast'
import { humanizeSchemaMessage, schemaMessageProblem } from '../../utils/schema-messages'
import { mediaTypeFieldText, fixApart } from '../../utils/media-type-text'
import { gapMarks } from '../../utils/gap-marks'
import {
  countOf,
  gapGroups,
  inFormOrder,
  listedPlaces,
  placeLines,
  placeName,
  type ListedPlaces,
  type MarkedPlace,
} from '../../utils/gap-places'
import { placesElsewhere, answeredList, incompleteNotice, type RefusedWrite } from '../../utils/gap-notice'
import { causeAndFix, pluralRule } from '../../utils/validation-text'
import { needsOtherAddress } from '../../utils/taken-address'
import { formatCount } from '../../utils/count-format'
import { unreadText } from '../../utils/unread-text'
import { humanizeFieldName } from '../../utils/humanize'
import type { Corrections } from '#kestrel-core/app/types/api'
import { correctionsNotice, givenIn } from '../../utils/corrections'
import { ruleAddressAt } from '../../utils/redirect-hints'
import { defineUiStep } from '../define'
import { localizedPathProblems, type PathProblems } from '../path-problems'
import { blockMark, hasRow, isList, lostPlaces, placeIn } from '../refused-places'
import type { ActionDeps, EditFormPort, SaveFailure, SaveOutcome, Translate, WithDeps } from '../types'

export function saveOutcome<I>(ctx: ActionContext<I, SaveOutcome>, step: string): SaveOutcome {
  if (ctx.result === undefined) throw new Error(`form.reset must run before ${step}`)
  return ctx.result
}

interface Change {
  status?: string
  previousStatus?: string
  applying?: boolean
}

function refusedLead(t: Translate, form: EditFormPort, change: Change): string | undefined {
  const live = form.workflow()?.live
  if (change.applying || (change.status !== undefined && change.status !== live)) return undefined
  const { lead } = refusedWrite(form, change)
  return lead && t(lead)
}

function noteLead(form: EditFormPort, out: SaveOutcome, lead: string | undefined): void {
  if (lead !== undefined && messageOf(form.formError()).startsWith(lead)) out.led = true
}

function say(t: Translate, lang: string | undefined, unsaid: string[], place: string, message: string): string {
  if (schemaMessageProblem(message) === null) unsaid.push(`${place}: ${message}`)
  return humanizeSchemaMessage(t, lang, message)
}

type SetFormError = (text: DisplayText, tone?: 'error' | 'warning') => void

type Refuse = (
  build: () => DisplayText,
  causes: readonly string[],
  more?: { keepsFix?: boolean; left?: () => boolean },
) => void

const marksAny = (form: EditFormPort): boolean => (form.markedPlaces?.() ?? []).length > 0

function wordless(t: Translate, causes: readonly string[]): boolean {
  const general = [t('validation.refused'), t('validation.rowRefused')]
  return causes.every((cause) => general.includes(cause))
}

function beforeAdministrator(t: Translate, text: DisplayText, alone: boolean): DisplayText {
  if (typeof text === 'string' || text.unworded) return text
  const { fix, ...rest } = text
  return alone || fix === undefined ? rest : { ...rest, fix: withReferral(t, fix) }
}

function withUnmarked(
  t: Translate,
  lang: string | undefined,
  details: ApiErrorDetails | undefined,
  text: DisplayText,
): DisplayText {
  const n = (details?.problemsTotal ?? 0) - (details?.problems?.length ?? 0)
  if (n <= 0) return text
  const line = t(`editor.unmarkedErrors${details?.problemsTotalIsAtLeast ? 'AtLeast' : ''}_${pluralRule(lang, n)}`, {
    n: formatCount(n, lang ?? 'en'),
  })
  const parts = partsOf(text)
  return {
    ...parts,
    lines: [...linesOf(text), line],
    ...(parts.fix === undefined ? {} : { fix: savingAgain(t, parts.fix) }),
  }
}

function savingAgain(t: Translate, fix: string): string {
  for (const [plain, again] of [
    ['editor.invalidFields.fix_one', 'editor.invalidFields.fixAgain_one'],
    ['editor.invalidFields.fix', 'editor.invalidFields.fixAgain'],
  ] as const) {
    const said = t(plain)
    if (fix === said || fix.startsWith(`${said} `)) return t(again) + fix.slice(said.length)
  }
  return fix
}

function placesText(
  t: Translate,
  said: string,
  places: ListedPlaces,
  lead: string | undefined,
  fix?: string,
): DisplayText {
  const { links } = places
  const listed = placeLines(t, places)
  return {
    message: [...(lead === undefined ? [] : [lead]), said].join(' '),
    ...(listed.length ? { lines: listed } : {}),
    ...(fix === undefined ? {} : { fix }),
    ...(links.length ? { places: links } : {}),
  }
}

function markedFix(t: Translate, lang: string | undefined, places: readonly MarkedPlace[], own?: string): string {
  const fix =
    own ?? t(countOf(listedPlaces(places)) === 1 ? 'editor.invalidFields.fix_one' : 'editor.invalidFields.fix')
  return [fix, hiddenFix(t, lang ?? 'en', places)].filter(Boolean).join(' ')
}

function ownMarks(form: EditFormPort): { own: MarkedPlace[]; noticed: boolean } {
  const marked = form.markedPlaces?.() ?? []
  const elsewhere = form.noticedFields?.() ?? []
  const own = marked.filter(({ pointer = '', place = pointer }) => !elsewhere.some((name) => liesIn(place, name)))
  return { own, noticed: own.length < marked.length }
}

function refuseLost(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  lost: readonly LostPlace[],
  marked: { causes: readonly string[]; lead?: string; fix?: string },
  unsaid: string[],
  refuse: Refuse,
): void {
  const valueOf = ({ field }: LostPlace) =>
    JSON.stringify(field === undefined ? form.values?.() : form.values?.()[field])
  const sent = new Map(lost.map((place) => [place.field, valueOf(place)]))
  const left = () => lost.filter((place) => valueOf(place) === sent.get(place.field))
  const found = lostPlaces(t, lang, form, lost)
  unsaid.push(...found.unsaid)
  const build = (): DisplayText => {
    if (!left().length) return markedText(t, lang, form, marked.lead, { fix: marked.fix })
    const now = lostPlaces(t, lang, form, left())
    const own = fixApart(t, ownMarks(form).own)
    const places = fixApart(t, [...own.problems, ...now.places]).problems
    if (now.unlisted) {
      const n = new Set(left().map(({ path }) => path[0])).size
      return placesText(
        t,
        t(`editor.refusedRow_${pluralRule(lang, n)}`, { n }),
        listedPlaces(places),
        marked.lead,
        t(n === 1 ? 'editor.refusedRow.fix_one' : 'editor.refusedRow.fix'),
      )
    }
    const fixes = [
      ...(own.problems.length ? [markedFix(t, lang, own.problems, own.fix ?? marked.fix)] : []),
      ...(seesServerDetail() ? [t('editor.refusedPlace.adminFix')] : []),
    ]
    const listed = listedPlaces(places)
    const n = countOf(listed)
    return placesText(
      t,
      t(`editor.refusedPlace_${pluralRule(lang, n)}`, { n }),
      listed,
      marked.lead,
      fixes.join(' ') || undefined,
    )
  }
  refuse(build, found.unlisted ? found.causes : marked.causes, {
    keepsFix: found.unlisted,
    left: () => left().length > 0,
  })
}

function markedText(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  lead: string | undefined,
  {
    said = [],
    elsewhere = [],
    fix,
  }: { said?: readonly string[]; elsewhere?: readonly MarkedPlace[]; fix?: string } = {},
): DisplayText {
  const { own: here, noticed } = ownMarks(form)
  const marked = [...here, ...elsewhere]
  if (!marked.length && !said.length && noticed)
    return { message: [lead, t('editor.unshown.refusal')].filter(Boolean).join(' ') }
  if (!marked.length && !noticed) return { message: t('editor.fixPageFields'), fix: t('editor.fixPageFields.fix') }
  const own = fixApart(t, marked)
  const all = [...own.problems, ...said.map((label) => ({ label }))]
  const places = listedPlaces(all)
  const kind = all.every((place) => 'cause' in place && place.cause === t('validation.kept'))
    ? 'lockedFields'
    : 'invalidFields'
  return placesText(
    t,
    t(`editor.${kind}_${pluralRule(lang, countOf(places))}`),
    { ...places, links: places.links.filter(({ label }) => !said.includes(label)) },
    lead,
    markedFix(t, lang, own.problems, own.fix ?? fix),
  )
}

const causesOf = (marks: BlockErrors): string[] =>
  [...marks.values()].flatMap((list) => list.map((mark) => mark.message))

function mapBodyError(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
  const blocksField = form.blocksField()
  if (!blocksField) return false
  const bodyErrors = bodyErrorsOf(failure, `${form.collection}.${blocksField}`)
  if (!bodyErrors.length) return false

  const map: BlockErrors = new Map()
  const unknown = failure.details?.unknownProperties ?? []
  const lost: LostPlace[] = []
  for (const bodyError of bodyErrors) {
    const refused = unknown.filter((entry) => entry.path === bodyError.pointer).map((entry) => entry.property)
    const worded = refused.length
      ? {
          ...bodyError,
          message: t(`editor.unknownBlockProperty_${pluralRule(lang, refused.length)}`, {
            fields: refused.join(', '),
            n: refused.length,
          }),
          worded: true,
        }
      : bodyError
    const resolved = blockMark(t, lang, form, worded)
    if (!resolved) {
      lost.push({
        field: blocksField,
        path: bodyError.pointer.split('/').slice(1),
        message: worded.message,
        worded: refused.length > 0,
      })
      continue
    }
    if (!refused.length && schemaMessageProblem(bodyError.message) === null)
      unsaid.push(`${bodyError.pointer}: ${bodyError.message}`)
    const list = map.get(resolved.blockId) ?? []
    list.push({ field: resolved.field, message: resolved.message, path: resolved.path })
    map.set(resolved.blockId, list)
  }
  if (map.size) form.setBlockErrors(map)
  const lead = refusedLead(t, form, change)
  if (lost.length) refuseLost(t, lang, form, lost, { causes: causesOf(map), lead }, unsaid, refuse)
  else refuse(() => markedText(t, lang, form, lead), causesOf(map))
  return true
}

function textsOf(entry: unknown): string[] {
  if (typeof entry === 'string') return [entry]
  return typeof entry === 'object' && entry !== null ? Object.values(entry).flatMap(textsOf) : []
}

const namedList = ({ step, details }: SaveFailure): string | undefined =>
  checkedField(step) ?? details?.fields?.[0]?.field

function countedList(form: EditFormPort, failure: SaveFailure): string | undefined {
  const lists = form.fieldKeys().filter((field) => isList(form, field))
  const named = namedList(failure)
  if (named !== undefined) return lists.find((field) => field === named)
  return lists.length === 1 && !form.blocksField() ? lists[0] : undefined
}

interface RefusedPlace {
  field: string
  path: string[]
  message: string
}

function markPlaces(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  refused: readonly RefusedPlace[],
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): void {
  const blocksField = form.blocksField()
  const blockMarks: BlockErrors = new Map()
  const fieldErrors: Record<string, string> = {}
  const causes: string[] = []
  const rowMarks: Record<string, RowErrorMap> = {}
  const lost: LostPlace[] = []
  for (const { field, path, message } of refused) {
    const inBlocks = blocksField !== undefined && field === blocksField && path.length > 0
    const block = inBlocks ? blockMark(t, lang, form, { pointer: `/${path.join('/')}`, message, worded: true }) : null
    if (block) {
      blockMarks.set(block.blockId, [
        ...(blockMarks.get(block.blockId) ?? []),
        { field: block.field, message: block.message, path: block.path },
      ])
      continue
    }
    const place = isList(form, field) && path.length > 0 ? placeIn(form, field, path) : []
    if (inBlocks || place === null || !form.fieldKeys().includes(field)) {
      lost.push({ field, path, message, worded: true })
      continue
    }
    if (place.length > 0) insert((rowMarks[field] ??= {}), place, message)
    else fieldErrors[field] = besides(fieldErrors[field], message)
    causes.push(message)
  }
  for (const [field, text] of Object.entries(fieldErrors)) form.setFieldError(field, text)
  for (const [field, rows] of Object.entries(rowMarks)) form.setRowErrors(field, rows)
  if (blockMarks.size) form.setBlockErrors(blockMarks)
  causes.push(...causesOf(blockMarks))
  const lead = refusedLead(t, form, change)
  if (lost.length) refuseLost(t, lang, form, lost, { causes, lead }, unsaid, refuse)
  else if (causes.length) {
    const build = () => markedText(t, lang, form, lead)
    form.setFormError(build(), 'warning')
    form.followNotice?.(() => (marksAny(form) ? build() : ''))
  }
}

function mapMediaTypeRefusal(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
  const refused = (failure.details?.refs ?? []).flatMap(({ field, path, accept, contentType }) =>
    contentType === undefined || accept === undefined
      ? []
      : [{ field, path: (path ?? []).map(String), message: mediaTypeFieldText(t, accept, contentType) }],
  )
  markPlaces(t, lang, form, refused, change, unsaid, refuse)
  return refused.length > 0
}

function mapUnreadText(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
  const unread = unreadText(t, failure.details)
  if (unread === undefined || unread.field === '') return false
  const { field, segments: path, pointer, locale } = unread
  const message = causeAndFix(t, unread.cause, unread.fix)
  const schema = form.gapSchema?.() ?? { fields: {}, blocks: [] }
  if (locale === undefined || locale === form.locales?.().locale || schema.fields[field]?.localized !== true) {
    markPlaces(t, lang, form, [{ field, path, message }], change, unsaid, refuse)
    return true
  }
  const elsewhere = [
    {
      label: `${placeName(pointer, null, schema, lang ?? 'en', t)} (${locale.toUpperCase()})`,
      cause: message,
      ...(form.locales?.().locales.includes(locale) ? { locale } : {}),
    },
  ]
  refuse(() => markedText(t, lang, form, refusedLead(t, form, change), { elsewhere }), [message], { left: () => true })
  return true
}

function mapMissingReferences(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
  const refs = failure.details?.refs ?? []
  if (refs.length === 0) return false
  const held = refs.filter(({ field }) => form.fieldKeys().includes(field))
  const lost = refs
    .filter((ref) => !held.includes(ref))
    .map(({ field, to }) => ({ field, path: [], message: missingText(t, to), worded: true }))
  const targets = new Map<string, string[]>()
  for (const { field, to } of held) targets.set(field, [...(targets.get(field) ?? []), to])
  for (const [field, missing] of targets) form.setFieldError(field, missingFieldText(t, missing))
  const noticed = form.noticedFields?.() ?? []
  const fix = missingFix(
    t,
    held.flatMap(({ field, to }) => (noticed.includes(field) ? [] : [to])),
  )
  const causes = held.map(({ to }) => missingText(t, to))
  const lead = refusedLead(t, form, change)
  if (lost.length) refuseLost(t, lang, form, lost, { causes, lead, fix }, unsaid, refuse)
  else refuse(() => markedText(t, lang, form, lead, { fix }), causes)
  return true
}

function holdsBlock(blocks: BlockRow[], id: string): boolean {
  return blocks.some(
    (block) =>
      block.id === id ||
      Object.values(block.slots ?? {}).some(
        (children) => Array.isArray(children) && holdsBlock(boundaryCast<BlockRow[]>(children, 'json'), id),
      ),
  )
}

function aliasRefusals(failure: SaveFailure, collection: string): { blockId: string | undefined; message: string }[] {
  return (schemaProblemsOf(failure, `${collection}.${BLOCK_ALIASES_FIELD}`) ?? []).map((problem) => ({
    blockId: problem.path.split(/[./]/).filter(Boolean).at(-1),
    message: problem.message,
  }))
}

function mapAliasError(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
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
    list.push({
      message: say(t, lang, unsaid, `${BLOCK_ALIASES_FIELD} ${blockId}`, serverDetail(message)),
      alias: true,
    })
    map.set(blockId, list)
  }
  if (map.size) form.setBlockErrors(map)
  if (unmapped || !map.size) return false

  refuse(() => markedText(t, lang, form, refusedLead(t, form, change)), causesOf(map))
  return true
}

interface MappedRows {
  unmapped: string[]
  marked: string[]
  lost: LostPlace[]
}

function mapRowError(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  unsaid: string[],
): MappedRows | null {
  const { message } = failure
  const rows = parseRowErrors(message, form.collection)
  if (!rows.length) return null
  const unmapped = unparsedRowParts(message, form.collection)
  const list = countedList(form, failure)
  const missing = rows.filter(({ row }) => list === undefined || !hasRow(form, list, row))
  const lost = missing.map((row) => ({
    field: list ?? namedList(failure),
    path: [String(row.row)],
    message: row.message,
  }))
  if (list === undefined) return { unmapped, marked: [], lost }

  const shown = rows
    .filter((row) => !missing.includes(row))
    .map((row): [number, string] => {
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
  const isHere = ({ field, locale }: ApiFieldError) =>
    !locale || shown === undefined || locale === shown || schema[field]?.localized !== true
  return {
    ...details,
    fields: details.fields.filter((entry) => entry.reason !== 'translationIncomplete' && isHere(entry)),
  }
}

function withLanguagePlaces(form: EditFormPort, details: ApiErrorDetails | undefined, text: string): DisplayText {
  const where = form.locales?.()
  const named = [...(details?.fields ?? []), ...(details?.conflicts ?? [])].flatMap((entry) =>
    entry.locale && entry.locale !== where?.locale && where?.locales.includes(entry.locale) ? [entry.locale] : [],
  )
  const places = [...new Set(named)]
    .map((locale) => ({ label: locale.toUpperCase(), locale }))
    .filter((place) => text.includes(place.label))
  return places.length
    ? { message: text, places: places.sort((a, b) => text.indexOf(a.label) - text.indexOf(b.label)) }
    : text
}

function pathNotice(
  t: Translate,
  form: EditFormPort,
  details: ApiErrorDetails | undefined,
  text: string,
  change: Change,
): DisplayText {
  const lead = refusedLead(t, form, change)
  const said = withLanguagePlaces(form, details, text)
  return lead ? joinTexts([lead, said]) : said
}

function mapFieldDetails(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  { details, texts, addressFix }: PathProblems,
  unsaid: string[],
): { field: string; text: string }[] {
  const here = markedDetails(form, details)
  return fieldErrorsFromDetails(here, form.fieldKeys(), form.locales?.()).map(({ field, message, reason }) => {
    const refused = (here?.fields ?? [])
      .filter((entry) => entry.field === field && needsOtherAddress(entry))
      .map((entry) => entry.message)
    const own = texts.includes(message) ? message : say(t, lang, unsaid, field, serverDetail(message))
    const text = refused.length && addressFix !== undefined ? causeAndFix(t, refused.reduce(besides), addressFix) : own
    form.setFieldError(field, text, reason)
    return { field, text }
  })
}

const onlyAddressFix = ({ details, addressFix }: PathProblems): string | undefined =>
  details?.fields?.every(needsOtherAddress) ? addressFix : undefined

function refusedElsewhere(
  t: Translate,
  form: EditFormPort,
  { details, addressFix }: PathProblems,
  marked: readonly { field: string }[],
): MarkedPlace[] | undefined {
  if (addressFix === undefined) return undefined
  const here = markedDetails(form, details)?.fields ?? []
  const others = (details?.fields ?? []).filter((entry) => !here.includes(entry))
  const elsewhere = others.filter(needsOtherAddress)
  if (others.length > elsewhere.length || !here.every((entry) => marked.some(({ field }) => field === entry.field)))
    return undefined
  return elsewhere.map(({ field, locale, message }) => ({
    label: `${knownLabel(form, field) ?? humanizeFieldName(field)} (${locale.toUpperCase()})`,
    cause: causeAndFix(t, message, addressFix),
    ...(form.locales?.().locales.includes(locale) ? { locale } : {}),
  }))
}

function refusePaths(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  problems: PathProblems,
  marked: readonly { field: string; text: string }[],
  change: Change,
  refuse: Refuse,
): boolean {
  const elsewhere = refusedElsewhere(t, form, problems, marked)
  if (elsewhere === undefined) return false
  refuse(
    () => markedText(t, lang, form, refusedLead(t, form, change), { elsewhere }),
    [...marked.map(({ text }) => text), ...elsewhere.flatMap(({ cause }) => cause ?? [])],
    { left: () => elsewhere.length > 0 },
  )
  return true
}

function mapRows(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  unsaid: string[],
): MappedRows | null {
  return mapRowError(t, lang, form, failure, unsaid) ?? mapSchemaRowError(t, lang, form, failure, unsaid)
}

function mapFieldSchemaError(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
  const field = form.fieldKeys().find((key) => failure.step === `validate.check:${form.collection}.${key}`)
  const problems = (field === undefined ? null : schemaProblemsOf(failure, `${form.collection}.${field}`)) ?? []
  if (field === undefined || problems.length === 0) return false
  const worded = problems.filter((problem) => schemaMessageProblem(problem.message) !== null)
  for (const { path, message } of problems.filter((problem) => !worded.includes(problem)))
    unsaid.push(`${path === '/' ? field : `${field} ${path}`}: ${message}`)
  const [first = '', ...others] = (worded.length > 0 ? worded : problems).map((problem) =>
    humanizeSchemaMessage(t, lang, problem.message),
  )
  const text = others.reduce(besides, first)
  form.setFieldError(field, text)
  refuse(() => markedText(t, lang, form, refusedLead(t, form, change)), [text])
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
  form.fieldKeys().includes(field) ? (form.fieldLabel?.(field) ?? humanizeFieldName(field)) : undefined

function unmappedRefusal(
  t: Translate,
  lang: string | undefined,
  details: ApiErrorDetails | undefined,
  mapped: string[],
  form: EditFormPort,
): { said: RefusalLines; raw: string[] } {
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
      add(
        { problems: [problem] },
        `${target.field} (${locale})`,
        `${nameOf(target.field) ?? humanizeFieldName(target.field)} (${locale})`,
        problem.message,
      )
    } else if (!mapped.includes(problemField(problem.path)))
      add({ problems: [problem] }, problemField(problem.path), nameOf(problemField(problem.path)), problem.message)
  }
  return { said, raw }
}

function nameRowProblems({ details }: SaveFailure): MappedRows | null {
  const problems = withoutNullBranch(details?.problems ?? [])
  if (problems.length === 0 || !problems.every(({ path }) => /^\/\d+(\/|$)/.test(path))) return null
  return {
    unmapped: [],
    marked: [],
    lost: problems.map(({ path, message }) => ({ path: path.split('/').slice(1), message })),
  }
}

function mapSchemaRowError(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  unsaid: string[],
): MappedRows | null {
  const field = checkedField(failure.step)
  if (field === undefined) return nameRowProblems(failure)
  if (form.fieldKeys().includes(field) && !isList(form, field)) return null
  const mapped = schemaRowErrorsOf(t, lang, failure, `${form.collection}.${field}`, (path) =>
    placeIn(form, field, path),
  )
  if (!mapped) return null

  if (Object.keys(mapped.rows).length) form.setRowErrors(field, mapped.rows)
  unsaid.push(...(mapped.unworded ?? []))
  return { unmapped: mapped.unplaced, marked: textsOf(mapped.rows), lost: mapped.lost ?? [] }
}

function mapRedirectRule(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  failure: SaveFailure,
  change: Change,
  unsaid: string[],
  refuse: Refuse,
): boolean {
  const { details } = failure
  const rejected = form.collection === 'redirects' ? redirectRuleError(t, details) : null
  if (!rejected) return false

  const text = causeAndFix(t, rejected.text, rejected.fix)
  const lead = refusedLead(t, form, change)
  const { list = countedList(form, failure), path } = redirectRulePlace(details)
  const place =
    list !== undefined && isList(form, list) && (path[0] === undefined || hasRow(form, list, Number(path[0])))
      ? placeIn(form, list, path)
      : null
  if (list === undefined || place === null) {
    refuseLost(
      t,
      lang,
      form,
      [{ field: list, path, message: text, worded: true }],
      { causes: [], lead },
      unsaid,
      refuse,
    )
    return true
  }
  const rows: RowErrorMap = {}
  insert(rows, place, text)
  if (place.length) form.setRowErrors(list, rows)
  else form.setFieldError(list, text)
  refuse(() => markedText(t, lang, form, lead), [text])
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
    const previousStatus =
      'previousStatus' in ctx.input && typeof ctx.input.previousStatus === 'string'
        ? ctx.input.previousStatus
        : undefined
    const refusedForGaps = () => {
      const paths = form.refusedGaps?.() ?? []
      if (!paths.length) return false
      showIncomplete(deps.t, deps.lang?.(), form, [{ paths, total: paths.length }], {
        status,
        previousStatus,
        applying: form.applyingCopy?.(),
      })
      out.led = true
      return true
    }

    const lead = form.applyingCopy?.()
      ? deps.t('workingCopy.applyFailed')
      : refusedLead(deps.t, form, { status, previousStatus })
    const fieldsValid = form.validateAll()
    form.markGoneBlocks?.()
    if (form.validateBlocks() > 0 || !fieldsValid) {
      if (!refusedForGaps()) {
        const build = () => markedText(deps.t, deps.lang?.(), form, lead)
        form.setFormError(build(), 'warning')
        form.followNotice?.(() => (marksAny(form) ? build() : ''))
      }
      noteLead(form, out, lead)
      out.failed = true
      ctx.fail(plainText(form.formError()))
    }

    const gone = goneText(deps.t, deps.lang?.(), form)
    if (gone !== null) {
      out.failed = true
      ctx.fail(plainText(gone))
    }
  })
}

/** Why a write that carries blocks whose type is gone is not sent, with the fix; null when it carries none. */
export function goneText(
  t: Translate,
  lang: string | undefined,
  form: Pick<EditFormPort, 'goneBlocks'>,
): DisplayText | null {
  const gone = form.goneBlocks?.() ?? []
  if (gone.length === 0) return null
  const names = [...new Set(gone)].map((name) => t('editor.limit.fieldName', { name }))
  return {
    message: t('stray.type.refused', { names: new Intl.ListFormat(lang, { type: 'conjunction' }).format(names) }),
    fix: t(`stray.type.refused.fix_${pluralRule(lang, gone.length)}`),
  }
}

export function formSetStatus<I extends { form: EditFormPort; status: string }, R = unknown>(): ActionStep<I, R> {
  return defineUiStep<I, R>('form.setStatus', (ctx) => {
    const workflow = ctx.input.form.workflow()
    if (!workflow) return ctx.fail('form.setStatus')
    const { form } = ctx.input
    if (form.writeField) form.writeField(workflow.field, ctx.input.status)
    else form.setField(workflow.field, ctx.input.status)
  })
}

function statusRetry(
  t: Translate,
  form: EditFormPort,
  status: string | undefined,
  previous: string | undefined,
): string | undefined {
  const live = form.workflow()?.live
  if (live === undefined || status === undefined || previous === undefined) return undefined
  if (status === live) return t('editor.publishRetry')
  return t(previous === live ? 'editor.unpublishRetry' : 'editor.statusRetry')
}

/** What a status change that was not saved says first: not published, not taken back, or the status not changed; `undefined` when the form has no workflow or no status change ran. */
export function statusFailedLead(
  t: Translate,
  form: EditFormPort,
  status: string,
  previous: string | undefined,
): string | undefined {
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
export function formRestoreStatus<
  I extends WithDeps & { form: EditFormPort; status: string; previousStatus?: string },
>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.restoreStatus', (ctx) => {
    const { deps, form, status, previousStatus } = ctx.input
    const workflow = form.workflow()
    const out = ctx.result
    if (previousStatus === undefined || !form.writeField || !workflow) return
    if (out === undefined || out.record || out.conflict === 'overlap') return
    form.writeField(workflow.field, previousStatus)
    const shown = form.formError()
    const lead = statusFailedLead(deps.t, form, status, previousStatus)
    if (
      shown &&
      lead &&
      !out.led &&
      !(out.failure && isOutcomeUnknown(out.failure)) &&
      out.failure?.details?.reason !== 'incomplete'
    )
      form.setFormError(joinTexts([lead, shown]), form.formErrorTone?.())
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

function showIncomplete(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  gaps: unknown,
  change: Change,
): void {
  const write = refusedWrite(form, change)
  const named = [
    gaps,
    form.fieldKeys(),
    form.values?.() ?? null,
    form.gapSchema?.() ?? { fields: {}, blocks: [] },
    lang ?? 'en',
    t,
    form.locales?.().locale,
  ] as const
  const paths = gapGroups(gaps).flatMap((group) => group.paths)
  const shown = form.locales?.().locale
  const groups = gapGroups(gaps)
  const elsewhere = placesElsewhere(groups, shown, form.gapSchema?.().fields ?? {})
  form.setFormError(
    incompleteNotice(t, write, answeredList(...named), { paths, blocksField: form.blocksField(), elsewhere }),
    'warning',
  )
  const others = groups.filter((group) => group.locale !== undefined && shown !== undefined && group.locale !== shown)
  form.holdGaps?.(write, others, others.length < groups.length)
}

function mapIncomplete(
  t: Translate,
  lang: string | undefined,
  form: EditFormPort,
  details: ApiErrorDetails,
  change: Change,
): void {
  const current = form.locales?.().locale
  const { gaps } = boundaryCast<{ gaps?: unknown }>(details, 'json')
  const paths = gapGroups(gaps)
    .filter((group) => group.locale === undefined || current === undefined || group.locale === current)
    .flatMap((group) => group.paths)
    .filter((path) => form.fieldKeys().includes(path.split('/')[1] ?? ''))
  const marks = gapMarks(
    paths,
    {
      fields: form.gapSchema?.().fields ?? {},
      blocks: form.gapSchema?.().blocks ?? [],
      blocksField: form.blocksField(),
    },
    form.blocks(),
    t,
    lang,
  )
  for (const name of marks.fields) form.setFieldError(name, t('validation.required'))
  for (const [name, rows] of Object.entries(marks.rows)) form.setRowErrors(name, rows)
  if (marks.blocks.size) form.setBlockErrors(marks.blocks)
  showIncomplete(t, lang, form, gaps, change)
}

/** `failure` with the words for what the write did to the entry, should no answer to it have come. */
export function sentAs(
  t: Translate,
  form: EditFormPort,
  failure: SaveFailure,
  status?: string,
  previous?: string,
): SaveFailure & { outcome?: OutcomeWords } {
  const live = form.workflow()?.live
  const moved = live !== undefined && status !== undefined && previous !== undefined && status !== previous
  const name =
    moved && status === live
      ? 'publish'
      : moved && previous === live
        ? 'unpublish'
        : form.mode === 'multi' && form.id === 'new'
          ? 'entryCreate'
          : undefined
  return name === undefined ? failure : { ...failure, outcome: outcomeWords(t, name) }
}

function showSaveFailure(
  deps: ActionDeps,
  form: EditFormPort,
  failure: SaveFailure | null,
  change: { status?: string; previousStatus?: string; conflict?: SaveOutcome['conflict']; applying?: boolean },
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
  const worded = (text: DisplayText, alone: boolean) => {
    const own = seesServerDetail() ? text : beforeAdministrator(t, text, alone)
    const said = unsaid.length === 0 ? text : withServerText(t, own, unsaid.join('; '))
    return withFix(failureDisplay(t, said, sent, { save: retry === undefined }), fix)
  }
  const setFormError: SetFormError = (text, tone) => {
    form.setFormError(worded(text, true), tone)
    const refused = form.markedPlaces?.().length ?? 0
    if (refused > 0)
      form.followNotice?.(() => {
        if (!marksAny(form)) return ''
        return form.markedPlaces?.().length === refused
          ? worded(text, true)
          : markedText(t, deps.lang?.(), form, refusedLead(t, form, change))
      })
  }
  const refuse: Refuse = (build, causes, { keepsFix = false, left } = {}) => {
    const alone = wordless(t, causes)
    const text = () => worded(withUnmarked(t, deps.lang?.(), details, build()), alone && !keepsFix)
    form.setFormError(text(), alone ? 'error' : 'warning')
    if (marksAny(form) || left?.()) form.followNotice?.(() => (marksAny(form) || left?.() ? text() : ''))
  }
  const answered = (lead: string) => answeredMessage(t, failure, lead, { field: (field) => knownLabel(form, field) })

  if (code === 'UNAUTHENTICATED') return

  if (isVersionHidden(failure)) {
    form.setFormError(answered(t('editor.notSaved')), 'warning')
    return
  }

  if (pauseOf(failure)) {
    setFormError(retryableMessage(t, details, retry === undefined ? t('editor.notSaved') : ''), 'warning')
    return
  }

  if (
    code === 'MEDIA_TYPE_NOT_ACCEPTED' &&
    mapMediaTypeRefusal(t, deps.lang?.(), form, failure, change, unsaid, refuse)
  )
    return

  if (code === 'DANGLING_REF' && mapMissingReferences(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return

  if (code === 'VALIDATION' && details?.reason === 'tooLarge') {
    setFormError(t('editor.tooLarge'), 'warning')
    return
  }

  if (code === 'VALIDATION' && mapUnreadText(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return

  if (code === 'VALIDATION' && details?.reason === 'incomplete') {
    mapIncomplete(t, deps.lang?.(), form, details, change)
    return
  }

  if (code === 'VALIDATION' || code === 'DANGLING_REF') {
    const kept = isKeptReason(details?.reason)
    const problems = localizedPathProblems(deps, details, undefined, form.namesStartPage?.())
    fix = problems.fix ?? problems.languageFix
    const shown = problems.text
      ? pathNotice(t, form, details, problems.text, change)
      : answered(kept ? t(refusedWrite(form, change).lead ?? 'editor.notSaved') : saveFailed)
    const tone = problems.text || kept ? 'warning' : undefined
    if (code === 'VALIDATION' && mapRedirectRule(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    if (mapBodyError(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    if (mapAliasError(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    const rows = mapRows(t, deps.lang?.(), form, failure, unsaid)
    if (rows) {
      if (code === 'VALIDATION' && !problems.text) {
        unsaid.unshift(...rows.unmapped)
        const lead = refusedLead(t, form, change)
        if (rows.lost.length)
          refuseLost(t, deps.lang?.(), form, rows.lost, { causes: rows.marked, lead }, unsaid, refuse)
        else if (rows.marked.length) refuse(() => markedText(t, deps.lang?.(), form, lead), rows.marked)
        else refuse(() => saveFailed, [])
      } else setFormError(shown, tone)
      return
    }
    if (code === 'VALIDATION' && mapFieldSchemaError(t, deps.lang?.(), form, failure, change, unsaid, refuse)) return
    const marked = mapFieldDetails(t, deps.lang?.(), form, problems, unsaid)
    const mappedFields = marked.map(({ field }) => field)
    if (
      code === 'VALIDATION' &&
      !problems.text &&
      !hasAdditionalPropertiesProblem(details) &&
      (mappedFields.length || hasOtherLocaleProblem(details, form))
    ) {
      const { said, raw } = unmappedRefusal(t, deps.lang?.(), problems.details, mappedFields, form)
      const texts = marked.map(({ text }) => text)
      if (marked.length) {
        if (said.rest) unsaid.unshift(...raw)
        refuse(
          () => markedText(t, deps.lang?.(), form, refusedLead(t, form, change), { said: said.lines }),
          [...texts, ...said.lines],
        )
      } else
        refuse(() => refusedDetail(t, saveFailed, { lines: said.lines, rest: said.rest }, raw.join('; ')), said.lines)
      return
    }
    if (hasAdditionalPropertiesProblem(details)) {
      const fields = [...new Set((details?.unknownProperties ?? []).map((entry) => entry.property))]
      setFormError(
        t(`editor.unknownFieldSent_${pluralRule(deps.lang?.(), fields.length)}`, {
          fields: fields.join(', '),
          n: fields.length,
        }),
      )
    } else if (!refusePaths(t, deps.lang?.(), form, problems, marked, change, refuse)) {
      fix ??= onlyAddressFix(problems)
      setFormError(shown, tone)
    }
    return
  }

  if (change.conflict === 'gone') {
    form.setFormError(t('editor.conflictGone'), 'warning')
    return
  }

  if (isStaleConflict(failure)) {
    const stale =
      retry === undefined
        ? { message: t('editor.conflictStale'), fix: t('editor.conflictStale.fix') }
        : { message: t('editor.conflictElsewhere'), fix: retry }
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
    if (!refusePaths(t, deps.lang?.(), form, problems, marked, change, refuse)) {
      fix ??= onlyAddressFix(problems)
      setFormError(
        problems.text ? pathNotice(t, form, details, problems.text, change) : answered(t('editor.saveConflict')),
        problems.text ? 'warning' : undefined,
      )
    }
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
    const again = unexpected
      ? undefined
      : [...(retry === undefined ? [] : [retry]), ...(hasId ? [t('editor.errorIdHint')] : [])].join(' ')
    form.setFormError(withFix(failureDisplay(t, detail, failure), again))
    return
  }
  const hint = [retry ?? t('editor.saveFailedRetryHint'), ...(hasId ? [t('editor.errorIdHint')] : [])].join(' ')
  form.setFormError(withOwnFix(failureDisplay(t, detail, failure), failure, hint))
}

/** Whether `form` shows what the server corrected; a new entry gives way to the page of the stored one. */
export const saysCorrections = (
  form: EditFormPort,
): form is EditFormPort & Required<Pick<EditFormPort, 'sayCorrected'>> =>
  form.sayCorrected !== undefined && form.id !== 'new'

/** What the server corrected in the values of `form` as it stored them, with a way to each place; `sent` is the body that was corrected. The addresses of redirects say it themselves. */
export function correctedForm(
  deps: ActionDeps,
  form: EditFormPort,
  corrections: Corrections | null | undefined,
  sent?: Record<string, unknown>,
): DisplayText | null {
  if (!corrections) return null
  const lang = deps.lang?.()
  const document = form.values?.() ?? null
  const schema = form.gapSchema?.() ?? { fields: {}, blocks: [] }
  const rules = form.collection === 'redirects' ? redirectRuleList(schema.fields) : undefined
  const given = givenIn(sent, corrections)
  const ordered = {
    ...corrections,
    corrections: inFormOrder(corrections.corrections, ({ path }) => path, document, schema, lang ?? 'en', deps.t),
  }
  return correctionsNotice(deps.t, lang, ordered, ({ path }) => ({
    label: placeName(path, document, schema, lang ?? 'en', deps.t),
    pointer: path,
    saidThere: ruleAddressAt(rules, path) !== null,
    ...(given[path] === undefined ? {} : { given: given[path] }),
  }))
}

/** Shows `correctedForm` in the form, where it has a place for it. */
export function showCorrections(
  deps: ActionDeps,
  form: EditFormPort,
  corrections: Corrections | null | undefined,
  sent?: Record<string, unknown>,
): void {
  const notice = correctedForm(deps, form, corrections, sent)
  if (notice !== null && corrections && saysCorrections(form))
    form.sayCorrected({ notice, corrections, given: givenIn(sent, corrections) })
}

export function formCorrected<I extends WithDeps & { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.corrected', (ctx) => {
    showCorrections(ctx.input.deps, ctx.input.form, ctx.result?.corrected, ctx.result?.sent)
  })
}

export function formMapErrors<
  I extends WithDeps & { form: EditFormPort; status?: string; previousStatus?: string },
>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.mapErrors', (ctx) => {
    const { deps, form, status, previousStatus } = ctx.input
    const out = saveOutcome(ctx, 'form.mapErrors')
    showSaveFailure(deps, form, out.failure, { status, previousStatus, conflict: out.conflict })
    noteLead(form, out, refusedLead(deps.t, form, { status, previousStatus }))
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
    form.setFormError(
      compactText({
        message: deps.t('workingCopy.applyUnknown'),
        fix: deps.t('workingCopy.applyUnknown.fix'),
        technical: id ? [id] : [],
      }),
      'warning',
    )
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
    if (saveOutcome(ctx, 'form.outcome').failed)
      ctx.fail(plainText(form.formError()) || 'editor.saveFailed', { step: 'form.outcome' })
  })
}
