<script setup lang="ts">
import type { LimitPlace } from '../composables/useEditFormValidation'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  places: readonly LimitPlace[]
  blocked: boolean
}>()
const emit = defineEmits<{ jump: [place: LimitPlace] }>()

const { t, lang } = useT()

const shown = computed(() => (props.blocked ? props.places.filter((place) => place.blocking) : props.places))
const lead = computed(() => t(`editor.limit.${props.blocked ? 'blocked' : 'saveable'}_${pluralRule(lang.value, shown.value.length)}`, { count: shown.value.length }))
</script>

<template>
  <KestrelEditorPlacesNotice :places="shown" :open="places.length" :lead="lead" :cleared="t('editor.limit.cleared')" @jump="emit('jump', $event)" />
</template>
