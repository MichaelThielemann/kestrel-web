import { reactive } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { loadImageSize } from '../utils/media-src'
import {
  endingSize,
  neededFor,
  pictureSizeText,
  shownSize,
  type PictureJudge,
  type PictureSize,
  type ShowingSize,
} from '../utils/picture-size'
import { useT } from '#kestrel-admin/composables/useT'

const PARALLEL_LOADS = 3
let loading = 0
const waiting: (() => void)[] = []

async function loadLimited(src: string): ReturnType<typeof loadImageSize> {
  if (loading >= PARALLEL_LOADS) await new Promise<void>((resolve) => waiting.push(resolve))
  else loading++
  try {
    return await loadImageSize(src)
  } finally {
    const next = waiting.shift()
    if (next) next()
    else loading--
  }
}

/** Judges pictures against the sizes `sizes` answers, measuring in the browser where the server has no displayed size yet. */
export function usePictureJudge(sizes: () => readonly ShowingSize[] | null, inBlock: () => boolean): PictureJudge {
  const { t } = useT()
  const measured = reactive(new Map<string, PictureSize | null>())
  const measuring = new Set<string>()

  function measure(src: string): void {
    if (!import.meta.client || measuring.has(src)) return
    measuring.add(src)
    void loadLimited(src).then((size) => {
      measured.set(src, size)
    })
  }

  function see(items: readonly (MediaItem | null)[]): void {
    const wanted = sizes()
    for (const item of items) {
      if (!item) continue
      const shown = wanted ? shownSize(item, wanted) : null
      if (shown?.state === 'measure') measure(shown.src)
    }
  }

  function note(item: MediaItem | null): string | undefined {
    const wanted = sizes()
    if (!wanted || !item) return undefined
    const shown = shownSize(item, wanted)
    const size = shown.state === 'known' ? shown : shown.state === 'measure' ? measured.get(shown.src) : null
    const need = size ? neededFor(size, wanted) : null
    return size && need ? pictureSizeText(t, size, need, endingSize(size, wanted, need), inBlock()) : undefined
  }

  return { see, note }
}
