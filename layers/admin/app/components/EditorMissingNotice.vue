<script setup lang="ts">
import { useMissingReferences, type MissingPlace } from '../composables/useMissingReferences'
import { useEditorFormContext } from '../utils/editor-form-context'
import { hiddenFix, missingKind } from '../utils/notice-place'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ namedInRefusal: readonly string[] }>()
const emit = defineEmits<{ jump: [place: MissingPlace] }>()

const { t, lang } = useT()
const places = useMissingReferences(useEditorFormContext())
const own = computed(() => places.value.filter(({ where }) => !props.namedInRefusal.includes(where)))
const refused = computed(() => own.value.filter((place) => place.blocking))
const shown = computed(() => (refused.value.length > 0 ? refused.value : own.value))
const kind = computed(() => missingKind(shown.value.map((place) => place.kind)))
const lead = computed(() => t(`editor.missing.${refused.value.length > 0 ? 'refused' : 'lead'}_${pluralRule(lang.value, shown.value.length)}`, { count: shown.value.length, target: t(`editor.missing.target.${kind.value}`) }))
const fix = computed(() => [t(`editor.missing.fix.${kind.value}`), hiddenFix(t, lang.value, shown.value)].filter(Boolean).join(' '))
</script>

<template>
  <KestrelEditorPlacesNotice :places="shown" :open="places.length" :lead="lead" :fix="fix" :cleared="t('editor.missing.cleared')" @jump="emit('jump', $event)" />
</template>
