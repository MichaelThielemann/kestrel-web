import { computed, shallowRef, watch } from 'vue'
import type { DisplayText } from '../utils/display-text'
import type { FieldNotice } from '../utils/uploaded-entries'

/** The notes under a media field about uploaded and picked files it does not hold; each stands until the field holds every file it speaks of. `held` gives the ids the field holds, `left` what an upload had to say while the field was not shown. */
export function useFieldNotices(held: () => readonly string[], left: FieldNotice | null) {
  const upload = shallowRef(left)
  const pick = shallowRef<FieldNotice | null>(null)
  watch(
    held,
    (ids) => {
      for (const note of [upload, pick]) if (note.value?.files.every((id) => ids.includes(id))) note.value = null
    },
    { immediate: true },
  )
  const text = computed<DisplayText | null>(() => {
    const ids = held()
    const said = [upload.value, pick.value].flatMap((note) =>
      note ? [note.text(note.files.filter((id) => !ids.includes(id)).length)] : [],
    )
    if (said.length < 2) return said[0] ?? null
    return { message: said.join(' '), blocks: said.map((message) => ({ message })) }
  })
  function clear() {
    upload.value = null
    pick.value = null
  }
  return { upload, pick, text, clear }
}
