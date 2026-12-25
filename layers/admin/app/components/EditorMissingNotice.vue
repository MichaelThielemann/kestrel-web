<script setup lang="ts">
import { useMissingReferences, type MissingPlace } from '../composables/useMissingReferences'
import { useEditorFormContext } from '../utils/editor-form-context'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const emit = defineEmits<{ jump: [place: MissingPlace] }>()

const { t, lang } = useT()
const places = useMissingReferences(useEditorFormContext())
const lead = computed(() => t(`editor.missing.lead_${pluralRule(lang.value, places.value.length)}`, { count: places.value.length }))
</script>

<template>
  <KestrelEditorPlacesNotice :places="places" :open="places.length" :lead="lead" :fix="t('editor.missing.fix')" :cleared="t('editor.missing.cleared')" @jump="emit('jump', $event)" />
</template>
