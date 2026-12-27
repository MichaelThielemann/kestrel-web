<script setup lang="ts">
import { computed } from 'vue'
import UiFieldset from '../ui/Fieldset.vue'
import UiButtonGroup from '../ui/ButtonGroup.vue'
import UiTextInput from '../ui/TextInput.vue'
import { nextBooleanValue } from '../../utils/boolean-field'
import type { FieldComponentProps } from '../../utils/field-component'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<boolean>()

const { t } = useT()
const boolOptions = computed(() => [
  { label: t('field.boolean.no'), value: 'false' },
  { label: t('field.boolean.yes'), value: 'true' },
])

const proxy = computed<string | string[] | null>({
  get: () => (model.value === true ? 'true' : model.value === false ? 'false' : null),
  set: (v) => {
    model.value = nextBooleanValue(model.value, v)
  },
})
const required = computed(() => !!props.field.required)
const viewOnly = useViewOnly()
const shown = computed(() =>
  model.value === true ? t('field.boolean.yes') : model.value === false ? t('field.boolean.no') : '',
)
</script>

<template>
  <UiFieldset :id="id" :label="name" :hint="hint" :error="error" :warning="gap" :required="required">
    <template #default="f">
      <UiTextInput v-if="viewOnly" :model-value="shown" readonly :aria-label="name" v-bind="f" />
      <UiButtonGroup v-else v-model="proxy" block :options="boolOptions" :disabled="disabled" v-bind="f" />
    </template>
  </UiFieldset>
</template>
