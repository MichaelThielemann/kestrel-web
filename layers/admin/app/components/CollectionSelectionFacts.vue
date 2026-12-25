<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { factLines, type SelectionAction, type SelectionFacts } from '../utils/selection-facts'

const props = withDefaults(defineProps<{ facts?: SelectionFacts | null, action: SelectionAction, count: number, single?: boolean, notes?: readonly string[] }>(), { facts: null, single: false, notes: () => [] })
const { t, lang } = useT()

const lines = computed(() => {
  const { facts, action, count, single, notes } = props
  return facts === null ? notes : factLines(t, lang.value, { action, facts, count, single, notes })
})
</script>

<template>
  <KestrelUiAlert v-if="lines.length" variant="info" live="off" class="selection-facts">
    <p v-for="line in lines" :key="line" class="selection-facts__line">{{ line }}</p>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.selection-facts__line {
  margin: 0;

  & + & { margin-block-start: var(--k-space-4); }
}
</style>
