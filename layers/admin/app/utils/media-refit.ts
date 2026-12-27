import type { FramingRefit } from '@michaelthielemann/kestrel-images-default/refit'
import type { ActionDeps } from '../actions/types'

/** One line per kind of change a replaced original made to crops, naming their ratios; `scope` `mediaCrop.conflict` words them as the reader's own crops. */
export function refitLines(
  t: ActionDeps['t'],
  refit: Partial<FramingRefit> | undefined,
  scope: 'mediaReplace' | 'mediaCrop.conflict' = 'mediaReplace',
): string[] {
  return (['limited', 'removed'] as const).flatMap((kind) => {
    const keys = refit?.[kind] ?? []
    if (keys.length === 0) return []
    const word = kind === 'limited' ? 'refitLimited' : 'refitRemoved'
    const key =
      scope === 'mediaReplace'
        ? `mediaReplace.${word}_${keys.length === 1 ? 'one' : 'other'}`
        : `mediaCrop.conflict.${word}_${keys.length === 1 ? 'one' : 'other'}`
    return [t(key, { keys: keys.join(', ') })]
  })
}
