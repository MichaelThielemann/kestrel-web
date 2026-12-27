<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiNumberInput from '../ui/NumberInput.vue'
import UiTextInput from '../ui/TextInput.vue'
import { fieldConstraints } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { useNumberField } from '#kestrel-admin/composables/useNumberField'
import { writeNumberText } from '../../utils/number-text'

const props = defineProps<FieldComponentProps>()
const model = defineModel<number | null>()
const c = computed(() => fieldConstraints(props.field))

const unit = computed(() => {
  const field = props.field
  return fieldIs(field, 'number') ? field.options?.unit : undefined
})
const viewOnly = useViewOnly()
const { t, lang } = useT()
const range = computed(() => {
  const { min, max } = c.value
  if (viewOnly.value) return undefined
  const written = (value: number) => writeNumberText(value, lang.value)
  if (min != null && max != null) return t('field.number.range', { min: written(min), max: written(max) })
  if (min != null) return t('field.number.rangeFrom', { min: written(min) })
  if (max != null) return t('field.number.rangeUpTo', { max: written(max) })
  return undefined
})
const shown = computed(() => [writeNumberText(model.value, lang.value), unit.value].filter(Boolean).join(' '))

const {
  error: shownError,
  note,
  rejected,
  onReading,
} = useNumberField({
  fieldKey: () => props.fieldKey,
  label: () => props.name,
  value: () => model.value,
  error: () => props.error,
})
</script>

<template>
  <UiField
    :id="id"
    :label="name"
    :hint="hint"
    :error="shownError"
    :note="viewOnly ? undefined : note"
    :warning="gap"
    :required="c.required"
    :counter="range"
  >
    <template #default="f">
      <UiTextInput v-if="viewOnly" :model-value="shown" readonly v-bind="f" />
      <UiNumberInput
        v-else
        v-model="model"
        :min="c.min"
        :max="c.max"
        :step="c.step"
        :suffix="unit"
        :stepper="c.min != null || c.max != null"
        :label="name"
        :disabled="disabled"
        v-bind="f"
        :rejected="rejected"
        @reading="onReading"
      />
    </template>
  </UiField>
</template>
