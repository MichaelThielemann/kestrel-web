<script setup lang="ts">
import type { LimitPlace } from '../composables/useEditFormValidation'
import { hiddenFix } from '../utils/notice-place'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  places: readonly LimitPlace[]
  blocked: boolean
  namedInRefusal: readonly string[]
}>()
const emit = defineEmits<{ jump: [place: LimitPlace] }>()

const { t, lang } = useT()

const own = computed(() => props.places.filter(({ place }) => !props.namedInRefusal.includes(place)))
const blocking = computed(() => (props.blocked ? own.value.filter((place) => place.blocking) : []))
const shown = computed(() => (blocking.value.length > 0 ? blocking.value : own.value))
const rule = computed(() => pluralRule(lang.value, shown.value.length))
const fields = computed(() => {
  const names = [...new Set(shown.value.map((place) => place.fieldLabel))].map((name) => t('editor.limit.fieldName', { name }))
  return new Intl.ListFormat(lang.value, { type: 'conjunction' }).format(names)
})
const lead = computed(() => t(`editor.limit.${blocking.value.length > 0 ? 'blocked' : 'saveable'}_${rule.value}`, { count: shown.value.length, fields: fields.value }))
const fix = computed(() => {
  const kinds = new Set(shown.value.map((place) => place.kind))
  const change = kinds.size > 1 ? t('editor.limit.fix.mixed') : t(`editor.limit.fix.${kinds.has('type') ? 'type' : 'limit'}_${rule.value}`)
  return [change, hiddenFix(t, lang.value, shown.value)].filter(Boolean).join(' ')
})
</script>

<template>
  <KestrelEditorPlacesNotice :places="shown" :open="places.length" :lead="lead" :fix="fix" :cleared="t('editor.limit.cleared')" @jump="emit('jump', $event)" />
</template>
