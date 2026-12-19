<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import {
  CalendarRoot, CalendarHeader, CalendarPrev, CalendarHeading, CalendarNext,
  CalendarGrid, CalendarGridHead, CalendarGridBody, CalendarGridRow,
  CalendarHeadCell, CalendarCell, CalendarCellTrigger,
} from 'reka-ui'
import { now, today, toCalendarDate, type DateValue } from '@internationalized/date'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import UiTimeInput from './TimeInput.vue'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { timeTextOf } from '../../utils/time-text'
import { dayOf, defaultTime, rangeMarks, type DateRangeValue, type RangeDays, type RangeEnd } from '../../utils/date-range'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  value: DateRangeValue
  activeEnd: RangeEnd
  precision: IsoPrecision
  locale: string
  zone: string
  disabled: boolean
  readonly: boolean
}>()
const emit = defineEmits<{ set: [iso: string | null] }>()
const { t } = useT()

const withTime = computed(() => props.precision !== 'date')
const draftDay = ref<DateValue | undefined>()
const draftTime = ref<string | null>(null)
const timeInvalid = ref(false)
const timeInput = ref<{ showModel: () => void } | null>(null)
const timeId = useId()
const timeMissingId = useId()
const inRangeId = useId()
const canApply = computed(() => !!draftDay.value && !!draftTime.value && !timeInvalid.value)
const timeMissing = computed(() => !!draftDay.value && !draftTime.value && !timeInvalid.value)

function resetDraft() {
  const current = isoToDate(props.value[props.activeEnd], props.precision)
  draftDay.value = current ? toCalendarDate(current) : undefined
  draftTime.value = current && 'hour' in current ? timeTextOf(current.toString().slice(11)) || null : null
  timeInvalid.value = false
}
watch(() => props.activeEnd, resetDraft, { immediate: true })

const days = computed<RangeDays>(() => {
  const from = dayOf(props.value.from, props.precision)
  const to = dayOf(props.value.to, props.precision)
  if (!withTime.value) return { from, to }
  const draft = draftDay.value ? toCalendarDate(draftDay.value) : undefined
  return props.activeEnd === 'from' ? { from: draft, to } : { from, to: draft }
})
const otherEnd = computed<RangeEnd>(() => (props.activeEnd === 'from' ? 'to' : 'from'))
const placeholder = computed(() => days.value[props.activeEnd] ?? days.value[otherEnd.value] ?? today(props.zone))

const pickedDay = computed<DateValue | undefined>({
  get: () => days.value[props.activeEnd],
  set: (day) => {
    if (!day) return
    if (!withTime.value) {
      emit('set', toCalendarDate(day).toString())
      return
    }
    draftDay.value = toCalendarDate(day)
    if (!draftTime.value && !timeInvalid.value) {
      draftTime.value = defaultTime(props.activeEnd)
      void nextTick(() => timeInput.value?.showModel())
    }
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

function pickNow() {
  const current = now(props.zone)
  draftDay.value = toCalendarDate(current)
  draftTime.value = timeTextOf(current.toString().slice(11))
  void nextTick(() => timeInput.value?.showModel())
}

function apply() {
  if (!canApply.value || !draftDay.value || !draftTime.value) return
  emit('set', dateToIso(isoToDate(`${draftDay.value.toString()}T${draftTime.value}`, 'datetime')))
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
      <CalendarPrev class="ui-datepicker__nav" :aria-label="t('dateRange.previousMonth')"><UiIcon name="chevron-left" :size="14" /></CalendarPrev>
      <CalendarHeading class="ui-datepicker__heading" />
      <CalendarNext class="ui-datepicker__nav" :aria-label="t('dateRange.nextMonth')"><UiIcon name="chevron-right" :size="14" /></CalendarNext>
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
            <CalendarCellTrigger :day="weekDate" :month="month.value" class="ui-datepicker__cell ui-daterange__cell" v-bind="cellAttrs(weekDate)" />
          </CalendarCell>
        </CalendarGridRow>
      </CalendarGridBody>
    </CalendarGrid>
  </CalendarRoot>
  <span :id="inRangeId" hidden>{{ t('dateRange.inRange') }}</span>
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
        <UiButton size="sm" @click="emit('set', null)">{{ t('datePicker.clear') }}</UiButton>
        <UiButton variant="primary" size="sm" :disabled="!canApply" :aria-describedby="timeMissing ? timeMissingId : undefined" @click="apply">{{ t('datePicker.apply') }}</UiButton>
      </div>
    </template>
    <div v-else class="ui-datepicker__footer">
      <UiButton size="sm" @click="emit('set', today(zone).toString())">{{ t('datePicker.today') }}</UiButton>
      <UiButton size="sm" @click="emit('set', null)">{{ t('datePicker.clear') }}</UiButton>
    </div>
  </template>
</template>
