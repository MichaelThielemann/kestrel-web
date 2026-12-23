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
  if (min != null && max != null) return t('field.number.range', { min, max })
  if (min != null) return t('field.number.rangeFrom', { min })
  if (max != null) return t('field.number.rangeUpTo', { max })
  return undefined
})
const shown = computed(() => (model.value == null ? '' : [new Intl.NumberFormat(lang.value, { useGrouping: false, maximumFractionDigits: 20 }).format(model.value), unit.value].filter(Boolean).join(' ')))
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="error" :warning="gap" :required="c.required" :counter="range">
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
      />
    </template>
  </UiField>
</template>
