import type { MediaItem } from '#kestrel-admin/types/api'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import type { UploadProgress, UploadTransport } from '../composables/useUploadTransport'
import { failureCode, refusedByServer, uploadTimeoutMs, uploadMessage } from './media'
import { failureDisplay } from '../utils/api-failure'
import { defineUiStep } from './define'
import { opsBusy } from './steps/notify'
import type { BusyPort, WithDeps } from './types'

export interface ReplaceMediaInput extends WithDeps {
  id: string
  file: File
  /** The stored file's type as the editor knows it (`PNG`), named when the new file is of another type. */
  typeLabel: string
  transport: UploadTransport
  ops: BusyPort
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

const TYPE_MISMATCH = 'type-mismatch'
const CONCURRENT_REASONS = new Set(['stale', 'replace-in-progress'])

const replaceRequest = defineUiStep<ReplaceMediaInput, MediaItem>('replace.request', async (ctx) => {
  const { id, file, typeLabel, transport, ops, signal, onProgress, deps } = ctx.input
  const body = new FormData()
  body.append('file', file)
  try {
    ctx.result = await transport<MediaItem>(deps.capabilities.route('replaceMedia', { id }), body, {
      onProgress: onProgress ? (progress: UploadProgress) => onProgress(progress.percent) : undefined,
      signal,
      timeoutMs: uploadTimeoutMs(file.size),
    })
  } catch (e) {
    const code = apiErrorCode(e)
    if (code === 'ABORTED') {
      ctx.fail('aborted')
      return
    }
    const err = toApiError(e)
    if (code === 'UNSUPPORTED' && err.details?.reason === TYPE_MISMATCH) {
      const reason = [deps.t('mediaReplace.typeMismatch', { type: typeLabel }), deps.t('mediaReplace.notOfType', { name: file.name, type: typeLabel })].join('\n')
      ops.setError?.(failureDisplay(deps.t, reason, err, { idApart: true }), 'warning')
    } else if (code === 'CONFLICT' && CONCURRENT_REASONS.has(err.details?.reason ?? '')) {
      const key = `reason.media.${err.details?.reason}`
      ops.setError?.(failureDisplay(deps.t, `${deps.t(key)}\n${deps.t(`${key}.fix`)}`, err, { idApart: true }), 'warning')
    } else if (code === 'NOT_FOUND') {
      ops.setError?.(failureDisplay(deps.t, deps.t('mediaReplace.gone'), err, { idApart: true }), 'warning')
    } else if (code !== 'UNAUTHENTICATED') {
      ops.setError?.(uploadMessage(deps.t, e, file, deps.lang?.()), refusedByServer(e, failureCode(e)) ? 'warning' : undefined)
    }
    ctx.fail(err.message || 'mediaReplace.failed', { code })
  }
})

/** Replaces the bytes of a stored file by an uploaded one under the same id and URL; the answer is the item without its variants, which the caller reads again. A refusal or failure is reported through `ops.setError`, a cancelled upload through nothing, and a session that ended through `meta.code: 'UNAUTHENTICATED'`. */
export const replaceMedia = defineAction<ReplaceMediaInput, MediaItem>({
  name: 'replaceMedia',
  steps: [opsBusy<ReplaceMediaInput, MediaItem>(true), replaceRequest],
  always: [opsBusy<ReplaceMediaInput, MediaItem>(false)],
})
