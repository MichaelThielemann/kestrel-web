<script setup lang="ts">
import { provide, useId } from 'vue'
import { fieldNoteKey } from '../../utils/row-notes'
import type { RowNote } from '../../utils/row-notes'

const props = defineProps<{ note?: RowNote }>()

const id = useId()
provide(fieldNoteKey, (fieldKey) => (props.note && fieldKey === props.note.field ? { ...props.note, id } : undefined))
</script>

<template>
  <slot />
</template>
