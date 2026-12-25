<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { factText, type SelectionAction, type SelectionFacts } from '../utils/selection-facts'

const props = withDefaults(defineProps<{ facts?: SelectionFacts | null, action: SelectionAction, label: string, count: number, notes?: readonly string[] }>(), { facts: null, notes: () => [] })
const { t, lang } = useT()

const said = computed(() => {
  const { facts, action, label, count, notes } = props
  return facts === null ? { lines: notes, details: [] } : factText(t, lang.value, { action, label, facts, count, notes })
})
</script>

<template>
  <KestrelUiAlert v-if="said.lines.length" variant="info" live="off" class="selection-facts">
    <KestrelUiInfoToggle v-if="said.details.length" :label="t('list.factsMore')">
      <template #head><p v-for="line in said.lines" :key="line" class="selection-facts__line">{{ line }}</p></template>
      <p v-for="detail in said.details" :key="detail" class="selection-facts__line">{{ detail }}</p>
    </KestrelUiInfoToggle>
    <template v-else><p v-for="line in said.lines" :key="line" class="selection-facts__line">{{ line }}</p></template>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.selection-facts :deep(.ui-info-toggle__head) { margin-block: calc(-1 * var(--k-space-2)); }

.selection-facts__line {
  margin: 0;

  & + & { margin-block-start: var(--k-space-4); }
}
</style>
