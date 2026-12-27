<script setup lang="ts">
import { computed, useId } from 'vue'
import {
  CalendarRoot,
  CalendarHeader,
  CalendarPrev,
  CalendarHeading,
  CalendarNext,
  CalendarGrid,
  CalendarGridHead,
  CalendarGridBody,
  CalendarGridRow,
  CalendarHeadCell,
  CalendarCell,
  CalendarCellTrigger,
} from 'reka-ui'
import { today, toCalendarDate, type DateValue } from '@internationalized/date'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import type { IsoPrecision } from '../../utils/iso-date'
import { dayOf, rangeMarks, type DateRangeValue, type RangeDays, type RangeEnd } from '../../utils/date-range'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  value: DateRangeValue
  activeEnd: RangeEnd
  precision: IsoPrecision
  locale: string
  zone: string
  disabled: boolean
  readonly: boolean
  dates?: Record<RangeEnd, string | null>
}>()
const emit = defineEmits<{ set: [iso: string | null]; day: [iso: string | null] }>()
const { t } = useT()

const withTime = computed(() => props.precision !== 'date')
const inRangeId = useId()

const days = computed<RangeDays>(() => {
  if (!withTime.value || !props.dates)
    return { from: dayOf(props.value.from, props.precision), to: dayOf(props.value.to, props.precision) }
  return { from: dayOf(props.dates.from, 'date'), to: dayOf(props.dates.to, 'date') }
})
const otherEnd = computed<RangeEnd>(() => (props.activeEnd === 'from' ? 'to' : 'from'))
const placeholder = computed(() => days.value[props.activeEnd] ?? days.value[otherEnd.value] ?? today(props.zone))

const pickedDay = computed<DateValue | undefined>({
  get: () => days.value[props.activeEnd],
  set: (day) => {
    if (!day) return
    const iso = toCalendarDate(day).toString()
    if (withTime.value) emit('day', iso)
    else emit('set', iso)
  },
})

function cellAttrs(day: DateValue) {
  const marks = rangeMarks(day, days.value)
  const inRange = marks.start || marks.end || marks.between
  return {
    'data-range-start': marks.start ? '' : undefined,
    'data-range-end': marks.end ? '' : undefined,
    'data-in-range': inRange ? '' : undefined,
    'aria-describedby': inRange ? inRangeId : undefined,
  }
}
</script>

<template>
  <CalendarRoot
    :key="activeEnd"
    v-slot="{ weekDays, grid }"
    v-model="pickedDay"
    :default-placeholder="placeholder"
    :locale="locale"
    :disabled="disabled"
    :readonly="readonly"
    weekday-format="short"
    prevent-deselect
    initial-focus
    class="ui-datepicker__calendar"
  >
    <CalendarHeader class="ui-datepicker__header">
      <CalendarPrev class="ui-datepicker__nav" :aria-label="t('dateRange.previousMonth')"
        ><UiIcon name="chevron-left" :size="14"
      /></CalendarPrev>
      <CalendarHeading class="ui-datepicker__heading" />
      <CalendarNext class="ui-datepicker__nav" :aria-label="t('dateRange.nextMonth')"
        ><UiIcon name="chevron-right" :size="14"
      /></CalendarNext>
    </CalendarHeader>
    <CalendarGrid v-for="month in grid" :key="month.value.toString()" class="ui-datepicker__grid">
      <CalendarGridHead>
        <CalendarGridRow class="ui-datepicker__row">
          <CalendarHeadCell v-for="day in weekDays" :key="day" class="ui-datepicker__weekday">{{
            day
          }}</CalendarHeadCell>
        </CalendarGridRow>
      </CalendarGridHead>
      <CalendarGridBody>
        <CalendarGridRow v-for="(weekDates, i) in month.rows" :key="`w${i}`" class="ui-datepicker__row">
          <CalendarCell v-for="weekDate in weekDates" :key="weekDate.toString()" :date="weekDate">
            <CalendarCellTrigger
              :day="weekDate"
              :month="month.value"
              class="ui-datepicker__cell ui-daterange__cell"
              v-bind="cellAttrs(weekDate)"
            />
          </CalendarCell>
        </CalendarGridRow>
      </CalendarGridBody>
    </CalendarGrid>
  </CalendarRoot>
  <span :id="inRangeId" hidden>{{ t('dateRange.inRange') }}</span>
  <div v-if="!readonly" class="ui-datepicker__footer">
    <UiButton v-if="!withTime" size="sm" @click="emit('set', today(zone).toString())">{{
      t('datePicker.today')
    }}</UiButton>
    <UiButton size="sm" @click="withTime ? emit('day', null) : emit('set', null)">{{ t('datePicker.clear') }}</UiButton>
  </div>
</template>
