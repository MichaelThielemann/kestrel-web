import type { FramingRefit } from '@michaelthielemann/kestrel-images-default/refit'
import type { ActionDeps } from '../actions/types'

/** One line per kind of change a replaced original made to crops, naming their ratios. */
export function refitLines(t: ActionDeps['t'], refit: Partial<FramingRefit> | undefined): string[] {
  return (['limited', 'removed'] as const).flatMap((kind) => {
    const keys = refit?.[kind] ?? []
    if (keys.length === 0) return []
    const word = kind === 'limited' ? 'refitLimited' : 'refitRemoved'
    return [t(`mediaReplace.${word}_${keys.length === 1 ? 'one' : 'other'}`, { keys: keys.join(', ') })]
  })
}
