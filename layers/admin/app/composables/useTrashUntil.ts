import { computed, type ComputedRef } from 'vue'
import { useAdminFormat } from './useAdminFormat'
import { useSchema } from './useSchema'
import { useT } from './useT'

const DAY_MS = 86_400_000

/** When something deleted now leaves the trash for good, as a sentence; `null` where the site keeps no such trash. `several` words it for more than one. */
export function useTrashUntil(
  kind: 'entries' | 'files',
  several: () => boolean = () => false,
): ComputedRef<string | null> {
  const { schema } = useSchema()
  const { t } = useT()
  const { formatDate } = useAdminFormat()
  return computed(() => {
    const days = schema.value?.trashRetention?.[kind]
    return days === undefined
      ? null
      : t(several() ? 'list.trashUntilPlural' : 'list.trashUntil', { date: formatDate(Date.now() + days * DAY_MS) })
  })
}
