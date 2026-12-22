<script setup lang="ts">
import { provide, useId } from 'vue'
import RedirectNote from '../RedirectNote.vue'
import { fieldNoteIdsKey } from '../../utils/row-notes'
import type { RowNote } from '../../utils/row-notes'

const props = defineProps<{ note?: RowNote }>()

const id = useId()
provide(fieldNoteIdsKey, (fieldKey) => (props.note && fieldKey === props.note.field ? id : undefined))
</script>

<template>
  <slot />
  <RedirectNote v-if="note" :id="id" :text="note.text" />
</template>
