import type { MediaItem, ReplacedMediaItem } from '#kestrel-admin/types/api'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import type { UploadProgress, UploadTransport } from '../composables/useUploadTransport'
import { isServerBusy, type BusyRetry } from '../utils/busy-retry'
import { withFix } from '../utils/display-text'
import { failureCode, refusedByServer, uploadTimeoutMs, uploadMessage } from './media'
import { failureDisplay } from '../utils/api-failure'
import { defineUiStep } from './define'
import { opsBusy } from './steps/notify'
import type { BusyPort, WithDeps } from './types'

export interface ReplaceMediaInput extends WithDeps {
  id: string
  /** The stored file as the editor saw it; a refused upload is repeated only while the server still has it like that. */
  stored: Pick<MediaItem, 'updatedAt' | 'size'>
  file: File
  /** The stored file's type as the editor knows it (`PNG`), named when the new file is of another type. */
  typeLabel: string
  transport: UploadTransport
  ops: BusyPort
  signal?: AbortSignal
  onProgress?: (percent: number) => void
  /** Called while the server has no room for the file, before the wait for each repeat and again when it is sent. */
  onBusy?: (retry: BusyRetry) => void
  /** Called with the item as it is now when it changed while the upload waited, after which nothing is sent again. */
  onChanged?: (item: MediaItem) => void
}

const TYPE_MISMATCH = 'type-mismatch'

class ChangedMeanwhile extends Error {}
class Unchecked extends Error {}

async function unchangedOrThrow({ id, stored, onChanged, deps }: ReplaceMediaInput, refusal: unknown): Promise<void> {
  if (!deps.capabilities.has('getMedia')) throw refusal
  let now: MediaItem
  try {
    now = await deps.api<MediaItem>(deps.capabilities.route('getMedia', { id }))
  } catch (e) {
    const code = apiErrorCode(e)
    if (code === 'NOT_FOUND' || code === 'UNAUTHENTICATED') throw e
    throw new Unchecked('the stored file could not be read before the repeat', { cause: e })
  }
  if (now.updatedAt === stored.updatedAt && now.size === stored.size) return
  onChanged?.(now)
  throw new ChangedMeanwhile('the stored file changed while the upload waited')
}

const replaceRequest = defineUiStep<ReplaceMediaInput, ReplacedMediaItem>('replace.request', async (ctx) => {
  const { id, file, typeLabel, transport, ops, signal, onProgress, onBusy, deps } = ctx.input
  const body = new FormData()
  body.append('file', file)
  try {
    ctx.result = await transport<ReplacedMediaItem>(deps.capabilities.route('replaceMedia', { id }), body, {
      onProgress: onProgress ? (progress: UploadProgress) => onProgress(progress.percent) : undefined,
      onBusy,
      beforeRepeat: (refusal) => unchangedOrThrow(ctx.input, refusal),
      signal,
      timeoutMs: uploadTimeoutMs(file.size),
    })
  } catch (e) {
    if (e instanceof ChangedMeanwhile) {
      ops.setError?.({ message: deps.t('mediaReplace.changed'), fix: deps.t('mediaReplace.changed.fix') }, 'warning')
      ctx.fail(e.message, { code: 'CHANGED' })
      return
    }
    if (e instanceof Unchecked) {
      ops.setError?.(
        withFix(
          failureDisplay(deps.t, deps.t('mediaReplace.unchecked'), toApiError(e.cause), { causeStated: true }),
          deps.t('upload.busy.fix'),
        ),
      )
      ctx.fail(e.message, { code: apiErrorCode(e.cause) })
      return
    }
    const code = apiErrorCode(e)
    if (code === 'ABORTED') {
      ctx.fail('aborted')
      return
    }
    const err = toApiError(e)
    if (isServerBusy(e)) {
      ops.setError?.(withFix(failureDisplay(deps.t, deps.t('mediaReplace.busyFailed'), err), deps.t('upload.busy.fix')))
    } else if (code === 'UNSUPPORTED' && err.details?.reason === TYPE_MISMATCH) {
      const reason = [
        deps.t('mediaReplace.typeMismatch', { type: typeLabel }),
        deps.t('mediaReplace.notOfType', { name: file.name, type: typeLabel }),
      ].join('\n')
      ops.setError?.(failureDisplay(deps.t, reason, err), 'warning')
    } else if (code === 'NOT_FOUND') {
      ops.setError?.(failureDisplay(deps.t, deps.t('mediaReplace.gone'), err), 'warning')
    } else if (code !== 'UNAUTHENTICATED') {
      ops.setError?.(
        uploadMessage(deps.t, e, file, deps.lang?.(), 'fileReplace'),
        code === 'CONFLICT' || refusedByServer(e, failureCode(e)) ? 'warning' : undefined,
      )
    }
    ctx.fail(err.message || 'mediaReplace.failed', { code })
  }
})

/** Replaces the bytes of a stored file by an uploaded one under the same id and URL; the answer is the item without its variants, which the caller reads again. A file that changed on the server while a refused upload waited is not overwritten. A refusal or failure is reported through `ops.setError`, a cancelled upload through nothing, and a session that ended through `meta.code: 'UNAUTHENTICATED'`. */
export const replaceMedia = defineAction<ReplaceMediaInput, ReplacedMediaItem>({
  name: 'replaceMedia',
  steps: [opsBusy<ReplaceMediaInput, ReplacedMediaItem>(true), replaceRequest],
  always: [opsBusy<ReplaceMediaInput, ReplacedMediaItem>(false)],
})
