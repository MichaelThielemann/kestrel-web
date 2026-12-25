<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { noticeIcon } from '../../utils/notice-icon'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import UiTimeInput from './TimeInput.vue'
import UiTextInput from './TextInput.vue'
import {
  DatePickerRoot, DatePickerField, DatePickerInput, DatePickerTrigger,
  DatePickerContent,
  CalendarRoot, CalendarHeader, CalendarPrev, CalendarHeading, CalendarNext,
  CalendarGrid, CalendarGridHead, CalendarGridBody, CalendarGridRow,
  CalendarHeadCell, CalendarCell, CalendarCellTrigger,
} from 'reka-ui'
import { getLocalTimeZone, now, parseDate, today, toCalendarDate, type DateValue } from '@internationalized/date'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { timeTextOf } from '../../utils/time-text'
import { heldClockText, type HeldClock } from '../../utils/date-range'
import { segmentNames, segmentText } from '../../utils/date-segment'
import { shownDate } from '../../utils/date-shown'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const { t } = useT()
const viewOnly = useViewOnly()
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
    reveal?: boolean
    dateMissingText?: string
    timeMissingText?: string
    held?: HeldClock | null
  }>(),
  { precision: 'datetime', disabled: false, readonly: false },
)
const model = defineModel<string | null>()
const emit = defineEmits<{ incomplete: [incomplete: boolean] }>()

const displayLocale = computed(() => props.locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'))
const zone = computed(() => props.timeZone ?? getLocalTimeZone())
const withTime = computed(() => props.precision !== 'date')

const restored = props.held ?? null
const inlineDate = shallowRef<DateValue | undefined>(restored?.date ? parseDate(restored.date) : undefined)
const inlineTime = ref<string | null>(restored?.time ?? null)
const rejected = ref<string | null>(restored?.rejected ?? null)
const inlineTimeInvalid = ref(rejected.value !== null)
const column = ref<HTMLElement | null>(null)
const calendarAnchor = computed(() => {
  const root = column.value
  if (!root) return undefined
  return {
    contextElement: root,
    getBoundingClientRect: () => {
      const box = root.getBoundingClientRect()
      const field = root.querySelector('.ui-datepicker__field')?.getBoundingClientRect() ?? box
      return new DOMRect(box.x, field.y, box.width, field.height)
    },
  }
})
const inlineTimeInput = ref<{ showModel: () => void } | null>(null)

function composed(date: DateValue | undefined, time: string | null): string | null {
  return date && time ? dateToIso(isoToDate(`${date.toString()}T${time}`, 'datetime')) : null
}

function syncInline() {
  if (!withTime.value) return
  const current = isoToDate(model.value, 'datetime')
  if (dateToIso(current) === composed(inlineDate.value, inlineTime.value)) return
  showCurrent(current)
}
function showCurrent(current: ReturnType<typeof isoToDate>) {
  inlineDate.value = current ? toCalendarDate(current) : undefined
  inlineTime.value = current ? timeTextOf(current.toString().slice(11)) || null : null
}
watch(model, syncInline, { immediate: true })

function commit() {
  const next = composed(inlineDate.value, inlineTime.value)
  if (next !== (model.value ?? null)) model.value = next
}

const value = computed<DateValue | undefined>({
  get: () => (withTime.value ? inlineDate.value : isoToDate(model.value, 'date')),
  set: (v) => {
    if (!withTime.value) {
      model.value = dateToIso(v)
      return
    }
    inlineDate.value = v ? toCalendarDate(v) : undefined
    commit()
  },
})

function setInlineTime(time: string | null | undefined) {
  inlineTime.value = time ?? null
  commit()
}

function setNowInline() {
  const current = now(zone.value)
  inlineDate.value = toCalendarDate(current)
  inlineTime.value = timeTextOf(current.toString().slice(11))
  commit()
  void nextTick(() => inlineTimeInput.value?.showModel())
}

const inlineMissing = computed<'time' | 'date' | null>(() => {
  if (!withTime.value) return null
  if (inlineDate.value && !inlineTime.value && !inlineTimeInvalid.value) return 'time'
  if (!inlineDate.value && inlineTime.value) return 'date'
  return null
})
const incomplete = computed(() => withTime.value && (inlineMissing.value !== null || inlineTimeInvalid.value))
watch(incomplete, (value) => emit('incomplete', value), { immediate: true, flush: 'sync' })
const inlineMissingId = useId()
const inlineTimeId = useId()
const inlineTimeName = computed(() => (props.ariaLabel ? `${props.ariaLabel}: ${t('datePicker.time')}` : t('datePicker.time')))
const inlineTimeLabelledby = computed(() => (props.labelledby ? `${props.labelledby} ${inlineTimeId}` : undefined))
const leftPair = ref(restored !== null)
const missingShown = computed(() => inlineMissing.value !== null && (leftPair.value || props.reveal === true))
const invalidShown = computed(() => props.invalid === true || missingShown.value)
watch(inlineMissing, (missing) => { if (missing === null) leftPair.value = false })

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next)) return
  leftPair.value = true
}

const inlineDescribedby = computed(() => [props.describedby, missingShown.value ? inlineMissingId : undefined].filter(Boolean).join(' ') || undefined)

const open = ref(false)

const pickedDay = computed<DateValue | undefined>({
  get: () => value.value,
  set: (day) => {
    value.value = day
    open.value = false
    if (withTime.value && day && !inlineTime.value) void nextTick(() => document.getElementById(inlineTimeId)?.focus())
  },
})

defineExpose({
  held(): { draft: HeldClock, text: string } | null {
    if (!incomplete.value) return null
    const draft = { date: inlineDate.value?.toString() ?? null, time: inlineTime.value, rejected: inlineTimeInvalid.value ? rejected.value : null }
    return { draft, text: heldClockText(draft) }
  },
  reset() {
    rejected.value = null
    inlineTimeInvalid.value = false
    leftPair.value = false
    if (withTime.value) showCurrent(isoToDate(model.value, 'datetime'))
  },
})

function pickToday() {
  model.value = today(zone.value).toString()
  open.value = false
}

function clear() {
  inlineDate.value = undefined
  inlineTime.value = null
  model.value = null
  open.value = false
}
</script>

<template>
  <UiTextInput v-if="viewOnly" :model-value="shownDate(model, precision, displayLocale)" readonly :aria-label="ariaLabel" :aria-labelledby="labelledby" :aria-describedby="describedby" />
  <DatePickerRoot
    v-else
    v-model="value"
    v-model:open="open"
    granularity="day"
    :disabled="disabled"
    :readonly="readonly"
    :locale="displayLocale"
  >
    <div ref="column" class="ui-datepicker" :class="{ 'ui-datepicker--pair': withTime }" @focusout="onFocusOut" @focusin="leftPair = false">
      <DatePickerField
        v-slot="{ segments }"
        class="ui-datepicker__field"
        role="group"
        :aria-label="ariaLabel"
        :aria-labelledby="labelledby"
        :aria-describedby="withTime ? inlineDescribedby : describedby"
        :aria-invalid="invalidShown || undefined"
        :data-warning="warning || undefined"
        :aria-required="required || undefined"
      >
        <span class="ui-datepicker__segments">
          <span v-if="readonly && !value" class="ui-datepicker__segment ui-datepicker__segment--empty"><span aria-hidden="true">—</span><span class="ui-datepicker__empty-text">{{ t('common.noValue') }}</span></span>
          <template v-else>
            <DatePickerInput
              v-for="item in segments"
              :key="item.part"
              :part="item.part"
              v-bind="segmentNames(item.part, item.value, t)"
              class="ui-datepicker__segment"
            >{{ segmentText(item.part, item.value) }}</DatePickerInput>
          </template>
        </span>
        <DatePickerTrigger v-if="!(readonly && !value)" class="ui-datepicker__trigger" :aria-label="t('datePicker.openCalendar')"><UiIcon name="calendar" :size="16" /></DatePickerTrigger>
      </DatePickerField>
      <template v-if="withTime">
        <div class="ui-datepicker__clock">
          <UiTimeInput
            :id="inlineTimeId"
            ref="inlineTimeInput"
            :model-value="inlineTime"
            :disabled="disabled"
            :readonly="readonly"
            :class="{ 'is-warning': warning }"
            :aria-label="inlineTimeName"
            :aria-labelledby="inlineTimeLabelledby"
            :aria-describedby="inlineDescribedby"
            :aria-invalid="invalidShown ? 'true' : undefined"
            :aria-required="required || undefined"
            :rejected="rejected"
            @update:model-value="setInlineTime"
            @rejected="rejected = $event"
            @invalid="inlineTimeInvalid = $event"
          />
        </div>
        <UiButton v-if="!readonly" class="ui-datepicker__now" size="sm" icon="clock" :disabled="disabled" @click="setNowInline">{{ t('datePicker.now') }}</UiButton>
        <p v-if="missingShown" :id="inlineMissingId" class="ui-field__error ui-datepicker__missing"><UiIcon :name="noticeIcon.error" :size="14" />{{ inlineMissing === 'time' ? (timeMissingText ?? t('datePicker.timeMissing')) : (dateMissingText ?? t('datePicker.dateMissing')) }}</p>
      </template>
    </div>

    <DatePickerContent
      class="ui-datepicker__content"
      :aria-label="withTime ? t('datePicker.chooseDateTime') : t('datePicker.chooseDate')"
      align="start"
      :reference="calendarAnchor"
      :side-offset="POPUP_GAP"
      :collision-padding="8"
      :portal="{ to: portalTarget }"
    >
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
      <div v-if="!readonly" class="ui-datepicker__footer">
        <UiButton v-if="!withTime" size="sm" @click="pickToday">{{ t('datePicker.today') }}</UiButton>
        <UiButton size="sm" @click="clear">{{ t('datePicker.clear') }}</UiButton>
      </div>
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
