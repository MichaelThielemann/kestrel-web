import { loadImageSize, originalSrc } from '../utils/media-src'
import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { imageSizes } from '#kestrel/image-sizes'
import { blockDefinitions, imageSizeLabels } from '#kestrel/blocks'
import type { MediaItem, MediaRect, ReferrersAnswer } from '#kestrel-admin/types/api'
import type { BusyPort } from '#kestrel-admin/actions/types'
import { focusMiss, type FocusMiss } from '../utils/crop-advice'
import type { DisplayText } from '../utils/display-text'
import {
  coverSizesOf,
  framingDraftOf as draftOf,
  measuresOriginal,
  sameFraming,
  sizeUsages,
  uniqueReferrers,
  type CropSize,
  type FramingDraft,
} from '../utils/media-crop'
import { notifyMediaFramed } from './useMediaChanges'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { useMediaFramingSave } from './useMediaFramingSave'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

/** State of the crop editor for one image: the draft framing, whether it differs from the stored one, how many records use the image, what each ratio's sizes are used for, why the focus misses a ratio, the oriented dimensions (measured in the browser when the server has none), and the save. */
export function useMediaCropEditor(item: Ref<MediaItem | null>, open: Ref<boolean>) {
  const deps = useActionDeps()
  const { lang, t } = useT()
  const draft = ref<FramingDraft>(draftOf(null))
  const busy = ref(false)
  const error = ref<DisplayText>('')
  const errorTone = ref<'warning' | null>(null)
  const ops: BusyPort = {
    setBusy: (on) => {
      busy.value = on
    },
    busy: () => busy.value,
    setError: (message, kind) => {
      error.value = message ?? ''
      errorTone.value = message && kind === 'warning' ? 'warning' : null
    },
  }
  const framing = useMediaFramingSave({ deps, ops })
  const usage = ref<number | null>(null)

  const loaded = ref<MediaItem | null>(null)
  const current = computed(() => (loaded.value && loaded.value.id === item.value?.id ? loaded.value : item.value))
  const stored = computed(() => draftOf(current.value))
  const measured = ref<{ src: string; width: number; height: number } | null>(null)
  const measuring = computed(() => current.value !== null && measuresOriginal(current.value))
  const measuredFor = computed(() =>
    measuring.value && current.value && measured.value?.src === originalSrc(current.value) ? measured.value : null,
  )
  const measureFailed = ref(false)
  const width = computed(() => current.value?.framing.width ?? measuredFor.value?.width ?? 0)
  const height = computed(() => current.value?.framing.height ?? measuredFor.value?.height ?? 0)
  const ratios = computed(() => current.value?.framing.ratios ?? [])
  const usages = computed(() =>
    Object.fromEntries(
      ratios.value.map((ratio) => [ratio.key, sizeUsages(ratio.sizes, blockDefinitions, imageSizeLabels, lang.value)]),
    ),
  )
  const sizes = ref<CropSize[]>(coverSizesOf(imageSizes))
  const dirty = computed(() => !sameFraming(draft.value, stored.value))
  const misses = computed<Record<string, FocusMiss | null>>(() =>
    Object.fromEntries(
      ratios.value.map((ratio) => [ratio.key, focusMiss(draft.value, ratio.key, width.value, height.value)]),
    ),
  )

  const stopReporting = beforeAccountLeave(() =>
    Promise.resolve(
      open.value && dirty.value && item.value
        ? [{ kind: 'lost' as const, what: t('mediaCrop.title', { name: item.value.filename }) }]
        : [],
    ),
  )
  onUnmounted(stopReporting)

  async function loadUsage(id: string): Promise<void> {
    usage.value = null
    if (!deps.capabilities.has('mediaReferrers')) return
    try {
      const refs = (await deps.api<ReferrersAnswer>(deps.capabilities.route('mediaReferrers', { id }))).referrers
      if (item.value?.id === id) usage.value = uniqueReferrers(refs)
    } catch {
      usage.value = null
    }
  }

  async function loadSizes(): Promise<void> {
    if (!deps.capabilities.has('listImageSizes')) return
    try {
      const listed = await deps.api<CropSize[]>(deps.capabilities.route('listImageSizes'))
      sizes.value = coverSizesOf(listed)
    } catch {
      sizes.value = coverSizesOf(imageSizes)
    }
  }

  async function loadCurrent(id: string): Promise<void> {
    if (!deps.capabilities.has('getMedia')) return
    const base = current.value
    const overtaken = () => !open.value || item.value?.id !== id || current.value !== base || base === null
    try {
      const fresh = await deps.api<MediaItem>(deps.capabilities.route('getMedia', { id }))
      if (overtaken() || fresh.id !== id || !base) return
      const step = await framing.reconcile(
        { base, draft: draft.value, width: width.value, height: height.value },
        fresh,
      )
      if (step === null || overtaken()) return
      draft.value = step.draft
      loaded.value = fresh
    } catch (e) {
      if (apiErrorCode(e) !== 'NOT_FOUND' || overtaken() || !base || !dirty.value) return
      await framing.gone({ base, draft: draft.value, width: width.value, height: height.value })
    }
  }

  let probing: string | null = null
  function dropProbe(): void {
    probing = null
  }

  function measure(src: string): void {
    probing = null
    measureFailed.value = false
    if (!import.meta.client || measured.value?.src === src) return
    probing = src
    void loadImageSize(src).then((size) => {
      if (probing !== src) return
      probing = null
      if (size) measured.value = { src, ...size }
      else measureFailed.value = true
    })
  }

  const stopMeasure = watch(
    () => (open.value && measuring.value && current.value ? originalSrc(current.value) : null),
    (src) => {
      if (src === null) dropProbe()
      else measure(src)
    },
    { immediate: true },
  )
  onUnmounted(() => {
    stopMeasure()
    dropProbe()
  })

  const stop = watch(
    [open, () => item.value?.id],
    ([isOpen]) => {
      if (!isOpen) {
        framing.question.value?.answer(null)
        return
      }
      framing.forgetRefit()
      loaded.value = item.value
      draft.value = draftOf(item.value)
      error.value = ''
      if (item.value) {
        void loadCurrent(item.value.id)
        void loadUsage(item.value.id)
      }
      void loadSizes()
    },
    { immediate: true },
  )
  onUnmounted(stop)

  function setFocus(focus: MediaRect | null): void {
    draft.value = { ...draft.value, focus }
  }

  function setCrop(key: string, rect: MediaRect | null): void {
    const others = Object.fromEntries(Object.entries(draft.value.crops).filter(([k]) => k !== key))
    draft.value = { ...draft.value, crops: rect ? { ...others, [key]: rect } : others }
  }

  async function save(): Promise<{ item: MediaItem; written: boolean } | null> {
    const base = current.value
    if (!base || busy.value) return null
    error.value = ''
    const outcome = await framing.save({ base, draft: draft.value, width: width.value, height: height.value })
    if (outcome.kind === 'failed') {
      loaded.value = outcome.base
      draft.value = outcome.draft
      return null
    }
    loaded.value = outcome.item
    draft.value = draftOf(outcome.item)
    void notifyMediaFramed(outcome.item)
    return outcome
  }

  return {
    question: framing.question,
    current,
    draft,
    dirty,
    busy,
    error,
    errorTone,
    usage,
    width,
    height,
    measureFailed,
    ratios,
    usages,
    sizes,
    misses,
    setFocus,
    setCrop,
    save,
  }
}
