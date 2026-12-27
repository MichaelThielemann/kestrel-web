<script setup lang="ts">
import { useId } from 'vue'
import UiTimeInput from './TimeInput.vue'
import { useT } from '#kestrel-admin/composables/useT'
import type { DateRangeValue, RangeEnd } from '../../utils/date-range'

const props = defineProps<{
  value: DateRangeValue
  labels: Record<RangeEnd, string>
  invalid: boolean | RangeEnd
  warning?: boolean
  disabled: boolean
  readonly: boolean
  required?: boolean
  fromId?: string
  rejected?: Record<RangeEnd, string | null>
  describedby: Record<RangeEnd, string | undefined>
}>()
const emit = defineEmits<{
  set: [end: RangeEnd, time: string | null]
  invalid: [end: RangeEnd, invalid: boolean]
  rejected: [end: RangeEnd, typed: string]
}>()

const { t } = useT()
const ENDS: readonly RangeEnd[] = ['from', 'to']
const ids: Record<RangeEnd, string> = { from: useId(), to: useId() }

function inputId(end: RangeEnd): string {
  return end === 'from' && props.fromId ? props.fromId : ids[end]
}
</script>

<template>
  <div class="ui-daterange__ends">
    <div v-for="end in ENDS" :key="end" class="ui-daterange__end ui-daterange__end--time">
      <label :for="inputId(end)" class="ui-daterange__label">{{ labels[end] }}</label>
      <UiTimeInput
        :id="inputId(end)"
        :model-value="value[end]"
        :disabled="disabled"
        :readonly="readonly"
        :class="{ 'is-warning': warning }"
        :aria-invalid="invalid === true || invalid === end ? 'true' : undefined"
        :aria-required="required || undefined"
        :toggle-label="t('dateRange.showTimes', { label: labels[end] })"
        :toggle-hint="t('timeInput.showTimes')"
        :rejected="rejected?.[end]"
        :aria-describedby="describedby[end]"
        said-elsewhere
        @update:model-value="(time: string | null | undefined) => emit('set', end, time ?? null)"
        @rejected="emit('rejected', end, $event)"
        @invalid="emit('invalid', end, $event)"
      />
    </div>
  </div>
</template>
