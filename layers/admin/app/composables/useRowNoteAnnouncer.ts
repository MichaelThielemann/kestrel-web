import { onUnmounted, watch } from 'vue'
import type { RowNote } from '../utils/row-notes'

const ANNOUNCE_DELAY_MS = 800

/** Says the notes that are new since the last announcement through `say`, once per burst of changes. */
export function useRowNoteAnnouncer(notes: () => Record<number, RowNote>, say: (message: string) => void): void {
  let spoken = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const stop = watch(notes, (current) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const texts = [...new Set(Object.values(current).map((note) => note.text))]
      const fresh = texts.filter((text) => !spoken.has(text))
      spoken = new Set(texts)
      if (fresh.length > 0) say(fresh.join(' '))
    }, ANNOUNCE_DELAY_MS)
  })

  onUnmounted(() => {
    stop()
    clearTimeout(timer)
    timer = undefined
  })
}
