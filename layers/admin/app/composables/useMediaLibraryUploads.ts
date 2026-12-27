import { computed, nextTick, watch, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { Translate } from '#kestrel-admin/actions/types'
import { useLiveAnnouncer } from './useLiveAnnouncer'
import { useMediaUpload, type UploadItem } from './useMediaUpload'
import { useUploadPreview } from './useUploadPreview'
import { useUploadTiles } from './useUploadTiles'
import { useVariantWatch } from './useVariantWatch'
import { uploadName } from '../utils/upload-names'
import { variantAnnouncement, type VariantResult } from '../utils/variant-announcement'

export interface UseMediaLibraryUploadsOptions {
  folder: Ref<string>
  /** The files the library lists right now; those still being rendered are followed. */
  files: Ref<readonly MediaItem[]>
  /** Ids of those files. */
  listedIds: Ref<ReadonlySet<string>>
  view: Ref<'grid' | 'table'>
  fetchLibrary: () => Promise<void>
  t: Translate
  /** The library element; keyboard focus falls back to it when the tile holding focus leaves the grid. */
  root: Ref<HTMLElement | null>
}

export function useMediaLibraryUploads(options: UseMediaLibraryUploadsOptions) {
  const { folder, view, files, listedIds, fetchLibrary, t, root } = options
  const preview = useUploadPreview()
  const variantWatch = useVariantWatch()
  const followed = new Set<string>()
  watch(
    files,
    (list) => {
      variantWatch.outdate()
      const present = new Set<string>()
      for (const { id, variants, variantCounts, available } of list) {
        present.add(id)
        if (!variantCounts) continue
        if (variantCounts.pending > 0) {
          followed.add(id)
          variantWatch.track(id)
        } else if (available !== false) variantWatch.settle(id, { variants, variantCounts, available })
      }
      for (const id of followed) {
        if (present.has(id)) continue
        followed.delete(id)
        if (!variantWatch.isAwaited(id)) variantWatch.release(id)
      }
    },
    { immediate: true },
  )
  const { message: announcement, announce } = useLiveAnnouncer<VariantResult>((results) =>
    variantAnnouncement(results, t),
  )

  function onReady(item: UploadItem) {
    if (!item.result?.contentType?.startsWith('image/')) return
    variantWatch.track(item.result.id, {
      onReady: () => announce({ name: uploadName(item), failed: false }),
      onFailed: () => announce({ name: uploadName(item), failed: true }),
    })
  }

  const upload = useMediaUpload({
    onQueued: (item) => {
      void preview.generate(item.id, item.file)
    },
    onReady,
    onSettled: ({ stopped }) => {
      if (stopped) {
        variantWatch.pause()
        return
      }
      void refreshLibrary(folder.value)
    },
  })

  function focusedTileUpload(): UploadItem | undefined {
    if (!import.meta.client) return undefined
    const id = document.activeElement?.closest<HTMLElement>('.media-upload-tile')?.dataset.uploadId
    return id ? upload.queue.value.find((i) => i.id === id) : undefined
  }

  async function refreshLibrary(settledFolder: string) {
    const settled = tiles.doneIn(settledFolder)
    const refreshed = await fetchLibrary().then(
      () => true,
      () => false,
    )
    const focused = focusedTileUpload()
    const promoted = [...(refreshed ? settled : []), ...tiles.listedIn(settledFolder)]
    tiles.promote(promoted)
    if (!focused || !promoted.includes(focused.id)) return
    await nextTick()
    if (document.activeElement && document.activeElement !== document.body) return
    const listed = Array.from(root.value?.querySelectorAll<HTMLElement>('[data-file-id]') ?? []).find(
      (el) => el.dataset.fileId === focused.result?.id,
    )
    const target = listed ?? root.value
    target?.focus()
  }
  const tiles = useUploadTiles({ queue: upload.queue, view, folder, listedIds, preview, dismiss: upload.dismiss })

  const followUp = computed(
    () => announcement.value || (variantWatch.hasPending.value ? t('media.upload.processing') : ''),
  )

  return {
    queue: upload.queue,
    active: upload.active,
    sending: upload.sending,
    summary: upload.summary,
    enqueueUploads: upload.enqueueUploads,
    retry: upload.retry,
    retryFailed: upload.retryFailed,
    cancel: upload.cancel,
    canRetry: upload.canRetry,
    clearFinished: upload.clearFinished,
    ensureUploadLimit: upload.ensureUploadLimit,
    maxUploadBytes: upload.maxUploadBytes,
    maxPixels: upload.maxPixels,
    limitError: upload.limitError,
    gridTileUploads: tiles.gridTileUploads,
    unlistedDone: tiles.unlistedDone,
    onDismissUpload: tiles.onDismissUpload,
    previewFor: preview.previewFor,
    variantResults: variantWatch.results,
    stalledIds: variantWatch.stalled,
    track: variantWatch.track,
    announcement,
    followUp,
  }
}
