<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { factText, type SelectionAction, type SelectionFacts } from '../utils/selection-facts'

const props = withDefaults(
  defineProps<{
    facts?: SelectionFacts | null
    action: SelectionAction
    label: string
    count: number
    notes?: readonly string[]
  }>(),
  { facts: null, notes: () => [] },
)
const { t, lang } = useT()

const said = computed(() => {
  const { facts, action, label, count, notes } = props
  return facts === null
    ? { lines: notes, details: [] }
    : factText(t, lang.value, { action, label, facts, count, notes })
})
</script>

<template>
  <KestrelUiFactsBox class="selection-facts" :lines="said.lines" :details="said.details" />
</template>
