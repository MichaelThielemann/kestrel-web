import { inject, useId } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { pictureJudgeKey } from '../utils/picture-size'

/** The id under which a tile or row finds the sentence about its too small picture, `undefined` while it has none. */
export function useTooSmallId(): (file: MediaItem) => string | undefined {
  const judge = inject(pictureJudgeKey, null)
  const base = useId()
  return (file) => (judge?.note(file) ? `${base}-small-${file.id}` : undefined)
}
