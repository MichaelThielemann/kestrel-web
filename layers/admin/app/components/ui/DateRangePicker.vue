<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './Icon.vue'
import {
  DateRangePickerRoot, DateRangePickerField, DateRangePickerInput, DateRangePickerTrigger,
  DateRangePickerContent, DateRangePickerArrow, DateRangePickerCalendar,
  DateRangePickerHeader, DateRangePickerPrev, DateRangePickerHeading, DateRangePickerNext,
  DateRangePickerGrid, DateRangePickerGridHead, DateRangePickerGridBody, DateRangePickerGridRow,
  DateRangePickerHeadCell, DateRangePickerCell, DateRangePickerCellTrigger,
} from 'reka-ui'
import type { DateValue } from '@internationalized/date'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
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

    ariaLabel?: string
    describedby?: string
    invalid?: boolean
    warning?: boolean
    required?: boolean
  }>(),
  { precision: 'datetime', disabled: false, readonly: false },
)
const model = defineModel<{ start: string; end: string } | null>()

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
</script>

<template>
  <DateRangePickerRoot v-model="value" :granularity="granularity" :disabled="disabled" :readonly="readonly" :locale="displayLocale">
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
      <template v-for="item in segments.start" :key="`s-${item.part}`">
        <DateRangePickerInput :part="item.part" type="start" class="ui-datepicker__segment">{{ item.value }}</DateRangePickerInput>
      </template>
      <span class="ui-datepicker__sep" aria-hidden="true">–</span>
      <template v-for="item in segments.end" :key="`e-${item.part}`">
        <DateRangePickerInput :part="item.part" type="end" class="ui-datepicker__segment">{{ item.value }}</DateRangePickerInput>
      </template>
      <DateRangePickerTrigger class="ui-datepicker__trigger" :aria-label="t('dateRange.openCalendar')"><UiIcon name="calendar" :size="16" /></DateRangePickerTrigger>
    </DateRangePickerField>

    <DateRangePickerContent class="ui-datepicker__content" :side-offset="6" :portal="{ to: portalTarget }">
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
