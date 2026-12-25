import { computed, ref, type Ref, type WritableComputedRef } from 'vue'

/**
 * Tree or flat list, and the working copy filter. The filter shows the flat list without changing the chosen
 * view; choosing the tree releases it.
 */
export function useListView(hasTree: Ref<boolean>): {
  view: WritableComputedRef<string>
  copiesOnly: Ref<boolean>
} {
  const chosen = ref<string>(hasTree.value ? 'tree' : 'list')
  const copiesOnly = ref(false)
  const view = computed({
    get: () => (copiesOnly.value ? 'list' : chosen.value),
    set: (next: string) => {
      if (copiesOnly.value && next !== 'tree') return
      copiesOnly.value = false
      chosen.value = next
    },
  })
  return { view, copiesOnly }
}
