import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import type { MediaItem } from '#kestrel-admin/types/api'
import { replaceMedia } from '#kestrel-admin/actions/mediaReplace'
import type { BusyPort } from '#kestrel-admin/actions/types'
import { correctedIn, mediaFields } from '#kestrel-admin/actions/steps/corrected'
import { FAILURE_TOAST_MS, toastDone, toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAuth } from './useAuth'
import { useUploadTransport } from './useUploadTransport'
import type { BusyRetry } from '../utils/busy-retry'
import { linesOf, withFix, type DisplayText } from '../utils/display-text'
import { certainlyOtherType } from '../utils/media-replace-type'
import { refitLines } from '../utils/media-refit'

/**
 * State of the replace dialog for one file: the chosen replacement, the upload with its progress, and the refusal or
 * stop shown inside the dialog; `onReplaced` hears the stored item once the new bytes are in place, `onChanged` hears it
 * when somebody else changed it before a refused upload was repeated, and `onGone` hears that the item no longer
 * exists, after which nothing in the dialog can be sent again. A refusal that another attempt
 * with the same file cannot change keeps `canSubmit` false until another file is chosen. A file of another type is
 * hinted at as soon as it is chosen, and only the server's refusal blocks the button.
 */
export function useMediaReplace(
  item: Ref<MediaItem | null>,
  open: Ref<boolean>,
  typeLabel: Ref<string>,
  onReplaced: (item: MediaItem) => void,
  onGone: () => void,
  onChanged: (item: MediaItem) => void,
) {
  const deps = useActionDeps()
  const transport = useUploadTransport()
  const auth = useAuth()
  const chosen = ref<File | null>(null)
  const busy = ref(false)
  const percent = ref(0)
  const repeat = ref<BusyRetry | null>(null)
  const error = ref<DisplayText>('')
  const tone = ref<'warning' | 'info' | null>(null)
  const refused = ref(false)
  const signedOut = ref(false)
  const gone = ref(false)
  let controller: AbortController | null = null

  const ops: BusyPort = {
    setBusy: (on) => {
      busy.value = on
    },
    busy: () => busy.value,
    setError: (message, kind) => {
      error.value = message ?? ''
      tone.value = message && kind === 'warning' ? 'warning' : null
      refused.value = tone.value === 'warning'
    },
  }

  const canSubmit = computed(
    () => chosen.value !== null && !busy.value && !refused.value && !signedOut.value && !gone.value,
  )

  const stopReporting = beforeAccountLeave(() => {
    const file = chosen.value
    if (!open.value || file === null) return Promise.resolve([])
    if (!busy.value) return Promise.resolve([{ kind: 'lost' as const, what: file.name }])
    return Promise.resolve([
      {
        kind: 'upload' as const,
        what: file.name,
        done: () => !busy.value && error.value === '' && !refused.value && !signedOut.value && !gone.value,
      },
    ])
  })
  if (getCurrentScope()) onScopeDispose(stopReporting)

  function clear(): void {
    error.value = ''
    tone.value = null
    refused.value = false
  }

  function choose(files: File[]): void {
    if (gone.value) return
    const file = files[0] ?? null
    chosen.value = file
    clear()
    const stored = item.value
    if (file !== null && stored !== null && certainlyOtherType(stored.contentType, file.type)) {
      error.value = deps.t('mediaReplace.typeHint', { type: typeLabel.value })
      tone.value = 'info'
    }
  }

  function cancel(): void {
    controller?.abort()
  }

  async function reportStop(target: MediaItem): Promise<void> {
    const { api, capabilities } = deps
    let fresh: MediaItem | null = null
    if (capabilities.has('getMedia')) {
      try {
        fresh = await api<MediaItem>(capabilities.route('getMedia', { id: target.id }))
      } catch {
        fresh = null
      }
    }
    if (fresh !== null && (fresh.updatedAt !== target.updatedAt || fresh.size !== target.size)) {
      deps.toast.success(deps.t('mediaReplace.stoppedDone'))
      onReplaced(fresh)
      return
    }
    error.value = deps.t(fresh === null ? 'mediaReplace.stopped' : 'mediaReplace.stoppedKept')
    tone.value = 'info'
  }

  async function recheckSession(): Promise<void> {
    if (!signedOut.value) return
    await auth.checkSession()
    if (auth.authenticated.value) signedOut.value = false
  }

  async function submit(): Promise<void> {
    const target = item.value
    const file = chosen.value
    if (target === null || file === null || busy.value) return
    const own = new AbortController()
    controller = own
    percent.value = 0
    clear()
    const result = await runAction(replaceMedia, {
      deps,
      id: target.id,
      stored: target,
      file,
      typeLabel: typeLabel.value,
      transport,
      ops,
      signal: own.signal,
      onChanged,
      onProgress: (value) => {
        percent.value = value
      },
      onBusy: (retry) => {
        repeat.value = retry
        percent.value = 0
      },
    })
    repeat.value = null
    const stopped = own.signal.aborted
    controller = null
    if (stopped && !result.ok) {
      await reportStop(target)
      return
    }
    toastUnexpected(deps, result)
    if (!result.ok && result.meta?.code === 'UNAUTHENTICATED') signedOut.value = true
    if (!result.ok && result.meta?.code === 'NOT_FOUND') {
      gone.value = true
      onGone()
    }
    if (!result.ok || !result.result) return
    const done = deps.t(result.result.contentType.startsWith('image/') ? 'mediaReplace.doneImage' : 'mediaReplace.done')
    const refit = refitLines(deps.t, result.result.framingRefit)
    const corrected = correctedIn(deps, [{ answer: result.result, fileName: file.name }], mediaFields(deps.t))
    const along = corrected === null ? [] : [deps.t('corrections.alongLead'), ...linesOf(corrected)]
    if (refit.length)
      deps.toast.warning?.(
        withFix({ message: done, lines: [...refit, ...along] }, deps.t('mediaReplace.refitFix')),
        FAILURE_TOAST_MS,
      )
    else toastDone(deps, done, corrected)
    onReplaced(result.result)
  }

  const stop = watch(open, (isOpen) => {
    if (isOpen) return
    cancel()
    chosen.value = null
    signedOut.value = false
    gone.value = false
    clear()
    percent.value = 0
  })
  onUnmounted(() => {
    stop()
    cancel()
  })

  return {
    chosen,
    busy,
    percent,
    repeat,
    error,
    tone,
    signedOut,
    gone,
    canSubmit,
    choose,
    cancel,
    submit,
    recheckSession,
  }
}
