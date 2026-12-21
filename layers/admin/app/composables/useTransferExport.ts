import { onUnmounted, ref } from 'vue'
import { apiErrorDetails } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import type { TransferExportJob } from '../types/api'
import { isTransferRunning, transferRefusalText } from '../utils/transfer'
import { useActionDeps } from './useActionDeps'

/** What an export takes: the collections, whether media and users go along, the locales (all when empty) and whether hidden blocks are left out. */
export interface ExportChoice {
  content: string[]
  media: boolean
  users: boolean
  locales: string[]
  omitHiddenBlocks: boolean
}

const POLL_MS = 1500

function saveBlob(blob: Blob, name: string) {
  if (!import.meta.client) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** An export of the site: started with a choice, followed until it is packed, then downloaded part by part as one file. */
export function useTransferExport(areaOf: (area: string) => string) {
  const deps = useActionDeps()
  const t = deps.t
  const job = ref<TransferExportJob | null>(null)
  const busy = ref(false)
  const downloaded = ref(0)
  const error = ref<DisplayText | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  function stopPolling() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function poll() {
    stopPolling()
    if (disposed || job.value === null) return
    const current = job.value.id
    timer = setTimeout(() => { void tick(current) }, POLL_MS)
  }

  async function tick(current: string) {
    try {
      job.value = await deps.api<TransferExportJob>(deps.capabilities.route('readTransferExport', { id: current }), { background: true })
    } catch (e) {
      error.value = apiErrorDisplay(t, e, t('transfer.error.load'))
      return
    }
    if (isTransferRunning(job.value.phase)) poll()
  }

  function fail(e: unknown, lead: string) {
    const reason = apiErrorDetails(e)?.reason
    error.value = typeof reason === 'string' && reason !== 'phase' ? transferRefusalText({ reason }, t, areaOf, 'export') : apiErrorDisplay(t, e, lead)
  }

  async function start(choice: ExportChoice) {
    if (busy.value) return
    busy.value = true
    error.value = null
    try {
      job.value = await deps.api<TransferExportJob>(deps.capabilities.route('startTransferExport'), {
        body: {
          ...(choice.content.length > 0 ? { content: choice.content } : {}),
          ...(choice.media ? { media: true } : {}),
          ...(choice.users ? { users: true } : {}),
          ...(choice.locales.length > 0 ? { locales: choice.locales } : {}),
          ...(choice.omitHiddenBlocks ? { omitHiddenBlocks: true } : {}),
        },
      })
      poll()
    } catch (e) {
      fail(e, t('transfer.error.exportStart'))
    } finally {
      busy.value = false
    }
  }

  async function cancel() {
    if (job.value === null || busy.value) return
    busy.value = true
    stopPolling()
    try {
      job.value = await deps.api<TransferExportJob>(deps.capabilities.route('cancelTransferExport', { id: job.value.id }))
    } catch (e) {
      fail(e, t('transfer.error.cancel'))
    } finally {
      busy.value = false
    }
  }

  async function download() {
    const current = job.value
    if (current === null || busy.value) return
    busy.value = true
    error.value = null
    downloaded.value = 0
    try {
      const parts: Blob[] = []
      for (let part = 0; part < current.parts; part += 1) {
        parts.push(await deps.api<Blob>(deps.capabilities.route('downloadTransferExport', { id: current.id }), { query: { part }, responseType: 'blob' }))
        downloaded.value = part + 1
      }
      saveBlob(new Blob(parts, { type: 'application/zip' }), `kestrel-export-${new Date().toISOString().slice(0, 10)}.zip`)
    } catch (e) {
      fail(e, t('transfer.error.download'))
    } finally {
      busy.value = false
    }
  }

  function reset() {
    stopPolling()
    job.value = null
    error.value = null
    downloaded.value = 0
  }

  onUnmounted(() => {
    disposed = true
    stopPolling()
  })

  return { job, busy, downloaded, error, start, cancel, download, reset, saveBlob }
}
