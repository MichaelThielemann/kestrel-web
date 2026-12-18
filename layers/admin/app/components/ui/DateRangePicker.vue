<script setup lang="ts">
import { computed, ref } from 'vue'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import {
  DateRangePickerRoot, DateRangePickerField, DateRangePickerInput, DateRangePickerTrigger,
  DateRangePickerContent, DateRangePickerArrow, DateRangePickerCalendar,
  DateRangePickerHeader, DateRangePickerPrev, DateRangePickerHeading, DateRangePickerNext,
  DateRangePickerGrid, DateRangePickerGridHead, DateRangePickerGridBody, DateRangePickerGridRow,
  DateRangePickerHeadCell, DateRangePickerCell, DateRangePickerCellTrigger,
} from 'reka-ui'
import { getLocalTimeZone, today, type DateValue } from '@internationalized/date'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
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
    describedby?: string
    invalid?: boolean
    warning?: boolean
    required?: boolean
  }>(),
  { precision: 'datetime', disabled: false, readonly: false },
)
const model = defineModel<{ start: string; end: string } | null>()

const open = ref(false)
const displayLocale = computed(() => props.locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'))
const granularity = computed(() => (props.precision === 'date' ? 'day' : 'minute'))
const value = computed<{ start: DateValue | undefined; end: DateValue | undefined }>({
  get: () => ({
    start: isoToDate(model.value?.start, props.precision),
    end: isoToDate(model.value?.end, props.precision),
  }),
  set: (v) => {
    const start = dateToIso(v.start)
    const end = dateToIso(v.end)

    model.value = start || end ? { start: start ?? '', end: end ?? '' } : null
  },
})

function onDay(day: string, iso: string | undefined, fallback: string): string {
  const time = iso && iso.length > 10 ? iso.slice(11) : fallback
  return dateToIso(isoToDate(`${day}T${time}`, 'datetime')) ?? `${day}T${fallback}:00`
}

function pickToday() {
  const day = today(props.timeZone ?? getLocalTimeZone()).toString()
  model.value = props.precision === 'date'
    ? { start: day, end: day }
    : { start: onDay(day, model.value?.start, '00:00'), end: onDay(day, model.value?.end, '23:59') }
  open.value = false
}

function clear() {
  model.value = null
  open.value = false
}
</script>

<template>
  <DateRangePickerRoot v-model="value" v-model:open="open" :granularity="granularity" :disabled="disabled" :readonly="readonly" :locale="displayLocale" weekday-format="short">
    <DateRangePickerField
      v-slot="{ segments }"
      class="ui-datepicker__field"
      role="group"
      :aria-label="ariaLabel"
      :aria-describedby="describedby"
      :aria-invalid="invalid || undefined"
      :data-warning="warning || undefined"
      :aria-required="required || undefined"
    >
      <span class="ui-datepicker__segments">
        <template v-for="item in segments.start" :key="`s-${item.part}`">
          <DateRangePickerInput :part="item.part" type="start" class="ui-datepicker__segment">{{ segmentText(item.part, item.value) }}</DateRangePickerInput>
        </template>
        <span class="ui-datepicker__sep" aria-hidden="true">–</span>
        <template v-for="item in segments.end" :key="`e-${item.part}`">
          <DateRangePickerInput :part="item.part" type="end" class="ui-datepicker__segment">{{ segmentText(item.part, item.value) }}</DateRangePickerInput>
        </template>
      </span>
      <DateRangePickerTrigger class="ui-datepicker__trigger" :aria-label="t('dateRange.openCalendar')"><UiIcon name="calendar" :size="16" /></DateRangePickerTrigger>
    </DateRangePickerField>

    <DateRangePickerContent class="ui-datepicker__content" :aria-label="t('dateRange.chooseRange')" :side-offset="6" :collision-padding="8" :portal="{ to: portalTarget }">
      <DateRangePickerArrow class="ui-datepicker__arrow" />
      <DateRangePickerCalendar v-slot="{ weekDays, grid }" class="ui-datepicker__calendar">
        <DateRangePickerHeader class="ui-datepicker__header">
          <DateRangePickerPrev class="ui-datepicker__nav" :aria-label="t('dateRange.previousMonth')"><UiIcon name="chevron-left" :size="14" /></DateRangePickerPrev>
          <DateRangePickerHeading class="ui-datepicker__heading" />
          <DateRangePickerNext class="ui-datepicker__nav" :aria-label="t('dateRange.nextMonth')"><UiIcon name="chevron-right" :size="14" /></DateRangePickerNext>
        </DateRangePickerHeader>
        <DateRangePickerGrid v-for="month in grid" :key="month.value.toString()" class="ui-datepicker__grid">
          <DateRangePickerGridHead>
            <DateRangePickerGridRow class="ui-datepicker__row">
              <DateRangePickerHeadCell v-for="day in weekDays" :key="day" class="ui-datepicker__weekday">{{ day }}</DateRangePickerHeadCell>
            </DateRangePickerGridRow>
          </DateRangePickerGridHead>
          <DateRangePickerGridBody>
            <DateRangePickerGridRow v-for="(weekDates, i) in month.rows" :key="`w${i}`" class="ui-datepicker__row">
              <DateRangePickerCell v-for="weekDate in weekDates" :key="weekDate.toString()" :date="weekDate">
                <DateRangePickerCellTrigger :day="weekDate" :month="month.value" class="ui-datepicker__cell ui-datepicker__cell--range" />
              </DateRangePickerCell>
            </DateRangePickerGridRow>
          </DateRangePickerGridBody>
        </DateRangePickerGrid>
      </DateRangePickerCalendar>
      <div v-if="!readonly" class="ui-datepicker__footer">
        <UiButton size="sm" @click="pickToday">{{ t('datePicker.today') }}</UiButton>
        <UiButton size="sm" @click="clear">{{ t('datePicker.clear') }}</UiButton>
      </div>
    </DateRangePickerContent>
  </DateRangePickerRoot>
</template>

<style lang="scss">
@use '../../assets/scss/datepicker';
@use '../../assets/scss/scope' as *;

#{$root} {
  @include datepicker.ui-datepicker;
}
</style>
