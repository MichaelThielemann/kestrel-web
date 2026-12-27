import { shallowRef, type ShallowRef } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import type { ActionDeps } from '../actions/types'

/** A question of a save of a file: `answer` takes what to store as set here, `null` goes on editing. */
export type MediaQuestion<Q> = Q & { id: number; answer: (mine: readonly string[] | null) => void }

/**
 * The questions a save of a file puts to the person editing, one after the other. Once `isLeft` says that the view is
 * gone, nothing is asked any more.
 */
export function useMediaQuestions<Q extends object>(isLeft: () => boolean) {
  const question = shallowRef(null) as ShallowRef<MediaQuestion<Q> | null>
  const waiting: MediaQuestion<Q>[] = []
  let asked = 0

  function ask(content: Q): Promise<readonly string[] | null> {
    if (isLeft()) return Promise.resolve(null)
    return new Promise((resolve) => {
      const next: MediaQuestion<Q> = {
        ...content,
        id: ++asked,
        answer: (mine) => {
          if (question.value === next) question.value = waiting.shift() ?? null
          resolve(mine)
        },
      }
      if (question.value === null) question.value = next
      else waiting.push(next)
    })
  }

  function dismissAll(): void {
    while (question.value) question.value.answer(null)
  }

  return { question, ask, dismissAll }
}

/** The file as stored, `null` where the server says it is gone. */
export async function readStoredMedia(
  { api, capabilities }: ActionDeps,
  id: string,
  query?: Record<string, string>,
): Promise<MediaItem | null> {
  try {
    return await api<MediaItem>(capabilities.route('getMedia', { id }), ...(query ? [{ query }] : []))
  } catch (e) {
    const err = toApiError(e)
    if (err.code === 'NOT_FOUND' && err.reached) return null
    throw e
  }
}
