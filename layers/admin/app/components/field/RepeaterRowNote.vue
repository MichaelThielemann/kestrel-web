<script setup lang="ts">
import { provide, useId } from 'vue'
import { fieldNoteKey } from '../../utils/row-notes'
import type { RowNote } from '../../utils/row-notes'

const props = defineProps<{ notes?: readonly RowNote[] }>()

const id = useId()
provide(fieldNoteKey, (fieldKey) => {
  const own = (props.notes ?? []).filter((note) => note.field === fieldKey)
  const warning = own.find((note) => note.tone === undefined)
  const corrected = own.filter((note) => note.tone === 'info').map((note) => note.text)
  return {
    ...(warning ? { warning: { ...warning, id } } : {}),
    ...(corrected.length ? { corrected: corrected.join(' ') } : {}),
  }
})
</script>

<template>
  <slot />
</template>
