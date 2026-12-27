<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import UiIcon from './Icon.vue'
import UiButton from './Button.vue'
import UiTimeInput from './TimeInput.vue'
import UiTextInput from './TextInput.vue'
import UiDateSegments from './DateSegments.vue'
import UiDateMessages from './DateMessages.vue'
import {
  DatePickerRoot,
  DatePickerField,
  DatePickerTrigger,
  DatePickerContent,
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
import { getLocalTimeZone, now, parseDate, today, toCalendarDate, type DateValue } from '@internationalized/date'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { timeTextOf } from '../../utils/time-text'
import { heldClockText, type HeldClock } from '../../utils/date-range'
import { clockProblem } from '../../utils/date-problem'
import { focusStays } from '../../utils/focus-stays'
import { shownDate } from '../../utils/date-shown'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { useClockMessages } from '#kestrel-admin/composables/useClockMessages'
import { useTypedDate } from '#kestrel-admin/composables/useTypedDate'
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
    held?: HeldClock | null
  }>(),
  { precision: 'datetime', disabled: false, readonly: false },
)
const model = defineModel<string | null>()
const emit = defineEmits<{ incomplete: [incomplete: boolean, cause?: string] }>()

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
const inlineTimeInput = ref<{ showModel: () => void; enter: (typed?: string) => void } | null>(null)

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
  typed.show(value.value)
  void nextTick(() => inlineTimeInput.value?.showModel())
}

const left = ref(restored !== null)
const revealed = computed(() => left.value || props.reveal === true)
const typed = useTypedDate({
  date: () => value.value,
  take: (date) => {
    value.value = date
  },
  locale: () => displayLocale.value,
  timed: () => withTime.value,
  reveal: () => revealed.value,
  held: restored?.typed,
})

const draft = computed<HeldClock>(() => ({
  date: value.value?.toString() ?? null,
  typed: typed.problem.value && typed.parts.value,
  time: withTime.value ? inlineTime.value : null,
  rejected: inlineTimeInvalid.value ? rejected.value : null,
}))
const problem = computed(() => clockProblem(draft.value, withTime.value ? 'datetime' : 'date', displayLocale.value, t))
const incomplete = computed(() => problem.value !== null)
watch(
  [incomplete, () => problem.value?.message],
  ([held, cause]) => {
    if (cause === undefined) emit('incomplete', held)
    else emit('incomplete', held, cause)
  },
  { immediate: true, flush: 'sync' },
)
const inlineTimeId = useId()
const inlineTimeName = computed(() =>
  props.ariaLabel ? `${props.ariaLabel}: ${t('datePicker.time')}` : t('datePicker.time'),
)
const inlineTimeLabelledby = computed(() => (props.labelledby ? `${props.labelledby} ${inlineTimeId}` : undefined))
const { dateWrong, timeWrong, dateDescribedby, timeDescribedby, lines } = useClockMessages({
  typed,
  clock: () => draft.value,
  names: () => withTime.value && revealed.value,
})
watch(incomplete, (held) => {
  if (!held) left.value = false
})

function onFocusOut(event: FocusEvent) {
  if (!focusStays(event)) left.value = incomplete.value
}

const describedbyWith = (own: string | undefined) => [props.describedby, own].filter(Boolean).join(' ') || undefined

const open = ref(false)

const pickedDay = computed<DateValue | undefined>({
  get: () => (typed.problem.value ? undefined : value.value),
  set: (day) => {
    value.value = day
    typed.show(day)
    open.value = false
    if (withTime.value && day && !inlineTime.value) void nextTick(() => document.getElementById(inlineTimeId)?.focus())
  },
})

defineExpose({
  held(): { draft: HeldClock; text: string } | null {
    if (!incomplete.value) return null
    return { draft: draft.value, text: heldClockText(draft.value, typed.text.value) }
  },
  reset() {
    rejected.value = null
    inlineTimeInvalid.value = false
    left.value = false
    if (withTime.value) showCurrent(isoToDate(model.value, 'datetime'))
    typed.reset()
  },
})

function pickToday() {
  const day = today(zone.value)
  model.value = day.toString()
  typed.show(day)
  open.value = false
}

function clear() {
  inlineDate.value = undefined
  inlineTime.value = null
  model.value = null
  typed.show(undefined)
  open.value = false
}
</script>

<template>
  <UiTextInput
    v-if="viewOnly"
    :model-value="shownDate(model, precision, displayLocale)"
    readonly
    :aria-label="ariaLabel"
    :aria-labelledby="labelledby"
    :aria-describedby="describedby"
  />
  <DatePickerRoot
    v-else
    v-model:open="open"
    :model-value="value"
    granularity="day"
    :disabled="disabled"
    :readonly="readonly"
    :locale="displayLocale"
  >
    <div ref="column" class="ui-datepicker" :class="{ 'ui-datepicker--pair': withTime }" @focusout="onFocusOut">
      <DatePickerField
        class="ui-datepicker__field"
        role="group"
        :aria-label="ariaLabel"
        :aria-labelledby="labelledby"
        :aria-describedby="describedbyWith(dateDescribedby)"
        :aria-invalid="invalid || dateWrong || undefined"
        :data-warning="warning || typed.note.value !== null || undefined"
        :aria-required="required || undefined"
        @focusin="typed.onFocusin"
        @focusout="typed.onFocusout"
      >
        <span v-if="readonly && !value" class="ui-datepicker__segments"
          ><span class="ui-datepicker__segment ui-datepicker__segment--empty"
            ><span aria-hidden="true">—</span
            ><span class="ui-datepicker__empty-text">{{ t('common.noValue') }}</span></span
          ></span
        >
        <UiDateSegments
          v-else
          :parts="typed.parts.value"
          :locale="displayLocale"
          :time-zone="zone"
          :locked="disabled || readonly"
          :timed="withTime"
          @type="typed.type"
          @refuse="typed.refuse"
          @time="inlineTimeInput?.enter($event)"
        />
        <DatePickerTrigger
          v-if="!(readonly && !value)"
          class="ui-datepicker__trigger"
          :aria-label="t('datePicker.openCalendar')"
          ><UiIcon name="calendar" :size="16"
        /></DatePickerTrigger>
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
            :aria-describedby="describedbyWith(timeDescribedby)"
            :aria-invalid="(invalid && !typed.problem.value) || timeWrong ? 'true' : undefined"
            :aria-required="required || undefined"
            :rejected="rejected"
            said-elsewhere
            @update:model-value="setInlineTime"
            @rejected="rejected = $event"
            @invalid="inlineTimeInvalid = $event"
          />
        </div>
        <UiButton
          v-if="!readonly"
          class="ui-datepicker__now"
          size="sm"
          icon="clock"
          :disabled="disabled"
          @click="setNowInline"
          >{{ t('datePicker.now') }}</UiButton
        >
      </template>
      <UiDateMessages :lines="lines" />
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
          <CalendarPrev class="ui-datepicker__nav" :aria-label="t('datePicker.previousMonth')"
            ><UiIcon name="chevron-left" :size="14"
          /></CalendarPrev>
          <CalendarHeading class="ui-datepicker__heading" />
          <CalendarNext class="ui-datepicker__nav" :aria-label="t('datePicker.nextMonth')"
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
