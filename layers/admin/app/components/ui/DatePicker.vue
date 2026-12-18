<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import UiTimeInput from './TimeInput.vue'
import {
  DatePickerRoot, DatePickerField, DatePickerInput, DatePickerTrigger,
  DatePickerContent, DatePickerArrow,
  CalendarRoot, CalendarHeader, CalendarPrev, CalendarHeading, CalendarNext,
  CalendarGrid, CalendarGridHead, CalendarGridBody, CalendarGridRow,
  CalendarHeadCell, CalendarCell, CalendarCellTrigger,
} from 'reka-ui'
import { getLocalTimeZone, now, today, toCalendarDate, type DateValue } from '@internationalized/date'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { timeTextOf } from '../../utils/time-text'
import { segmentText } from '../../utils/date-segment'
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
const timeInvalid = ref(false)
const canApply = computed(() => !!draftDate.value && !!draftTime.value && !timeInvalid.value)
const timeMissing = computed(() => !!draftDate.value && !draftTime.value && !timeInvalid.value)
const timeMissingId = useId()
const timeInput = ref<{ showModel: () => void } | null>(null)
const timeId = useId()

watch(open, (isOpen) => {
  if (!isOpen) return
  const current = value.value
  draftDate.value = current ? toCalendarDate(current) : undefined
  draftTime.value = current && 'hour' in current ? timeTextOf(current.toString().slice(11)) || null : null
  timeInvalid.value = false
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
  void nextTick(() => timeInput.value?.showModel())
}

function clear() {
  model.value = null
  open.value = false
}

function apply() {
  if (!canApply.value || !draftDate.value || !draftTime.value) return
  const iso = `${draftDate.value.toString()}T${draftTime.value}`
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
      <span class="ui-datepicker__segments">
        <DatePickerInput
          v-for="item in segments"
          :key="item.part"
          :part="item.part"
          class="ui-datepicker__segment"
        >{{ segmentText(item.part, item.value) }}</DatePickerInput>
      </span>
      <DatePickerTrigger class="ui-datepicker__trigger" :aria-label="t('datePicker.openCalendar')"><UiIcon name="calendar" :size="16" /></DatePickerTrigger>
    </DatePickerField>

    <DatePickerContent
      class="ui-datepicker__content"
      :aria-label="withTime ? t('datePicker.chooseDateTime') : t('datePicker.chooseDate')"
      :side-offset="6"
      :collision-padding="8"
      :portal="{ to: portalTarget }"
    >
      <DatePickerArrow class="ui-datepicker__arrow" />
      <CalendarRoot
        v-slot="{ weekDays, grid }"
        v-model="pickedDay"
        :locale="displayLocale"
        :disabled="disabled"
        :readonly="readonly"
        weekday-format="short"
        prevent-deselect
        initial-focus
        class="ui-datepicker__calendar"
      >
        <CalendarHeader class="ui-datepicker__header">
          <CalendarPrev class="ui-datepicker__nav" :aria-label="t('datePicker.previousMonth')"><UiIcon name="chevron-left" :size="14" /></CalendarPrev>
          <CalendarHeading class="ui-datepicker__heading" />
          <CalendarNext class="ui-datepicker__nav" :aria-label="t('datePicker.nextMonth')"><UiIcon name="chevron-right" :size="14" /></CalendarNext>
        </CalendarHeader>
        <CalendarGrid v-for="month in grid" :key="month.value.toString()" class="ui-datepicker__grid">
          <CalendarGridHead>
            <CalendarGridRow class="ui-datepicker__row">
              <CalendarHeadCell v-for="day in weekDays" :key="day" class="ui-datepicker__weekday">{{ day }}</CalendarHeadCell>
            </CalendarGridRow>
          </CalendarGridHead>
          <CalendarGridBody>
            <CalendarGridRow v-for="(weekDates, i) in month.rows" :key="`w${i}`" class="ui-datepicker__row">
              <CalendarCell v-for="weekDate in weekDates" :key="weekDate.toString()" :date="weekDate">
                <CalendarCellTrigger :day="weekDate" :month="month.value" class="ui-datepicker__cell" />
              </CalendarCell>
            </CalendarGridRow>
          </CalendarGridBody>
        </CalendarGrid>
      </CalendarRoot>
      <template v-if="!readonly">
        <template v-if="withTime">
          <div class="ui-datepicker__time">
            <label :for="timeId" class="ui-datepicker__time-label">{{ t('datePicker.time') }}</label>
            <div class="ui-datepicker__time-input">
              <UiTimeInput :id="timeId" ref="timeInput" v-model="draftTime" :aria-describedby="timeMissing ? timeMissingId : undefined" @invalid="timeInvalid = $event" />
              <p v-if="timeMissing" :id="timeMissingId" class="ui-datepicker__time-missing">{{ t('datePicker.timeMissing') }}</p>
            </div>
            <UiButton size="sm" @click="pickNow">{{ t('datePicker.now') }}</UiButton>
          </div>
          <div class="ui-datepicker__footer">
            <UiButton size="sm" @click="clear">{{ t('datePicker.clear') }}</UiButton>
            <UiButton variant="primary" size="sm" :disabled="!canApply" :aria-describedby="timeMissing ? timeMissingId : undefined" @click="apply">{{ t('datePicker.apply') }}</UiButton>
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
