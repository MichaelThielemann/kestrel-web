<script setup lang="ts">
import type { LimitPlace } from '../composables/useLimitPlaces'
import { fixApart } from '../utils/media-type-text'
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
const inside = computed(() => shown.value.filter(({ blockId, way }) => blockId !== undefined || way.length > 1))
const fields = computed(() => {
  const names = [...new Set(inside.value.map((place) => place.fieldLabel))].map((name) => t('editor.limit.fieldName', { name }))
  return new Intl.ListFormat(lang.value, { type: 'conjunction' }).format(names)
})
const sentence = computed(() => {
  if (blocking.value.length > 0) return 'blocked'
  if (inside.value.length === 0) return 'saveable'
  return inside.value.length === shown.value.length ? 'saveableInside' : 'saveableMixed'
})
const lead = computed(() => t(`editor.limit.${sentence.value}_${rule.value}`, { count: shown.value.length, fields: fields.value }))
const fix = computed(() => {
  const shared = fixApart(t, shown.value.map(({ message }) => ({ cause: message }))).fix
  const kinds = new Set(shown.value.map((place) => place.kind))
  const change = shared ?? t(`editor.limit.fix.${kinds.has('length') || kinds.has('bound') ? 'bound' : kinds.has('type') ? 'mixed' : 'limit'}`)
  return [change, hiddenFix(t, lang.value, shown.value)].filter(Boolean).join(' ')
})
</script>

<template>
  <KestrelEditorPlacesNotice :places="shown" :open="places.length" :blocking="blocking.length > 0" :lead="lead" :fix="fix" :cleared="t('editor.limit.cleared')" @jump="emit('jump', $event)" />
</template>
