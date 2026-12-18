<script setup lang="ts">
import UiIcon from './Icon.vue'
import {
  CalendarRoot, CalendarHeader, CalendarPrev, CalendarHeading, CalendarNext,
  CalendarGrid, CalendarGridHead, CalendarGridBody, CalendarGridRow,
  CalendarHeadCell, CalendarCell, CalendarCellTrigger,
} from 'reka-ui'
import type { DateValue } from '@internationalized/date'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ locale: string; disabled?: boolean; readonly?: boolean }>()
const model = defineModel<DateValue | undefined>()
const { t } = useT()
</script>

<template>
  <CalendarRoot
    v-slot="{ weekDays, grid }"
    v-model="model"
    :locale="locale"
    :disabled="disabled"
    :readonly="readonly"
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
</template>
