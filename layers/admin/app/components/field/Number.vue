<script setup lang="ts">
import { computed, ref } from 'vue'
import UiField from '../ui/Field.vue'
import UiNumberInput from '../ui/NumberInput.vue'
import UiTextInput from '../ui/TextInput.vue'
import { fieldConstraints } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { useNumberReading, type NumberInputReading } from '#kestrel-admin/composables/useNumberReading'
import { readNumberText, writeNumberText, type NumberProblem } from '../../utils/number-text'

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

const reading = useNumberReading()
const rejected = ref<string | null>(null)

function problemOf(typed: string | null): NumberProblem {
  const read = readNumberText(typed ?? '', lang.value)
  return 'problem' in read ? read.problem : 'unreadable'
}

const holdInput = useHeldInput<string>(() => props.fieldKey, () => props.name, () => reading.messageOf(problemOf(rejected.value)), {
  listed: true,
  value: () => model.value,
  read: () => (rejected.value === null ? null : { draft: rejected.value, text: rejected.value }),
  restore: (typed) => { rejected.value = typed },
  reset: () => { rejected.value = null },
})

function onReading(next: NumberInputReading) {
  reading.onReading(next)
  rejected.value = next.problem === null ? null : next.text
  holdInput(next.problem !== null)
}

const problems: readonly NumberProblem[] = ['unreadable', 'tooLarge', 'tooPrecise']
const shownError = computed(() => {
  if (rejected.value !== null) return reading.error.value ?? props.error
  return problems.some((problem) => reading.messageOf(problem) === props.error) ? null : props.error
})
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="shownError" :note="viewOnly ? undefined : reading.note.value" :warning="gap" :required="c.required" :counter="range">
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
