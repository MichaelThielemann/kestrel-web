<script setup lang="ts">
import { computed, type Component } from 'vue'
import { fieldComponentFor } from '../../utils/field-components/builtin'
import { resolveLocalized } from '../../utils/localized'
import { humanizeFieldName } from '../../utils/humanize'
import FieldUnsupported from './Unsupported.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<FieldComponentProps>()
const model = defineModel<unknown>()
const emit = defineEmits<{ 'update:zone': [zone: string | null] }>()
const { t, lang } = useT()

const registered = computed(() => fieldComponentFor(props.field.type))
const storage = computed(() => (props.field.storageType ? fieldComponentFor(props.field.storageType) : undefined))
const component = computed(() => registered.value ?? storage.value ?? (FieldUnsupported as Component))
const fallback = computed(() => registered.value === undefined && storage.value !== undefined)

const label = computed(() => resolveLocalized(props.field.label, lang.value) ?? humanizeFieldName(props.name))
const hint = computed(() => resolveLocalized(props.field.hint, lang.value) || undefined)
</script>

<template>
  <component
    :is="component"
    :id="id"
    v-model="model"
    :field="field"
    :name="label"
    :field-key="name"
    :hint="hint"
    :locale="locale"
    :error="error"
    :row-errors="rowErrors"
    :disabled="disabled"
    :zone="zone"
    @update:zone="emit('update:zone', $event)"
  />
  <p v-if="fallback" class="field-fallback-note" role="note">
    {{ t('field.customType.unregistered', { type: field.type }) }}
  </p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-fallback-note {
    margin-block-start: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text-secondary);
  }
}
</style>
