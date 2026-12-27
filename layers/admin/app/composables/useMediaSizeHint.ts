import { computed, inject, onBeforeUnmount, provide, watch } from 'vue'
import { imageSizes } from '#kestrel/image-sizes'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { blockImageSizesKey } from '../utils/media-crop'
import { meantSizes, pictureJudgeKey, singlePictureSizesKey } from '../utils/picture-size'
import { useFeatures } from './useFeatures'
import { usePictureJudge } from './usePictureJudge'
import { useViewOnly } from './useViewOnly'

/**
 * The hint of one media field about pictures smaller than the site shows them, offered to the library the field
 * opens as well. It only words what it finds: nothing is refused and the form stays as it is. An image held without
 * its framing, as an upload answers it, is passed to `reread` once.
 */
export function useMediaSizeHint(
  field: () => FieldDef,
  files: () => readonly (MediaItem | null)[],
  reread: (id: string) => void,
) {
  const block = inject(blockImageSizesKey, null)
  const single = inject(singlePictureSizesKey, null)
  const viewOnly = useViewOnly()
  const options = computed(() => {
    const def = field()
    return fieldIs(def, 'media') ? def.options : undefined
  })
  const ownSizes = computed(() => options.value?.imageSizes ?? [])
  const cropSizes = computed(() => (ownSizes.value.length ? ownSizes.value : (block?.value ?? [])))
  const need = computed(() =>
    options.value?.sizeHint === false
      ? null
      : meantSizes(ownSizes.value.length ? ownSizes.value : (single?.value ?? []), imageSizes),
  )
  const judge = usePictureJudge(
    () => need.value,
    () => block !== null,
  )
  provide(pictureJudgeKey, judge)
  const { has } = useFeatures()
  const reading = new Set<string>()
  const stop = watch(
    [files, need],
    () => {
      judge.see(files())
      if (!need.value || !has('images')) return
      for (const item of files()) {
        if (!item || item.framing || !item.contentType.startsWith('image/') || reading.has(item.id)) continue
        reading.add(item.id)
        reread(item.id)
      }
    },
    { immediate: true },
  )
  onBeforeUnmount(stop)
  const noteFor = (item: MediaItem | null) => (viewOnly.value ? undefined : judge.note(item))
  return { noteFor, ownSizes, cropSizes }
}
