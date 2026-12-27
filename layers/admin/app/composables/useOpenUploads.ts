import { ref } from 'vue'
import { outcomeWords } from '../utils/api-failure'
import { apiErrorCode, apiErrorDetails } from '#kestrel-core/app/utils/api-error'
import type { ApiErrorDetails, OpenTransferUpload, TransferJob } from '../types/api'
import { isOpenUpload } from '../utils/transfer'
import type { ImportUploadOptions } from './useImportUpload'
import { useActionDeps } from './useActionDeps'

/** How an open upload ended: it was discarded, or it had all its parts and is no upload any more, so nothing here stops it. */
export type UploadEnd = 'discarded' | 'completed'

/**
 * The open uploads the server names when it opens no other one, and discarding them. An upload is cancelled only after
 * the server said that it is still open: another window may have made an import of it.
 */
export function useOpenUploads({ tracker, error, read, fail }: ImportUploadOptions) {
  const deps = useActionDeps()
  const openUploads = ref<OpenTransferUpload[]>([])
  const limited = ref(false)
  const discarding = ref<string | null>(null)

  async function stateOf(upload: string): Promise<TransferJob | null> {
    try {
      return await deps.api<TransferJob>(deps.capabilities.route('readTransferJob', { id: upload }))
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') return null
      throw e
    }
  }

  async function endUpload(upload: string): Promise<UploadEnd> {
    try {
      const now = await stateOf(upload)
      if (now !== null && !isOpenUpload(now.phase)) return now.phase === 'cancelled' ? 'discarded' : 'completed'
      if (now !== null) await deps.api<TransferJob>(deps.capabilities.route('cancelTransferJob', { id: upload }))
      return 'discarded'
    } catch (e) {
      const details = apiErrorDetails(e)
      if (apiErrorCode(e) === 'NOT_FOUND') return 'discarded'
      if (details?.reason !== 'phase') throw e
      return details.phase === 'cancelled' ? 'discarded' : 'completed'
    }
  }

  async function discard(upload: string): Promise<UploadEnd | null> {
    if (discarding.value !== null) return null
    discarding.value = upload
    limited.value = false
    error.value = null
    try {
      const ended = await endUpload(upload)
      openUploads.value = openUploads.value.filter((open) => open.id !== upload)
      if (tracker.id.value === upload) {
        if (ended === 'discarded') tracker.track(null)
        else await read().catch(() => undefined)
      }
      return ended
    } catch (e) {
      fail(e, deps.t('transfer.error.discard'), outcomeWords(deps.t, 'importCancel'))
      return null
    } finally {
      discarding.value = null
    }
  }

  function listUploads(details?: ApiErrorDetails) {
    limited.value = details?.reason === 'too-many-uploads'
    openUploads.value = limited.value ? (details?.uploads ?? []) : []
  }

  return { openUploads, limited, discarding, discard, stateOf, endUpload, listUploads }
}
