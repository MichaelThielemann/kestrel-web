<script setup lang="ts">
import { useMissingReferences, type MissingPlace } from '../composables/useMissingReferences'
import { useEditorFormContext } from '../utils/editor-form-context'
import { hiddenFix } from '../utils/notice-place'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const emit = defineEmits<{ jump: [place: MissingPlace] }>()

const { t, lang } = useT()
const places = useMissingReferences(useEditorFormContext())
const refused = computed(() => places.value.filter((place) => place.blocking))
const shown = computed(() => (refused.value.length > 0 ? refused.value : places.value))
const kind = computed(() => {
  const kinds = new Set(shown.value.map((place) => place.kind))
  return kinds.size === 1 ? [...kinds][0] : 'any'
})
const lead = computed(() => t(`editor.missing.${refused.value.length > 0 ? 'refused' : 'lead'}_${pluralRule(lang.value, shown.value.length)}`, { count: shown.value.length, target: t(`editor.missing.target.${kind.value}`) }))
const fix = computed(() => [t(`editor.missing.fix.${kind.value}`), hiddenFix(t, lang.value, shown.value)].filter(Boolean).join(' '))
</script>

<template>
  <KestrelEditorPlacesNotice :places="shown" :open="places.length" :lead="lead" :fix="fix" :cleared="t('editor.missing.cleared')" @jump="emit('jump', $event)" />
</template>
