import { computed } from 'vue'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'

/** The collections the rail links to: shown in the navigation, placed in the rail and listable by the caller. */
export function useRailCollections() {
  const capabilities = useCapabilities()
  const { collections } = useCollections()
  return computed(() =>
    collections.value.filter(
      (c) => c.nav !== false && c.placement === 'rail' && capabilities.hasVerb(c.name, 'listAll'),
    ),
  )
}
