<script setup lang="ts">
import { computed, ref } from 'vue'
import UiField from '../ui/Field.vue'
import UiTimeInput from '../ui/TimeInput.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { timeProblem } from '../../utils/date-problem'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const { t } = useT()
const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()
const viewOnly = useViewOnly()

const required = computed(() => !!props.field.required)
const step = computed(() => {
  const field = props.field
  const value = fieldIs(field, 'time') ? field.options?.step : undefined
  return typeof value === 'number' ? value : undefined
})

const typedInvalid = ref(false)
const rejected = ref<string | null>(null)
const holdInput = useHeldInput<string>(
  () => props.fieldKey,
  () => props.name,
  () => timeProblem(rejected.value ?? '', t).message,
  {
    value: () => model.value,
    read: () =>
      typedInvalid.value && rejected.value !== null ? { draft: rejected.value, text: rejected.value } : null,
    restore: (typed) => {
      rejected.value = typed
      typedInvalid.value = true
    },
    reset: () => {
      rejected.value = null
      typedInvalid.value = false
    },
  },
)
function onRejected(typed: string) {
  rejected.value = typed
  if (typedInvalid.value) holdInput(true)
}
function onInvalid(invalid: boolean) {
  typedInvalid.value = invalid
  holdInput(invalid)
}
const shownError = computed(() => (typedInvalid.value ? null : props.error))
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="shownError" :warning="gap" :required="required">
    <template #default="f">
      <UiTimeInput
        v-model="model"
        :step="step"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        :toggle-label="t('field.time.showTimes', { name })"
        v-bind="f"
        :rejected="rejected"
        @rejected="onRejected"
        @invalid="onInvalid"
      />
    </template>
  </UiField>
</template>
