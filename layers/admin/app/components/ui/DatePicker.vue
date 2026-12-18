<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import UiTimeInput from './TimeInput.vue'
import UiDateCalendar from './DateCalendar.vue'
import {
  DatePickerRoot, DatePickerField, DatePickerInput, DatePickerTrigger,
  DatePickerContent, DatePickerArrow,
} from 'reka-ui'
import { getLocalTimeZone, now, today, toCalendarDate, type DateValue } from '@internationalized/date'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { timeTextOf } from '../../utils/time-text'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { target: portalTarget } = useAdminPortal()

const props = withDefaults(
  defineProps<{
    precision?: IsoPrecision
    disabled?: boolean
    readonly?: boolean
    locale?: string
    timeZone?: string

    ariaLabel?: string
    labelledby?: string
    describedby?: string
    invalid?: boolean
    warning?: boolean
    required?: boolean
  }>(),
  { precision: 'datetime', disabled: false, readonly: false },
)
const model = defineModel<string | null>()

const displayLocale = computed(() => props.locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'))
const zone = computed(() => props.timeZone ?? getLocalTimeZone())
const withTime = computed(() => props.precision !== 'date')
const granularity = computed(() => (withTime.value ? 'minute' : 'day'))
const value = computed<DateValue | undefined>({
  get: () => isoToDate(model.value, props.precision),
  set: (v) => { model.value = dateToIso(v) },
})

const open = ref(false)
const draftDate = ref<DateValue | undefined>()
const draftTime = ref<string | null>(null)
const timeId = useId()

watch(open, (isOpen) => {
  if (!isOpen) return
  const current = value.value
  draftDate.value = current ? toCalendarDate(current) : undefined
  draftTime.value = current && 'hour' in current ? timeTextOf(current.toString().slice(11)) || null : null
})

const pickedDay = computed<DateValue | undefined>({
  get: () => (withTime.value ? draftDate.value : value.value),
  set: (day) => {
    if (withTime.value) {
      draftDate.value = day
      return
    }
    model.value = dateToIso(day)
    open.value = false
  },
})

function pickToday() {
  model.value = today(zone.value).toString()
  open.value = false
}

function pickNow() {
  const current = now(zone.value)
  draftDate.value = toCalendarDate(current)
  draftTime.value = timeTextOf(current.toString().slice(11))
}

function clear() {
  model.value = null
  open.value = false
}

function apply() {
  if (!draftDate.value) return
  const iso = `${draftDate.value.toString()}T${draftTime.value ?? '00:00'}`
  model.value = dateToIso(isoToDate(iso, 'datetime'))
  open.value = false
}
</script>

<template>
  <DatePickerRoot
    v-model="value"
    v-model:open="open"
    :granularity="granularity"
    :disabled="disabled"
    :readonly="readonly"
    :locale="displayLocale"
  >
    <DatePickerField
      v-slot="{ segments }"
      class="ui-datepicker__field"
      role="group"
      :aria-label="ariaLabel"
      :aria-labelledby="labelledby"
      :aria-describedby="describedby"
      :aria-invalid="invalid || undefined"
      :data-warning="warning || undefined"
      :aria-required="required || undefined"
    >
      <DatePickerInput
        v-for="item in segments"
        :key="item.part"
        :part="item.part"
        class="ui-datepicker__segment"
      >{{ item.value }}</DatePickerInput>
      <DatePickerTrigger class="ui-datepicker__trigger" :aria-label="t('datePicker.openCalendar')"><UiIcon name="calendar" :size="16" /></DatePickerTrigger>
    </DatePickerField>

    <DatePickerContent
      class="ui-datepicker__content"
      :aria-label="withTime ? t('datePicker.chooseDateTime') : t('datePicker.chooseDate')"
      :side-offset="6"
      :portal="{ to: portalTarget }"
    >
      <DatePickerArrow class="ui-datepicker__arrow" />
      <UiDateCalendar v-model="pickedDay" :locale="displayLocale" :disabled="disabled" :readonly="readonly" />
      <template v-if="!readonly">
        <template v-if="withTime">
          <div class="ui-datepicker__time">
            <label :for="timeId" class="ui-datepicker__time-label">{{ t('datePicker.time') }}</label>
            <div class="ui-datepicker__time-input"><UiTimeInput :id="timeId" v-model="draftTime" /></div>
            <UiButton size="sm" @click="pickNow">{{ t('datePicker.now') }}</UiButton>
          </div>
          <div class="ui-datepicker__footer">
            <UiButton size="sm" @click="clear">{{ t('datePicker.clear') }}</UiButton>
            <UiButton variant="primary" size="sm" :disabled="!draftDate" @click="apply">{{ t('datePicker.apply') }}</UiButton>
          </div>
        </template>
        <div v-else class="ui-datepicker__footer">
          <UiButton size="sm" @click="pickToday">{{ t('datePicker.today') }}</UiButton>
          <UiButton size="sm" @click="clear">{{ t('datePicker.clear') }}</UiButton>
        </div>
      </template>
    </DatePickerContent>
  </DatePickerRoot>
</template>

<style lang="scss">
@use '../../assets/scss/datepicker';
@use '../../assets/scss/scope' as *;

#{$root} {
  @include datepicker.ui-datepicker;
}
</style>
