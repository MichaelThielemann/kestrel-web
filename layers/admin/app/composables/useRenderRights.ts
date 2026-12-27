import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import type { RenderRights } from '../utils/delivery-lamp'
import { collectionTypeLabel } from '../utils/referrer-label'
import { textNameIn, type RepairStep } from '../utils/render-failure'

/** What the signed-in person may do about a failed render of `record`; a record without an id cannot be rendered again. */
export function useRenderRights(
  record: () => { collection?: string; id?: string; step: RepairStep },
): ComputedRef<RenderRights> {
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { blocks } = useBlocks()
  const { lang, t } = useT()
  return computed(() => {
    const { collection, id, step } = record()
    return {
      publishAll: capabilities.has('publishAllPages'),
      retry:
        collection !== undefined &&
        id !== undefined &&
        id !== 'new' &&
        capabilities.hasVerb(collection, 'rerender') &&
        capabilities.hasVerb(collection, 'publishStatus'),
      log: capabilities.has('eventsDeliveryStatus'),
      step,
      textName: textNameIn(
        t,
        lang.value,
        schema.value?.collections.find((entry) => entry.name === collection)?.fields,
        blocks.value,
      ),
      collectionLabel: (name) =>
        collectionTypeLabel(
          schema.value?.collections.find((entry) => entry.name === name),
          name,
          lang.value,
        ),
    }
  })
}
