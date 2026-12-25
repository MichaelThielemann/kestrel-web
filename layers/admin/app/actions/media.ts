import type { ApiErrorDetails, MediaFolder, MediaFolderRenameResponse, MediaItem, MediaRect, Provenance } from '#kestrel-admin/types/api'
import { hasReasonText, reasonText, seesServerDetail } from '../utils/reason-text'
import { boundaryCast } from '#kestrel/cast'
import { defineAction, type ActionContext, type ActionResult, type ActionStep } from '#kestrel-core/app/utils/actions'
import { accountPartialText, answeredMessage, answerTimedOut, failureDisplay, isScopeTimeout, itemMessage, retryableMessage, serverDetail, statusSentence } from '../utils/api-failure'
import { compactText, withMessage, type DisplayText, fixOf, messageOf, withFix, type FailureParts, isUnworded, shownErrorId } from '../utils/display-text'
import { type ApiError, apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import type { UploadItem } from '../composables/useMediaUpload'
import type { UploadProgress, UploadTransport } from '../composables/useUploadTransport'
import { isServerBusy, type BusyRetry } from '../utils/busy-retry'
import { UploadTransportError } from '../utils/upload-transport-error'
import { humanizeSize, joinFolder, parentFolder } from '../utils/library'
import { pixelRefusal, type ImageDimensions } from '../utils/pixel-limit'
import type { OpItem } from '../utils/ops'
import { referrersOf } from '../utils/references'
import { pluralRule } from '../utils/validation-text'
import type { MediaTextOrigins } from '../utils/text-origin'
import { isStaleConflict } from '../utils/save-conflict'
import { defineUiStep } from './define'
import { apiEach, apiRequest } from './steps/api'
import { dialogConfirm } from './steps/guard'
import { isAccountRefusal, opsBusy, toastError, toastSuccess, withDisplayNote } from './steps/notify'
import { dataReload } from './steps/route'
import type { UiStepName } from './step-names'
import type { ActionDeps, ApiFailure, BusyPort, EachReport, RefreshPort, Translate, WithDeps } from './types'


export interface CreateFolderInput extends WithDeps {
  path: string
  ops: BusyPort
  refresh: RefreshPort
}

export type RenameOrMoveTarget =
  | { kind: 'file-rename', id: string, filename: string, expectedUpdatedAt?: number }
  | { kind: 'folder-rename', path: string, name: string }
  | { kind: 'move', targets: readonly OpItem[], dest: string }

export interface RenameOrMoveInput extends WithDeps {
  target: RenameOrMoveTarget
  /** The caller settles a renamed file that is gone, see `lostVersion`; without it the error says so. */
  settlesGone?: boolean
  notify: 'inline' | 'toast'
  ops: BusyPort
  refresh: RefreshPort
}

export interface RenameOrMoveResult {
  moved: number
  /** The renamed file as stored. */
  item?: MediaItem
  failed: boolean
  message: DisplayText | null
  status: number
  code: string
  retryable: boolean
  runId?: string
  step?: string
  details?: ApiErrorDetails
  requestId?: string
  reached?: boolean
  /** What had been moved before the failure, as a sentence naming the destination. */
  note?: string
  /** The failure is a refusal the editor resolves by changing the input; the inline error already shows it. */
  warned?: boolean
}

export interface DeleteItemsInput extends WithDeps {
  files: readonly MediaItem[]
  folderPaths: readonly string[]
  recursive: boolean
  confirmed: boolean
  ops: BusyPort
  refresh: RefreshPort
  /** Receives the per-item report once every item was tried, also when some failed. */
  report?: (result: DeleteItemsResult) => void
  /** Once aborted, the items not yet sent are left alone and both reports say `cancelled`. */
  signal?: AbortSignal
  /** Called after every file and folder with the number handled so far and the total of both. */
  onProgress?: (done: number, total: number) => void
}

export interface DeleteItemsResult {
  files: EachReport<unknown>
  folders: EachReport<unknown>
}

export interface UploadInput extends WithDeps {
  item: UploadItem
  provenance?: Provenance
  transport: UploadTransport
  signal?: AbortSignal
  /** Whether the upload was cancelled while the server had its whole body, so that a refused one is not sent again. */
  cancelled?: () => boolean
}

const isNameTaken = (err: { code: string, details?: ApiErrorDetails }): boolean => err.code === 'CONFLICT' && err.details?.field === 'location'
const warning = (on: boolean): [] | ['warning'] => (on ? ['warning'] : [])
const isRefusal = (err: { status: number, reached: boolean }): boolean => err.reached && err.status >= 400 && err.status < 500
const isConflict = (err: { code: string }): boolean => err.code === 'CONFLICT'

function wordedRefusal(t: Translate, err: { step?: string, details?: ApiErrorDetails }): FailureParts | undefined {
  const source = { step: err.step ?? 'media', details: err.details }
  const worded = hasReasonText(source) ? reasonText(t, source) : null
  return worded ?? undefined
}

const asParts = (said: DisplayText): FailureParts => (typeof said === 'string' ? { message: said } : said)

function folderErrorMessage(t: Translate, err: { code: string, message: string, reached?: boolean, step?: string, details?: ApiErrorDetails }, lead: string): FailureParts {
  if (err.code === 'NOT_FOUND') return { message: t('media.folderNotFound') }
  if (isNameTaken(err)) return { message: t('media.fileConflict') }
  if (isConflict(err)) {
    const reason = err.details?.reason
    const worded = reason === undefined || reason === 'exists' ? undefined : wordedRefusal(t, err)
    return worded ?? { message: t('media.folderConflict') }
  }
  return asParts(answeredMessage(t, err, lead))
}

export const createFolder = defineAction<CreateFolderInput, MediaFolder>({
  name: 'createFolder',
  steps: [
    opsBusy<CreateFolderInput, MediaFolder>(true),
    apiRequest<CreateFolderInput, MediaFolder, MediaFolder>('api.request', {
      call: (ctx) => ({ route: ctx.input.deps.capabilities.route('createMediaFolder'), body: { path: ctx.input.path } }),
      onSuccess: (ctx, value) => { ctx.result = value },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        const said = folderErrorMessage(t, err, t('media.folderCreateFailed'))
        ctx.input.ops.setError?.(withFix(failureDisplay(t, said, err), said.fix), ...warning(isConflict(err) && !isUnworded(said)))
        ctx.fail(said.message)
      },
    }),
    dataReload<CreateFolderInput, MediaFolder>(),
  ],
  always: [opsBusy<CreateFolderInput, MediaFolder>(false)],
})

class FolderRequestError extends Error {
  constructor(readonly failure: unknown) {
    super('folder request failed')
  }
}

async function patchFolder(deps: ActionDeps, path: string, to: string): Promise<MediaFolderRenameResponse> {
  try {
    return await deps.api<MediaFolderRenameResponse>(deps.capabilities.route('renameMediaFolder', { path }), { body: { path: to } })
  } catch (e) {
    throw new FolderRequestError(e)
  }
}

function movedNote(t: Translate, target: RenameOrMoveTarget, moved: number): string | undefined {
  if (moved === 0 || target.kind !== 'move') return undefined
  const dest = target.dest === '' ? '/' : target.dest
  return moved === 1 ? t('media.movedBefore', { dest }) : t('media.movedBeforePlural', { n: moved, dest })
}

function applyFailureMessage(t: Translate, target: RenameOrMoveTarget, e: unknown): { err: ApiError } & FailureParts {
  const folder = e instanceof FolderRequestError
  const err = toApiError(folder ? e.failure : e)
  const lead = t(target.kind === 'move' ? 'media.moveFailed' : 'media.renameFailed')
  if (isScopeTimeout(err)) return { err, ...asParts(answeredMessage(t, err, lead)) }
  if (err.retryable) return { err, ...asParts(retryableMessage(t, err.details, lead)) }
  if (!folder && isNameTaken(err)) return { err, message: t('media.fileConflict') }
  return { err, ...(folder ? folderErrorMessage(t, err, lead) : asParts(answeredMessage(t, err, lead))) }
}

/** Why a write sent for the version of a file the editor had read was refused: the file was stored again since, or no longer exists. */
export type LostVersion = 'stale' | 'gone'

/** The `LostVersion` a file write failed with, or null for any other result; the write then reported no error, since its caller settles it. */
export function lostVersion(result: ActionResult): LostVersion | null {
  const lost = result.ok ? undefined : result.meta?.lostVersion
  return lost === 'stale' || lost === 'gone' ? lost : null
}

/** The failed request of a file write, for a message in place of the one its ops port got; undefined for any other result. */
export function failedRequest(result: ActionResult): ApiFailure | undefined {
  const request = result.ok ? undefined : result.meta?.request
  return request === undefined ? undefined : boundaryCast<ApiFailure>(request, 'host')
}

const expecting = (expectedUpdatedAt: number | undefined) => (expectedUpdatedAt === undefined ? undefined : { expectedUpdatedAt })

function failLostVersion<I, R>(ctx: ActionContext<I, R>, err: Pick<ApiFailure, 'message' | 'code' | 'details' | 'reached'>, expectedUpdatedAt: number | undefined, settlesGone = true): void {
  if (err.reached === false) return
  const lost: LostVersion | null = expectedUpdatedAt !== undefined && isStaleConflict(err) ? 'stale' : settlesGone && err.code === 'NOT_FOUND' ? 'gone' : null
  if (lost !== null) ctx.fail(err.message, { lostVersion: lost })
}

const applyTargets = defineUiStep<RenameOrMoveInput, RenameOrMoveResult>('media.applyTargets', async (ctx) => {
  const { deps, target, ops } = ctx.input
  const result: RenameOrMoveResult = { moved: 0, failed: false, message: null, status: 0, code: '', retryable: false }
  ctx.result = result
  try {
    if (target.kind === 'file-rename') {
      result.item = await deps.api<MediaItem>(deps.capabilities.route('updateMedia', { id: target.id }), { body: { filename: target.filename }, query: expecting(target.expectedUpdatedAt) })
      result.moved = 1
    } else if (target.kind === 'folder-rename') {
      const parent = parentFolder(target.path) ?? ''
      const to = joinFolder(parent, target.name)
      const res = await patchFolder(deps, target.path, to)
      result.moved = res.moved
    } else {
      for (const item of target.targets) {
        if (item.type === 'file') {
          await deps.api<MediaItem>(deps.capabilities.route('updateMedia', { id: item.id }), { body: { folder: target.dest } })
          result.moved++
          continue
        }
        if (target.dest === item.path || target.dest.startsWith(`${item.path}/`)) continue
        const name = item.path.slice(item.path.lastIndexOf('/') + 1)
        const to = joinFolder(target.dest, name)
        if (to === item.path) continue
        await patchFolder(deps, item.path, to)
        result.moved++
      }
    }
  } catch (e) {
    result.failed = true
    if (target.kind === 'file-rename') failLostVersion(ctx, toApiError(e), target.expectedUpdatedAt, target.expectedUpdatedAt !== undefined || ctx.input.settlesGone === true)
    const failure = applyFailureMessage(deps.t, target, e)
    const { err } = failure
    const partial = result.moved > 0 ? accountPartialText(deps.t, err.code) : undefined
    const { err: _, ...said } = failure
    const message = partial ?? compactText(said)
    result.message = message
    result.status = err.status
    result.code = err.code
    result.retryable = err.retryable
    result.runId = err.runId
    result.step = err.step
    result.details = err.details
    result.requestId = err.requestId
    result.reached = err.reached
    result.note = movedNote(deps.t, target, result.moved)
    result.warned = e instanceof FolderRequestError ? isConflict(err) : isNameTaken(err)
    if (ctx.input.notify !== 'toast' || result.warned) ops.setError?.(withDisplayNote(withFix(failureDisplay(deps.t, message, err), partial === undefined ? failure.fix : undefined), result.note), ...warning(result.warned && !isUnworded(message)))
    ctx.fail(messageOf(message), target.kind === 'file-rename' ? { request: err } : undefined)
  }
})

export const renameOrMove = defineAction<RenameOrMoveInput, RenameOrMoveResult>({
  name: 'renameOrMove',
  steps: [
    opsBusy<RenameOrMoveInput, RenameOrMoveResult>(true),
    applyTargets,
  ],
  always: [
    reloadWhen<RenameOrMoveInput, RenameOrMoveResult>('data.reload:media', (ctx) => !!ctx.result && (!ctx.result.failed || ctx.result.moved > 0)),
    opsBusy<RenameOrMoveInput, RenameOrMoveResult>(false),
    toastError<RenameOrMoveInput, RenameOrMoveResult>((ctx) =>
      (ctx.input.notify === 'toast' && ctx.result?.failed && ctx.result.message && !ctx.result.warned
        ? { message: ctx.result.message, status: ctx.result.status, code: ctx.result.moved > 0 && isAccountRefusal(ctx.result) ? undefined : ctx.result.code, runId: ctx.result.runId, requestId: ctx.result.requestId, reached: ctx.result.reached, step: ctx.result.step, details: ctx.result.details, note: ctx.result.note }
        : null)),
  ],
})

const EMPTY_EACH_REPORT: EachReport<unknown> = { results: [], succeeded: 0, failed: 0, lastMessage: null, firstFailure: null }

function reloadWhen<I extends { refresh: RefreshPort }, R>(name: UiStepName, hasItems: (ctx: ActionContext<I, R>) => boolean): ActionStep<I, R> {
  return defineUiStep<I, R>(name, async (ctx) => {
    if (hasItems(ctx)) await ctx.input.refresh()
  })
}

const reloadIfAny = reloadWhen<DeleteItemsInput, DeleteItemsResult>('data.reload:media', (ctx) => ctx.input.files.length + ctx.input.folderPaths.length > 0)

const filesDeletedGuard = defineUiStep<DeleteItemsInput, DeleteItemsResult>('guard.filesDeleted', (ctx) => {
  const report = ctx.result?.files
  if (report && report.failed) ctx.fail(report.lastMessage ?? 'guard.filesDeleted')
})

const foldersDeletedGuard = defineUiStep<DeleteItemsInput, DeleteItemsResult>('guard.foldersDeleted', (ctx) => {
  const report = ctx.result?.folders
  if (report && report.failed) ctx.fail(report.lastMessage ?? 'guard.foldersDeleted')
})

/** Deletes files and folders for good, one request each: every item is tried, the library reloads once at the end, and the per-item report goes to `report` before a failure fails the action. */
export const deleteItems = defineAction<DeleteItemsInput, DeleteItemsResult>({
  name: 'deleteItems',
  steps: [
    dialogConfirm<DeleteItemsInput, DeleteItemsResult>((ctx) => ctx.input.confirmed),
    opsBusy<DeleteItemsInput, DeleteItemsResult>(true),
    apiEach<DeleteItemsInput, DeleteItemsResult, unknown>('media.each:files', {
      items: (ctx) => ctx.input.files.map((f) => f.id),
      call: (ctx, id) => ({ route: ctx.input.deps.capabilities.route('deleteMedia', { id }) }),
      policy: 'continue',
      signal: (ctx) => ctx.input.signal,
      onProgress: (ctx, done) => ctx.input.onProgress?.(done, ctx.input.files.length + ctx.input.folderPaths.length),
      onItemError: (ctx, item) => {
        if (item.code === 'CONFLICT' && referrersOf(item.details).length > 0) return
        const { t } = ctx.input.deps
        const name = ctx.input.files.find((f) => f.id === item.id)?.filename ?? item.id
        const said = itemMessage(t, item, t('media.remove.deleteFailed'))
        const message = withMessage(said, (reason) => (reason ? t('media.deleteBlocked', { name, reason }) : name))
        ctx.input.ops.setError?.(failureDisplay(t, message, item))
      },
      onDone: (ctx, report) => {
        ctx.result = { files: report, folders: EMPTY_EACH_REPORT }
      },
    }),
    apiEach<DeleteItemsInput, DeleteItemsResult, unknown>('media.each:folders', {
      items: (ctx) => ctx.input.folderPaths,
      call: (ctx, path) => ({ route: ctx.input.deps.capabilities.route('deleteMediaFolder', { path }), query: ctx.input.recursive ? { recursive: true } : undefined }),
      policy: 'continue',
      signal: (ctx) => ctx.input.signal,
      onProgress: (ctx, done) => ctx.input.onProgress?.(ctx.input.files.length + done, ctx.input.files.length + ctx.input.folderPaths.length),
      onItemError: (ctx, item) => {
        const { t } = ctx.input.deps
        ctx.input.ops.setError?.(failureDisplay(t, itemMessage(t, item, t('media.folderDeleteFailed', { name: item.id })), item))
      },
      onDone: (ctx, report) => {
        const result = { files: ctx.result?.files ?? EMPTY_EACH_REPORT, folders: report }
        ctx.result = result
        ctx.input.report?.(result)
      },
    }),
    reloadIfAny,
    filesDeletedGuard,
    foldersDeletedGuard,
    toastSuccess<DeleteItemsInput, DeleteItemsResult>((ctx) => {
      const n = (ctx.result?.files.succeeded ?? 0) + (ctx.result?.folders.succeeded ?? 0)
      return n > 0 ? { key: `media.deleted_${pluralRule(ctx.input.deps.lang?.(), n)}`, params: { n } } : null
    }),
  ],
  always: [opsBusy<DeleteItemsInput, DeleteItemsResult>(false)],
})

function provenanceField(p: Provenance | undefined): string {
  return JSON.stringify({ origin: p?.origin ?? 'human', ...(p?.tool ? { tool: p.tool } : {}), ...(p?.model ? { model: p.model } : {}) })
}

const humanizeByteCounts = (message: string, lang?: string) => message.replace(/(\d+) bytes/g, (_, n: string) => humanizeSize(Number(n), lang))

const UPSTREAM_MESSAGE_KEYS: Record<string, string> = {
  PAYLOAD_TOO_LARGE: 'media.upload.rejectedTooLarge',
  TIMEOUT: 'media.upload.notReceived',
  UNAVAILABLE: 'media.upload.unavailable',
}

function upstreamMessage(t: Translate, e: UploadTransportError): DisplayText {
  const detail = failureDisplay(t, '', e)
  if (answerTimedOut(e)) return detail
  const cause = e.code === 'NETWORK' ? t('media.upload.network') : t(UPSTREAM_MESSAGE_KEYS[e.code] ?? 'media.uploadFailedReason')
  return withMessage(detail, (message) => t('media.upload.unreached', { cause, detail: message }))
}

function tooLargeMessage(t: Translate, message: string, file: File, lang?: string): string {
  const limit = /\bfile exceeds (\d+) bytes/.exec(message)?.[1]
  if (limit) return t('media.upload.tooLargeShort', { size: humanizeSize(file.size, lang), limit: humanizeSize(Number(limit), lang) })
  return t('media.uploadTooLarge', { detail: humanizeSize(file.size, lang) })
}

const METADATA_FORMAT_NAMES: Readonly<Record<string, string>> = { 'image/avif': 'AVIF', 'image/heic': 'HEIC', 'image/heif': 'HEIF', 'image/tiff': 'TIFF', 'image/jxl': 'JPEG XL' }

type MetadataRefusal = { kind: 'format', type: string } | { kind: 'damaged' }

function metadataRefusal(e: ApiError): MetadataRefusal | undefined {
  if (e.details?.reason === 'metadata-unreadable') return { kind: 'damaged' }
  if (e.details?.reason !== 'metadata-format') return undefined
  const type = e.details.format === undefined ? undefined : METADATA_FORMAT_NAMES[e.details.format]
  return type === undefined ? undefined : { kind: 'format', type }
}

function unsupportedMessage(t: Translate, e: ApiError, file: File): string {
  const metadata = metadataRefusal(e)
  if (metadata?.kind === 'damaged') return t('media.upload.metadataDamaged')
  if (metadata) return t('media.upload.metadataFormat', { type: metadata.type })
  return typeRefusalMessage(t, e, file)
}

function typeRefusalMessage(t: Translate, e: ApiError, file: File): string {
  const dot = file.name.lastIndexOf('.')
  if (dot <= 0 || dot === file.name.length - 1) return t('media.upload.unsupported')
  const ending = file.name.slice(dot).toLowerCase()
  const content = /\btype "[^"]+" \(declared as "/.test(e.message)
  return t(content ? 'media.upload.contentRefused' : 'media.upload.endingRefused', { ending })
}

function refusalShortMessage(t: Translate, e: ApiError, file: File, lang?: string): string | undefined {
  const pixels = pixelDetails(e)
  if (pixels) return pixelRefusal(t, lang, pixels, pixels.maxPixels).short
  if (e.code === 'PAYLOAD_TOO_LARGE') {
    const limit = /\bfile exceeds (\d+) bytes/.exec(e.message)?.[1]
    return limit ? t('media.upload.tooLargeTile', { size: humanizeSize(file.size, lang), limit: humanizeSize(Number(limit), lang) }) : undefined
  }
  if (e.code === 'UNSUPPORTED') {
    const metadata = metadataRefusal(e)
    if (metadata?.kind === 'damaged') return t('media.upload.metadataDamagedTile')
    if (metadata) return t('media.upload.metadataFormatTile')
    return typeRefusalMessage(t, e, file)
  }
  if (isNameTaken(e)) return t('media.upload.existsShort')
  return undefined
}

const TOO_MANY_PIXELS = 'too-many-pixels'
const REFUSAL_CODES = new Set(['TOO_MANY_PIXELS', 'PAYLOAD_TOO_LARGE', 'UNSUPPORTED', 'NAME_TAKEN'])

function pixelDetails(e: ApiError): (ImageDimensions & { maxPixels: number }) | undefined {
  const { reason, width, height, maxPixels } = e.details ?? {}
  if (reason !== TOO_MANY_PIXELS || typeof width !== 'number' || typeof height !== 'number' || typeof maxPixels !== 'number') return undefined
  return { width, height, maxPixels }
}

export function failureCode(e: unknown): string {
  const err = toApiError(e)
  if (pixelDetails(err)) return 'TOO_MANY_PIXELS'
  return isNameTaken(err) ? 'NAME_TAKEN' : apiErrorCode(e)
}

export function refusedByServer(e: unknown, code: string): boolean {
  return !(e instanceof UploadTransportError) && toApiError(e).reached && REFUSAL_CODES.has(code)
}

const unknownRefusal = (t: Translate): FailureParts => ({ message: t('reason.unknownCause'), fix: t('reason.details.editor'), unworded: 'all' })

function kestrelMessage(t: Translate, e: ApiError, file: File, lang?: string): string | FailureParts {
  const pixels = pixelDetails(e)
  if (pixels) return pixelRefusal(t, lang, pixels, pixels.maxPixels).message
  if (e.code === 'PAYLOAD_TOO_LARGE') return tooLargeMessage(t, e.message, file, lang)
  if (e.code === 'UNSUPPORTED') return unsupportedMessage(t, e, file)
  if (isNameTaken(e)) return t('media.upload.exists')
  if (isServerBusy(e)) return { message: t('media.upload.busyFailed'), fix: t('upload.busy.fix') }
  const worded = wordedRefusal(t, e)
  if (worded !== undefined) return worded
  if (e.status >= 500) return t('media.upload.serverFailed')
  const sentence = e.details?.reason === undefined ? statusSentence(t, e.status) : undefined
  if (sentence !== undefined) return sentence
  if (!seesServerDetail()) return unknownRefusal(t)
  const detail = humanizeByteCounts(serverDetail(e.message), lang)
  return { message: t('reason.unknownCause'), unworded: 'all', ...(detail ? { technical: [{ text: detail, server: true }] } : {}) }
}

export function uploadMessage(t: Translate, e: unknown, file: File, lang?: string): DisplayText {
  if (apiErrorCode(e) === 'UNAUTHENTICATED') return t('media.upload.sessionExpired')
  if (e instanceof UploadTransportError) return upstreamMessage(t, e)
  const err = toApiError(e)
  const said = kestrelMessage(t, err, file, lang)
  if (err.reached && err.status === 409 && isNameTaken(err)) return said
  return withFix(failureDisplay(t, said, err), fixOf(said))
}

function buildUploadBody(item: UploadItem, provenance: Provenance | undefined): FormData {
  const fd = new FormData()
  fd.append('file', item.file)
  if (item.folder) fd.append('folder', item.folder)
  fd.append('provenance', provenanceField(provenance))
  return fd
}

const UPLOAD_TIMEOUT_BASE_MS = 120_000
const UPLOAD_MIN_BYTES_PER_SECOND = 32 * 1024

/**
 * How long one upload request may take before it fails with `TIMEOUT`: two minutes for kestrel to store and
 * process the file, plus the time to send it at 32 KiB/s, a floor below which an upload would not finish anyway.
 */
export function uploadTimeoutMs(bytes: number): number {
  return UPLOAD_TIMEOUT_BASE_MS + Math.ceil((bytes * 1000) / UPLOAD_MIN_BYTES_PER_SECOND)
}

const uploadBegin = defineUiStep<UploadInput, UploadItem>('upload.begin', (ctx) => {
  const { item } = ctx.input
  item.status = 'uploading'
  item.progress = 0
  item.message = undefined
  item.code = undefined
  item.requestId = undefined
  item.runId = undefined
  item.shortMessage = undefined
})

const uploadRequest = defineUiStep<UploadInput, UploadItem>('upload.request', async (ctx) => {
  const { item, provenance, transport, signal, cancelled, deps } = ctx.input
  const onProgress = (progress: UploadProgress) => {
    item.progress = progress.percent
    item.totalKnown = progress.total > 0
    if (progress.percent >= 100 && item.status === 'uploading') item.status = 'processing'
  }
  const onBusy = (retry: BusyRetry) => {
    item.retry = retry
    item.status = retry.waiting ? 'postponed' : 'uploading'
    item.progress = 0
  }
  try {
    item.result = await transport<MediaItem>(deps.capabilities.route('uploadMedia'), buildUploadBody(item, provenance), { onProgress, onBusy, signal, cancelled, timeoutMs: uploadTimeoutMs(item.file.size) })
    item.status = 'done'
    item.progress = 100
  } catch (e) {
    item.code = failureCode(e)
    if (item.code === 'ABORTED') {
      item.status = 'cancelled'
      item.message = deps.t('media.upload.cancelled')
      return
    }
    const failure = toApiError(e)
    item.status = refusedByServer(e, item.code) ? 'skipped' : 'failed'
    if (refusedByServer(e, item.code)) item.shortMessage = refusalShortMessage(deps.t, failure, item.file, deps.lang?.())
    item.message = uploadMessage(deps.t, e, item.file, deps.lang?.())
    if (item.code !== 'UNAUTHENTICATED' && (!isRefusal(failure) || shownErrorId(item.message, failure.requestId))) {
      item.requestId = failure.requestId
      item.runId = failure.runId
    }
  } finally {
    item.retry = undefined
  }
})

const uploadSettle = defineUiStep<UploadInput, UploadItem>('upload.settle', (ctx) => {
  ctx.result = ctx.input.item
})

export const upload = defineAction<UploadInput, UploadItem>({
  name: 'upload',
  steps: [uploadBegin, uploadRequest, uploadSettle],
})

export interface SetMediaMetaInput extends WithDeps {
  id: string
  locale: string
  fields: { alt?: string | null, title?: string | null, description?: string | null }
  /** The `updatedAt` of the version the texts were read with; the server stores them only over that version, see `lostVersion`. */
  expectedUpdatedAt: number
  /** The origin recorded with each changed text; omitted when the server does not take one. */
  origins?: MediaTextOrigins
  ops: BusyPort
  refresh: RefreshPort
}

export interface SetMediaProvenanceInput extends WithDeps {
  id: string
  provenance: Provenance
  /** Stores the origin only while this version of the file is stored, see `lostVersion`. */
  expectedUpdatedAt?: number
  ops: BusyPort
  refresh: RefreshPort
}

export const setMediaMeta = defineAction<SetMediaMetaInput, MediaItem>({
  name: 'setMediaMeta',
  steps: [
    opsBusy<SetMediaMetaInput, MediaItem>(true),
    apiRequest<SetMediaMetaInput, MediaItem, MediaItem>('api.request', {
      call: (ctx) => ({ route: ctx.input.deps.capabilities.route('updateMedia', { id: ctx.input.id }), body: { locale: ctx.input.locale, ...ctx.input.fields, ...(ctx.input.origins !== undefined && Object.keys(ctx.input.origins).length > 0 ? { textOrigin: ctx.input.origins } : {}) }, query: expecting(ctx.input.expectedUpdatedAt) }),
      onSuccess: (ctx, value) => { ctx.result = value },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        failLostVersion(ctx, err, ctx.input.expectedUpdatedAt)
        ctx.input.ops.setError?.(failureDisplay(t, answeredMessage(t, err, t('media.metaSaveFailed')), err))
        ctx.fail(err.message || 'media.metaSaveFailed', { request: err })
      },
    }),
    dataReload<SetMediaMetaInput, MediaItem>(),
  ],
  always: [opsBusy<SetMediaMetaInput, MediaItem>(false)],
})

export const setMediaProvenance = defineAction<SetMediaProvenanceInput, MediaItem>({
  name: 'setMediaProvenance',
  steps: [
    opsBusy<SetMediaProvenanceInput, MediaItem>(true),
    apiRequest<SetMediaProvenanceInput, MediaItem, MediaItem>('api.request', {
      call: (ctx) => ({ route: ctx.input.deps.capabilities.route('updateMedia', { id: ctx.input.id }), body: { provenance: ctx.input.provenance }, query: expecting(ctx.input.expectedUpdatedAt) }),
      onSuccess: (ctx, value) => { ctx.result = value },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        failLostVersion(ctx, err, ctx.input.expectedUpdatedAt)
        ctx.input.ops.setError?.(failureDisplay(t, answeredMessage(t, err, t('media.provenanceSaveFailed')), err))
        ctx.fail(err.message || 'media.provenanceSaveFailed', { request: err })
      },
    }),
    dataReload<SetMediaProvenanceInput, MediaItem>(),
  ],
  always: [opsBusy<SetMediaProvenanceInput, MediaItem>(false)],
})

export interface SetMediaFramingInput extends WithDeps {
  id: string
  framing: { focus: MediaRect | null, crops: Record<string, MediaRect> }
  /** The `framing.updatedAt` the framing was read with, `0` where nothing is stored. */
  expectedUpdatedAt: number
  ops: BusyPort
}

/** Replaces an image's focus and manual crops; answers the item with its new framing, whose changed `cover` variants render again. Raises no success toast: the caller words the outcome, since the variants may still be rendering. */
export const setMediaFraming = defineAction<SetMediaFramingInput, MediaItem>({
  name: 'setMediaFraming',
  steps: [
    opsBusy<SetMediaFramingInput, MediaItem>(true),
    apiRequest<SetMediaFramingInput, MediaItem, MediaItem>('api.request', {
      call: (ctx) => ({ route: ctx.input.deps.capabilities.route('setMediaFraming', { id: ctx.input.id }), body: { focus: ctx.input.framing.focus, crops: ctx.input.framing.crops }, query: expecting(ctx.input.expectedUpdatedAt) }),
      onSuccess: (ctx, value) => { ctx.result = value },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        failLostVersion(ctx, err, ctx.input.expectedUpdatedAt)
        ctx.input.ops.setError?.(failureDisplay(t, answeredMessage(t, err, t('mediaCrop.saveFailed')), err))
        ctx.fail(err.message || 'mediaCrop.saveFailed', { request: err })
      },
    }),
  ],
  always: [opsBusy<SetMediaFramingInput, MediaItem>(false)],
})
