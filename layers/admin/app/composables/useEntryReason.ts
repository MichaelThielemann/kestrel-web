import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { EachItemResult } from '../actions/types'
import { resultReason } from '../utils/bulk-result'
import { withMessage, type DisplayText } from '../utils/display-text'
import { answeredPlaces } from '../utils/gap-notice'
import { gapGroups } from '../utils/gap-places'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'

/** Why an entry of a run failed, see `resultReason`; one with empty required fields names their places. */
export function useEntryReason(
  collection: () => AdminCollection | undefined,
): (item: EachItemResult<unknown>, locale?: string) => DisplayText {
  const { t, lang } = useT()
  const { blocks } = useBlocks()

  return (item, locale) => {
    const reason = resultReason(t, item)
    if (item.details?.reason !== 'incomplete') return reason
    const { gaps } = boundaryCast<{ gaps?: unknown }>(item.details, 'json')
    const fields = collection()?.fields ?? {}
    const places = answeredPlaces(
      gaps,
      Object.keys(fields),
      null,
      { fields, blocks: blocks.value },
      lang.value,
      t,
      locale,
    )
    if (!places) return reason
    const count = gapGroups(gaps).reduce((sum, group) => sum + group.total, 0)
    return withMessage(reason, () => t(count === 1 ? 'gaps.empty_one' : 'gaps.empty', { places }))
  }
}
