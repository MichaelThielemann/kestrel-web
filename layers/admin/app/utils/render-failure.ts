import {
  MISSING_DATA_CODES,
  renderFailureOf,
  type FailedBlock,
  type FailedRequest,
  type FailedText,
  type MissingDataCode,
  type RenderFailure,
} from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { blockDisplayName, findInTree, type BlockRow } from './block-tree'
import type { DisplayText } from './display-text'
import { placeName } from './gap-places'
import { humanizeFieldName } from './humanize'
import { leftAddress, type EditedDelivery } from './kept-address'
import { middleCut } from './middle-cut'
import { isMarkupReason, reasonText, type ReasonText } from './reason-text'
import { resolveLocalized } from './localized'
import { slotLabel } from './slot-label'
import type { WorkingCopyState } from './working-copy'

/** A failed block as the editor lists it; `id` only while the form holds the block, so the editor can lead there. */
export interface NamedBlock {
  name: string
  id?: string
}

/** Names a block a render left out. */
export type FailedBlockName = (block: FailedBlock, step: RepairStep) => NamedBlock

/** Why a part of a page failed and, where one is known, what repairs it. */
export interface FailureText {
  cause: string
  fix?: string
}

/** What the editor says at a failed block. */
export interface FailedBlockText extends Pick<FailureText, 'fix'> {
  /** That the block, or a text of it, could not be rendered, short enough to name its mark. */
  mark: string
  /** The same with the cause. */
  message: string
  /** Where the cause of an error in the block is found. */
  where?: string
  /** Whether the editor offers to render the page again here. */
  render?: true
}

/** One part a render failed on; `fix` only where the parts of a failure do not share one. */
export interface RenderFailureRow extends Partial<NamedBlock>, FailureText {
  key: string
  /** The JSON Pointer of the field of the page the part is in. */
  place?: string
}

/** What the editor says about a page refused for parts its render left out; `fix` when one holds for every part. */
export interface RenderFailureView {
  rows: RenderFailureRow[]
  /** How many further parts failed, which the server does not name. */
  more?: string
  /** Where the causes of errors in the code are found. */
  where?: string
  fix?: string
}

type PlainStep = 'save' | 'publishCopy' | 'handOver' | 'none'

const COPY_STEPS = { publishCopy: 'applyCopy', handOver: 'handOverCopy', none: 'askCopy' } as const

/**
 * The step that puts a repaired page online: saving, publishing the working copy the save goes into, leaving that to another person, or none for a person who may not change the page.
 * `applyCopy`, `handOverCopy` and `askCopy` are the last three while a working copy is stored: the live version failed, and the form shows the copy, which may be repaired already.
 */
export type RepairStep = PlainStep | (typeof COPY_STEPS)[keyof typeof COPY_STEPS]

const isOfLive = (step: RepairStep): boolean => Object.values<RepairStep>(COPY_STEPS).includes(step)
const mayChange = (step: RepairStep): boolean => step !== 'none' && step !== 'askCopy'

/** What the text about a failed render depends on: what the signed-in person may do, and how the admin calls a collection. */
export interface FailureOptions {
  /** May render the page again. */
  retry: boolean
  /** May read the server's state, and is told that the server log has the cause. */
  log: boolean
  step: RepairStep
  /** The name of a collection as a person reads it; its technical name spelled out without. */
  collectionLabel?: (name: string) => string
  /** The name of the field a JSON Pointer leads to, in the props of a block of `type` or in the page; the technical names spelled out without. */
  textName?: (pointer: string, type?: string) => string
}

type FailedEntry = Pick<DeliveryEntry, 'error' | 'staleError' | 'stale' | 'staleFailed'> &
  Partial<Pick<DeliveryEntry, 'reason' | 'staleReason' | 'failedPath' | 'failedAsset'>>

/** What of a failed render a reason about a too long name is about: a file it wrote, or the address it was for. */
export function failureTarget({
  failedPath,
  failedAsset,
}: Pick<DeliveryEntry, 'failedPath' | 'failedAsset'>): 'address' | 'asset' | undefined {
  if (failedAsset) return 'asset'
  return failedPath ? 'address' : undefined
}

/** The name of a failed block by its type's label and, while the form still holds the block, its place there; the start of its text only where the form shows the version that failed. */
export function failedBlockName(
  t: Translate,
  lang: string,
  rows: readonly BlockRow[],
  defs: Record<string, SerializedBlock>,
): FailedBlockName {
  const tree = [...rows]
  const quoted = (block: string): string => t('editor.conflictBlockQuoted', { block })
  const typeName = (type: string): string =>
    quoted(resolveLocalized(defs[type]?.label, lang) ?? humanizeFieldName(type))
  return (failed, step) => {
    const nameOf = (row: BlockRow): string =>
      isOfLive(step) ? typeName(row.type) : quoted(blockDisplayName(row, defs[row.type], lang))
    const found = failed.id === undefined ? null : findInTree(tree, failed.id)
    if (found === null) return { name: typeName(failed.type) }
    const { id } = found.block
    const place = { block: nameOf(found.block), position: found.index + 1 }
    const parent = found.parentId === null ? null : findInTree(tree, found.parentId)
    if (parent === null) return { id, name: t('editor.conflictBlockLabel', place) }
    const slot = found.slotName === null ? undefined : slotLabel(defs[parent.block.type], found.slotName, lang)
    return {
      id,
      name: t('editor.conflictBlockLabelNested', {
        ...place,
        parent: `${nameOf(parent.block)}${slot ? `, ${slot}` : ''}`,
      }),
    }
  }
}

const REQUEST_NAMES: Readonly<Record<string, string>> = {
  media: 'editorStatus.failure.media',
  'site settings': 'editorStatus.failure.settings',
}
const COLLECTION_DATA = 'data'

const failureOf = (entry: Pick<FailedEntry, 'error' | 'staleError'>): RenderFailure | undefined =>
  renderFailureOf(entry.staleError ?? entry.error)

/** The cause and fix of the reason the server records for the last failure, `null` where it records none or the failure names the parts of the page itself. */
export function recordedCause(t: Translate, entry: FailedEntry): ReasonText | null {
  if (failureOf(entry) !== undefined) return null
  const reason = entry.staleError === null ? entry.reason : entry.staleReason
  return reason
    ? reasonText(t, {
        step: 'delivery.output',
        details: { reason, path: entry.failedPath && middleCut(entry.failedPath) },
        target: failureTarget(entry),
      })
    : null
}

/** The cause the editor reads for each code of data the website does not deliver. */
export const MISSING_DATA_CAUSE_KEYS: Readonly<Record<MissingDataCode, string>> = {
  ERR_DATA_ROUTE: 'editorStatus.failure.noData',
  ERR_DATA_COLLECTION: 'editorStatus.failure.noData',
  ERR_DATA_LOCALE: 'editorStatus.failure.noDataLocale',
}

const missingDataCode = (code: string | undefined): MissingDataCode | undefined =>
  MISSING_DATA_CODES.find((known) => known === code)

const isMissingData = ({ code }: FailedRequest): boolean => missingDataCode(code) !== undefined

const requestKey = ({ subject, name }: FailedRequest): string =>
  subject === COLLECTION_DATA && name !== undefined ? `${subject} ${name}` : subject

const isRetried = (entry: Omit<FailedEntry, 'error' | 'staleError'>): boolean => entry.stale && !entry.staleFailed

function plainStep(form: {
  canWrite: boolean
  savesCopy: boolean
  copy: Pick<WorkingCopyState, 'blocked' | 'mayApply'> | undefined
}): PlainStep {
  if (!form.canWrite) return 'none'
  if (!form.savesCopy) return 'save'
  return form.copy?.mayApply === false || (form.copy?.blocked ?? null) !== null ? 'handOver' : 'publishCopy'
}

/** The step of {@link RepairStep} the header offers for the form as it is. */
export function repairStep(form: {
  canWrite: boolean
  savesCopy: boolean
  copy: Pick<WorkingCopyState, 'blocked' | 'mayApply' | 'pending'> | undefined
}): RepairStep {
  const step = plainStep(form)
  return form.copy?.pending === true && step !== 'save' ? COPY_STEPS[step] : step
}

/** Whether a failed render fails each time until the page or the website changes, so trying it again does not help. */
export function staysFailed(entry: Pick<FailedEntry, 'error' | 'staleError' | 'reason' | 'staleReason'>): boolean {
  const failure = failureOf(entry)
  if (failure === undefined)
    return (entry.staleError === null ? entry.reason : entry.staleReason) === 'storage-name-too-long'
  return (
    failure.outside === 'layout' ||
    failure.texts !== undefined ||
    failure.blocks.some(({ kind }) => kind === 'unknown' || kind === 'text') ||
    failure.requests.some(isMissingData)
  )
}

/** Whether the editor offers to render the page again: to a person who may, once no attempt is left, unless a part failed that only a change of the page or of the website repairs. */
export function offersRender(entry: FailedEntry, may: boolean): boolean {
  if (!may || isRetried(entry)) return false
  return failureOf(entry) === undefined ? entry.staleFailed : !staysFailed(entry)
}

type Repair =
  'fixBlock' | 'fixHide' | 'fixBlockSource' | 'fixBlockError' | 'fixText' | 'fixFrames' | 'fixFormatting' | 'fixLayout'

function changeFix(t: Translate, repair: Repair, step: RepairStep): string {
  if (!mayChange(step)) return t('editorStatus.delivery.askAdmin')
  return t(`editorStatus.failure.${isOfLive(step) ? 'copy.' : ''}${repair}`, {
    step: t(`editorStatus.failure.step.${step}`),
  })
}

const causeOf = (t: Translate, cause: 'block' | 'unknown' | 'text' | 'layout', step: RepairStep): string =>
  t(`editorStatus.failure.${isOfLive(step) ? 'live.' : ''}${cause}`)

function sourceText(t: Translate, entry: FailedEntry, options: FailureOptions): FailureText {
  const cause = t('editorStatus.failure.source')
  if (isRetried(entry)) return { cause }
  if (offersRender(entry, options.retry)) return { cause, fix: t('editorStatus.failure.fixSource') }
  return options.retry ? { cause } : { cause, fix: t('editorStatus.delivery.askAdmin') }
}

function requestText(t: Translate, entry: FailedEntry, request: FailedRequest, options: FailureOptions): FailureText {
  const code = missingDataCode(request.code)
  if (code === undefined) return sourceText(t, entry, options)
  return {
    cause: t(MISSING_DATA_CAUSE_KEYS[code]),
    fix: t(options.log ? 'editorStatus.failure.fixCode' : 'editorStatus.failure.adminRepairs'),
  }
}

function requestName(
  t: Translate,
  { subject, name }: FailedRequest,
  collectionLabel: (name: string) => string = humanizeFieldName,
): string {
  if (subject === COLLECTION_DATA && name !== undefined)
    return t('editorStatus.failure.data', { collection: collectionLabel(name) })
  return t(REQUEST_NAMES[subject] ?? 'editorStatus.failure.page')
}

function requestRows(
  t: Translate,
  entry: FailedEntry,
  requests: readonly FailedRequest[],
  options: FailureOptions,
): RenderFailureRow[] {
  const ordered = [...requests].sort((one, other) => Number(isMissingData(one)) - Number(isMissingData(other)))
  const byKey = new Map(ordered.map((request) => [requestKey(request), request]))
  return [...byKey].map(([key, request]) => ({
    key,
    name: requestName(t, request, options.collectionLabel),
    ...requestText(t, entry, request, options),
  }))
}

function blockSourceText(t: Translate, entry: FailedEntry, options: FailureOptions): FailureText {
  const cause = t('editorStatus.failure.source')
  if (isRetried(entry)) return { cause }
  if (!offersRender(entry, options.retry)) return { cause, fix: changeFix(t, 'fixHide', options.step) }
  return {
    cause,
    fix: mayChange(options.step) ? changeFix(t, 'fixBlockSource', options.step) : t('editorStatus.failure.fixSource'),
  }
}

const namedText = (t: Translate, pointer: string, type: string | undefined, { textName }: FailureOptions): string =>
  textName?.(pointer, type) ?? placeName(pointer, null, { fields: {}, blocks: [] }, 'en', t)

function textCause(t: Translate, code: string | undefined, step: RepairStep): string {
  if (code === undefined || !isMarkupReason(code)) return causeOf(t, 'text', step)
  return isOfLive(step)
    ? t(`editorStatus.failure.live.${code}`)
    : (reasonText(t, { details: { reason: code } })?.message ?? causeOf(t, 'text', step))
}

const TEXT_FIXES: Partial<Record<string, Repair>> = {
  'frames-too-complex': 'fixFrames',
  'formatting-too-complex': 'fixFormatting',
}

const textFix = (t: Translate, code: string | undefined, step: RepairStep): string =>
  changeFix(t, TEXT_FIXES[code ?? ''] ?? 'fixText', step)

function pageTextRow(
  t: Translate,
  { field, code }: FailedText,
  options: FailureOptions,
): Omit<RenderFailureRow, 'key'> {
  const name = field === undefined ? t('editorStatus.failure.page') : namedText(t, field, undefined, options)
  return {
    name,
    ...(field === undefined ? {} : { place: field }),
    cause: textCause(t, code, options.step),
    fix: textFix(t, code, options.step),
  }
}

/** Names the field of a text in a block of `type` or in a page with `fields`, for {@link FailureOptions.textName}. */
export function textNameIn(
  t: Translate,
  lang: string,
  fields: Record<string, SerializedField> | undefined,
  blocks: readonly SerializedBlock[],
): NonNullable<FailureOptions['textName']> {
  return (pointer, type) => {
    const known = type === undefined ? fields : blocks.find((block) => block.name === type)?.fields
    return placeName(pointer, null, { fields: known ?? {}, blocks }, lang, t)
  }
}

function markText(
  t: Translate,
  { kind, type, field, code }: FailedBlock,
  cause: string,
  options: FailureOptions,
): Pick<FailedBlockText, 'mark' | 'message'> {
  if (kind !== 'text') return { mark: t('blocks.renderFailed'), message: t('blocks.renderFailedCause', { cause }) }
  const mark = t('blocks.textFailed')
  const said = textCause(t, code, options.step)
  return {
    mark,
    message:
      field === undefined
        ? `${mark} ${said}`
        : t('blocks.textFailedCause', { field: namedText(t, field, type, options), cause: said }),
  }
}

function blockText(t: Translate, entry: FailedEntry, block: FailedBlock, options: FailureOptions): FailureText {
  const { kind, type, field, code } = block
  if (kind === 'text')
    return {
      cause: `${field === undefined ? '' : `${namedText(t, field, type, options)}: `}${textCause(t, code, options.step)}`,
      fix: textFix(t, code, options.step),
    }
  if (kind === 'source') return blockSourceText(t, entry, options)
  if (kind === 'unknown')
    return { cause: causeOf(t, 'unknown', options.step), fix: changeFix(t, 'fixHide', options.step) }
  const cause = causeOf(t, 'block', options.step)
  if (!offersRender(entry, options.retry)) return { cause, fix: changeFix(t, 'fixBlock', options.step) }
  return {
    cause,
    fix: mayChange(options.step) ? changeFix(t, 'fixBlockError', options.step) : t('editorStatus.failure.fixError'),
  }
}

type ErrorOutside = Exclude<RenderFailure['outside'], 'source' | undefined>

function errorOutside(failure: RenderFailure): ErrorOutside | undefined {
  return failure.outside === 'source' ? undefined : failure.outside
}

function whereText(t: Translate, errors: number, options: FailureOptions): string | undefined {
  if (errors === 0) return undefined
  return t(`editorStatus.failure.${options.log ? 'log' : 'admin'}${errors === 1 ? 'One' : ''}`)
}

function countedText(t: Translate, key: string, count: number): string {
  return t(count === 1 ? `${key}One` : key, { count: String(count) })
}

/** The parts a page was refused for, each with its cause and what repairs it. The stored message stays out, since it is the server's English text. `undefined` for any other failure. */
export function renderFailureView(
  t: Translate,
  entry: FailedEntry,
  options: FailureOptions,
  nameOf: FailedBlockName = failedBlockName(t, '', [], {}),
): RenderFailureView | undefined {
  const failure = failureOf(entry)
  if (failure === undefined) return undefined
  const source = sourceText(t, entry, options)
  const unnamedFix = offersRender(entry, options.retry) ? t('editorStatus.failure.fixError') : undefined
  const parts: RenderFailureRow[] = failure.blocks.map((block, index) => ({
    key: `block-${index}`,
    ...nameOf(block, options.step),
    ...blockText(t, entry, block, options),
  }))
  parts.push(
    ...(failure.texts ?? []).map((text, index) => ({ key: `text-${index}`, ...pageTextRow(t, text, options) })),
  )
  if (failure.outside === 'layout')
    parts.push({
      key: 'layout',
      cause: causeOf(t, 'layout', options.step),
      fix: changeFix(t, 'fixLayout', options.step),
    })
  if (failure.outside === 'head' || failure.outside === 'page') {
    const name = failure.outside === 'head' && options.log ? { name: t('editorStatus.failure.head') } : {}
    parts.push({
      key: 'page',
      ...name,
      cause: t('editorStatus.failure.outside'),
      ...(unnamedFix === undefined ? {} : { fix: unnamedFix }),
    })
  }
  if (failure.outside === 'source') parts.push({ key: 'page', name: t('editorStatus.failure.page'), ...source })
  parts.push(...requestRows(t, entry, failure.requests, options))
  const outside = errorOutside(failure)
  const errors =
    failure.blocks.filter(({ kind }) => kind === 'error').length + (outside === undefined ? 0 : 1) + failure.others
  const onlyAdminRepairs = errors === 1 && outside !== undefined && outside !== 'layout' && !options.log
  const where = onlyAdminRepairs ? t('editorStatus.failure.adminRepairs') : whereText(t, errors, options)
  const [fix, ...otherFixes] = new Set(parts.length > 0 ? parts.map((row) => row.fix) : [unnamedFix])
  const shared = otherFixes.length === 0
  return {
    rows: shared ? parts.map(({ fix: _fix, ...row }) => row) : parts,
    ...(failure.others === 0
      ? {}
      : {
          more:
            parts.length > 0
              ? t('editorStatus.failure.more')
              : countedText(t, 'editorStatus.failure.parts', failure.others),
        }),
    ...(where === undefined ? {} : { where }),
    ...(shared && fix !== undefined ? { fix } : {}),
  }
}

/** What the editor says at each block the last render of the page failed on, by the block's id. */
export function failedBlockTexts(
  t: Translate,
  entry: FailedEntry | null,
  options: FailureOptions,
): Map<string, FailedBlockText> {
  const texts = new Map<string, FailedBlockText>()
  if (entry === null) return texts
  const render = offersRender(entry, options.retry)
  for (const block of failureOf(entry)?.blocks ?? []) {
    const { id, kind } = block
    if (id === undefined) continue
    const where = whereText(t, kind === 'error' ? 1 : 0, options)
    const { cause, fix } = blockText(t, entry, block, options)
    texts.set(id, {
      ...markText(t, block, cause, options),
      ...(fix === undefined ? {} : { fix }),
      ...(where === undefined ? {} : { where }),
      ...(render ? { render } : {}),
    })
  }
  return texts
}

/** How many parts the last render failed on without the server naming them, so no block is marked for them. */
export function unmarkedFailures(entry: FailedEntry | null): number {
  return entry === null ? 0 : (failureOf(entry)?.others ?? 0)
}

function failureCause(t: Translate, failure: RenderFailure): string {
  const { blocks, outside, texts = [], requests, others } = failure
  const elsewhere = new Set(requests.map(requestKey)).size + texts.length + (outside === undefined ? 0 : 1)
  if (
    others === 0 &&
    texts.length === 0 &&
    errorOutside(failure) === undefined &&
    !requests.some(isMissingData) &&
    blocks.every(({ kind }) => kind === 'source')
  )
    return t('editorStatus.failed.source')
  if (others === 0 && elsewhere === 0) return countedText(t, 'editorStatus.failed.blocks', blocks.length)
  if (outside === 'layout' && others + blocks.length + requests.length + texts.length === 0)
    return t('editorStatus.failed.layout')
  return countedText(t, 'editorStatus.failed.parts', blocks.length + elsewhere + others)
}

/** What visitors see of a page whose render failed; `undefined` when its previous address may show something else. */
export function visitorsNote(
  t: Translate,
  entry: Pick<EditedDelivery, 'path' | 'failedPath' | 'keepsPrevious'>,
): string | undefined {
  if (!entry.path) return t('editorStatus.live.notOnline')
  const left = leftAddress(entry)
  if (left === null) return t('editorStatus.live.keepsPrevious')
  return entry.keepsPrevious ? t('editorStatus.live.keepsPreviousAt', { path: middleCut(left) }) : undefined
}

/** The message after a failed render: the cause, as far as an editor can use it, and what visitors see. */
export function renderFailedText(
  t: Translate,
  entry: FailedEntry & Pick<EditedDelivery, 'state' | 'path' | 'keepsPrevious'>,
): string {
  const failure = failureOf(entry)
  const cause = recordedCause(t, entry)?.message
  const unworded = cause === undefined ? t('editorStatus.live.error') : `${t('editorStatus.live.error')} ${cause}`
  const lead = failure === undefined ? unworded : t('editorStatus.live.errorCause', { cause: failureCause(t, failure) })
  const note = entry.state === 'withheld' ? undefined : visitorsNote(t, entry)
  return note === undefined ? lead : `${lead} ${note}`
}

/** The message after a failed render as a toast shows it, with the fix of a name too long for the storage apart. */
export function renderFailedMessage(t: Translate, entry: Parameters<typeof renderFailedText>[1]): DisplayText {
  const message = renderFailedText(t, entry)
  const reason = entry.staleError === null ? entry.reason : entry.staleReason
  const fix = reason === 'storage-name-too-long' ? recordedCause(t, entry)?.fix : undefined
  return fix === undefined ? message : { message, fix }
}
