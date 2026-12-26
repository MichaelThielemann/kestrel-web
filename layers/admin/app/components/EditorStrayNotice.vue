<script setup lang="ts">
import { computed } from 'vue'
import { useEditorFormContext } from '../utils/editor-form-context'
import { fieldLabel } from '../utils/field-label'
import { pluralRule } from '../utils/validation-text'
import { strayPlaces } from '../utils/stray-note'
import { useT } from '#kestrel-admin/composables/useT'

const emit = defineEmits<{ jump: [pointer: string] }>()

const { t, lang } = useT()
const form = useEditorFormContext()

const strays = computed(() => form.strays?.value ?? [])
const placed = computed(() => strayPlaces(t, lang.value, strays.value, form.values, form.placeSchema?.() ?? { fields: form.fields.value, blocks: [] })
  .map((entry) => ({ key: entry.holder, gone: entry.gone, carrier: entry.holder.split('/')[1] ?? '', where: entry.place, text: entry.gone ? undefined : `: ${entry.items}` })))
const types = computed(() => placed.value.filter(({ gone }) => gone))
const typesBlock = computed(() => form.writtenKeys?.value.includes(form.blocksField.value) !== false)
const typesLead = computed(() => t(typesBlock.value ? `stray.type.lead.edited_${pluralRule(lang.value, types.value.length)}` : `stray.type.lead.stored_${pluralRule(lang.value, types.value.length)}`))
const values = computed(() => placed.value.filter(({ gone }) => !gone))

const carriers = computed(() => [...new Set(values.value.map(({ carrier }) => carrier))])
const next = computed(() => carriers.value.some((carrier) => form.writtenKeys?.value.includes(carrier) !== false))
const after = computed(() => new Intl.ListFormat(lang.value, { type: 'disjunction' }).format(carriers.value.map((carrier) => (carrier === form.blocksField.value ? t('stray.after.blocks') : t('stray.after.field', { field: fieldLabel(t, lang.value, carrier, form.fields.value[carrier]) })))))
const lead = computed(() => t(next.value ? 'stray.lead.edited' : 'stray.lead.stored', { after: after.value }))
</script>

<template>
  <KestrelEditorPlacesNotice :places="types" :open="types.length" :blocking="types.length > 0 && typesBlock" :lead="typesLead" :fix="t('stray.type.fix')" :cleared="t('stray.type.cleared')" @jump="emit('jump', $event.key)" />
  <KestrelEditorPlacesNotice :places="values" :open="values.length" :lead="lead" :fix="t('stray.fix')" :cleared="t('stray.cleared')" @jump="emit('jump', $event.key)" />
</template>
