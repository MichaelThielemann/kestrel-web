import { computed, ref } from 'vue'
import type { MediaItem, Provenance } from '#kestrel-admin/types/api'
import type { PendingUpload } from '../utils/dnd'
import { toastDone } from '../actions/steps/notify'
import { correctionsNotice } from '../utils/corrections'
import { fixOf, messageOf } from '../utils/display-text'
import { acceptLabel } from '../utils/media-accept'
import type { UploadRefusal } from './useMediaIntake'
import { lostIn, saidName } from '../utils/upload-names'
import { useMediaUpload, type UploadItem } from './useMediaUpload'
import { matchesMediaAccept, mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

export interface UseMediaFieldUploadOptions {
  accept: () => MediaAccept
  multiple: () => boolean
  /** The library folder the files go to. */
  folder: () => string
  /** The field's value as text; a batch is handed over as unchanged only while it still reads the same as when the upload was confirmed. */
  snapshot: () => string
  /** Called with the stored files once every upload of a batch has settled; `ids` name their uploads in that order, and `unchanged` is false when the field changed meanwhile. */
  onUploaded: (items: MediaItem[], unchanged: boolean, ids: string[]) => void
  /** Called for each file that is queued, or queued again by a retry. */
  onStarted?: (item: Pick<UploadItem, 'id' | 'filename'>) => void
  /** Called for each file whose upload failed. */
  onFailed?: (item: UploadItem) => void
  /** Called for each file that was refused. */
  onRefused?: (item: UploadItem) => void
  /** Called for a file the person cancelled. */
  onCancelled?: (item: Pick<UploadItem, 'id' | 'filename'>) => void
}

/** Uploads straight into a media field: the files are checked against the field's types, confirmed in the upload dialog, sent through the upload queue, and handed over once stored. A failed upload stays in the queue with its retry, a cancelled one leaves it. */
export function useMediaFieldUpload(options: UseMediaFieldUploadOptions) {
  const deps = useActionDeps()
  const { t } = useT()
  const dialogOpen = ref(false)
  const pending = ref<PendingUpload[]>([])
  const refusal = ref<UploadRefusal | null>(null)
  const problem = ref('')
  const stored: { id: string; fileName: string; item: MediaItem }[] = []
  let refusals = 0
  let startedWith = ''

  function sayLost(batch: typeof stored): void {
    const places = new Map(
      batch.flatMap(({ item, fileName }) =>
        lostIn({ result: item }).map((lost) => {
          const kind = lost.path.endsWith('/filename') ? 'fileName' : 'file'
          const label = t(kind === 'fileName' ? 'mediaDetail.name' : 'media.typeFile')
          return [
            lost,
            { label: t('corrections.placeNamed', { label, name: saidName(item.filename) }), kind, given: fileName },
          ] as const
        }),
      ),
    )
    if (places.size === 0) return
    toastDone(
      deps,
      null,
      correctionsNotice(
        t,
        deps.lang?.(),
        { corrections: [...places.keys()], total: places.size },
        (lost) => places.get(lost) ?? { label: '' },
        t('corrections.uploadLead'),
      ),
    )
  }

  const upload = useMediaUpload({
    onQueued: (item) => options.onStarted?.(item),
    onReady: (item) => {
      if (item.result) stored.push({ id: item.id, fileName: item.filename, item: item.result })
    },
    onError: (item) => options.onFailed?.(item),
    onRefused: (item) => options.onRefused?.(item),
    onSettled: ({ stopped }) => {
      if (stopped || !stored.length) return
      const batch = stored.splice(0)
      sayLost(batch)
      options.onUploaded(
        batch.map((entry) => entry.item),
        options.snapshot() === startedWith,
        batch.map((entry) => entry.id),
      )
    },
  })

  const patterns = computed(() => mediaAcceptPatterns(options.accept()))
  const types = computed(() => (patterns.value ? acceptLabel(t, patterns.value) : ''))
  const shown = computed<UploadItem[]>(() =>
    upload.queue.value.filter((item) => item.status !== 'done' && item.status !== 'cancelled'),
  )
  const canCancel = (item: UploadItem) => item.status !== 'failed' && item.status !== 'skipped'
  const notice = computed(() => {
    if (shown.value.some((item) => item.retry !== undefined)) return t('upload.busy.notice')
    return shown.value
      .filter((item) => item.status === 'failed')
      .map(failedText)
      .join(' ')
  })

  function failedText({ filename, message, noAnswer }: UploadItem): string {
    const said = message === undefined ? [] : [messageOf(message), fixOf(message)]
    return [t(noAnswer ? 'field.media.uploadNamed' : 'field.media.uploadFailed', { name: filename }), ...said]
      .filter(Boolean)
      .join(' ')
  }

  function unhandled(): { id: string; name: string }[] {
    const sending = upload.queue.value.filter(
      (item) =>
        item.status === 'queued' ||
        item.status === 'uploading' ||
        item.status === 'postponed' ||
        item.status === 'processing',
    )
    if (!sending.length) return []
    return [
      ...stored.map((entry) => ({ id: entry.id, name: entry.item.filename })),
      ...sending.map((item) => ({ id: item.id, name: item.filename })),
    ]
  }

  function cancel(id: string): void {
    const item = upload.queue.value.find((entry) => entry.id === id)
    if (!item || item.status === 'processing') return upload.cancelItem(id)
    upload.cancelItem(id)
    options.onCancelled?.(item)
  }

  function dismiss(id: string): void {
    const item = upload.queue.value.find((entry) => entry.id === id)
    if (!item) return
    upload.dismiss(id)
    options.onCancelled?.(item)
  }

  function retry(id: string): void {
    const item = upload.queue.value.find((entry) => entry.id === id)
    if (upload.retry(id) && item) options.onStarted?.(item)
  }

  function offer(files: File[]) {
    problem.value = ''
    refusal.value = null
    if (!files.length) return
    if (!options.multiple() && files.length > 1) {
      problem.value = t('field.media.oneFile')
      return
    }
    const accepted = files.filter((file) => matchesMediaAccept(file.type, patterns.value))
    const refused = files.filter((file) => !accepted.includes(file))
    if (!accepted.length) {
      problem.value = t('media.pick.typeRefused', { types: types.value })
      return
    }
    if (refused.length) refusal.value = { id: ++refusals, names: refused.map((file) => file.name), quiet: false }
    void upload.ensureUploadLimit()
    pending.value = accepted.map((file) => ({ file, folder: options.folder() }))
    dialogOpen.value = true
  }

  function confirm(provenance: Provenance) {
    dialogOpen.value = false
    const batch = pending.value
    pending.value = []
    startedWith = options.snapshot()
    void upload.enqueueUploads(batch, provenance)
  }

  function onDialogOpen(open: boolean) {
    if (open) return
    dialogOpen.value = false
    pending.value = []
    refusal.value = null
  }

  function dismissRefusal() {
    problem.value = ''
    refusal.value = null
  }

  return {
    dialogOpen,
    pending,
    refusal,
    problem,
    dismissRefusal,
    unhandled,
    types,
    sending: upload.sending,
    queue: shown,
    offer,
    confirm,
    onDialogOpen,
    retry,
    canRetry: upload.canRetry,
    dismiss,
    cancel,
    canCancel,
    notice,
    maxUploadBytes: upload.maxUploadBytes,
  }
}
