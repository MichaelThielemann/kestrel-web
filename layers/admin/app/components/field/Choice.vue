<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiFieldset from '../ui/Fieldset.vue'
import UiSelect from '../ui/Select.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiValueChips from '../ui/ValueChips.vue'
import UiButtonGroup from '../ui/ButtonGroup.vue'
import UiCheckboxGroup from '../ui/CheckboxGroup.vue'
import { resolveLocalized } from '../../utils/localized'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | string[] | null>()

const { lang } = useT()

const cfg = computed(() => {
  const field = props.field
  if (!fieldIs(field, 'choice')) return { choices: [] as { label: string; value: string }[], multiple: false, buttons: false }
  const o = field.options
  return {
    choices: o.choices.map((c) => ({ ...c, label: resolveLocalized(c.label, lang.value) ?? c.value })),
    multiple: !!o.multiple,
    buttons: o.display === 'buttons',
  }
})
const required = computed(() => !!props.field.required)
const viewOnly = useViewOnly()
const selectedLabels = computed(() => {
  const chosen = Array.isArray(model.value) ? model.value : typeof model.value === 'string' && model.value ? [model.value] : []
  return chosen.map((value) => cfg.value.choices.find((c) => c.value === value)?.label ?? value)
})

const single = computed<string | null>({
  get: () => (typeof model.value === 'string' ? model.value : ''),
  set: (v) => { model.value = v ? v : null },
})

const singleOptions = computed(() =>
  required.value ? cfg.value.choices : [{ label: '—', value: '' }, ...cfg.value.choices],
)
const multi = computed<string[]>({
  get: () => (Array.isArray(model.value) ? model.value : []),
  set: (v) => { model.value = v },
})
</script>

<template>
  <UiField v-if="viewOnly && !cfg.multiple && !cfg.buttons" :id="id" :label="name" :hint="hint" :error="error">
    <template #default="f">
      <UiTextInput :model-value="selectedLabels[0] ?? ''" readonly v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else-if="viewOnly" :id="id" :label="name" :hint="hint" :error="error">
    <UiValueChips :labels="selectedLabels" />
  </UiFieldset>
  <UiField v-else-if="!cfg.multiple && !cfg.buttons" :id="id" :label="name" :hint="hint" :error="error" :required="required">
    <template #default="f">
      <UiSelect v-model="single" :options="singleOptions" :disabled="disabled" v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else :id="id" :label="name" :hint="hint" :error="error" :required="required">
    <template #default="f">
      <UiButtonGroup
        v-if="cfg.buttons"
        v-model="model"
        :options="cfg.choices"
        :multiple="cfg.multiple"
        :disabled="disabled"
        v-bind="f"
      />
      <UiCheckboxGroup
        v-else
        v-model="multi"
        :options="cfg.choices"
        :disabled="disabled"
        v-bind="f"
      />
    </template>
  </UiFieldset>
</template>
