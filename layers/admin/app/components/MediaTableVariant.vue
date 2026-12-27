<script setup lang="ts">
import { computed } from 'vue'
import { useVariantChipText } from '#kestrel-admin/composables/useVariantChipText'

const props = defineProps<{ state: 'pending' | 'failed'; stalled?: boolean; done?: number; total?: number }>()
const { fullText } = useVariantChipText(() => props)
const note = computed(() => (props.state === 'failed' || props.stalled ? fullText.value : null))
</script>

<template>
  <span class="media-table__variant">
    <KestrelMediaVariantChip v-bind="props" class="media-table__variant-chip" />
    <span v-if="note" class="media-table__variant-note" aria-hidden="true">{{ note }}</span>
  </span>
</template>

<style lang="scss" scoped>
.media-table__variant {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-4);
}
.media-table__variant-chip {
  margin-block-start: var(--k-space-4);
}
.media-table__variant-note {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
  overflow-wrap: anywhere;
}
</style>
