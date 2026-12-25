<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import UiTextInput from './TextInput.vue'
import { computed, reactive, ref, shallowReactive, shallowRef, useId, watch, type ShallowRef } from 'vue'
import { DateFieldRoot, DateFieldInput, PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'
import { getLocalTimeZone, now, parseDate, toCalendarDate, type DateValue } from '@internationalized/date'
import UiIcon from './Icon.vue'
import { noticeIcon } from '../../utils/notice-icon'
import UiTooltip from './Tooltip.vue'
import UiButton from './Button.vue'
import UiTimeInput from './TimeInput.vue'
import UiDateRangeCalendar from './DateRangeCalendar.vue'
import UiDateRangeTimes from './DateRangeTimes.vue'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { segmentNames, segmentText } from '../../utils/date-segment'
import { shownDate } from '../../utils/date-shown'
import { timeTextOf } from '../../utils/time-text'
import { defaultTime, heldClockText, normalizeRange, type DateRangeValue, type HeldClock, type RangeEnd } from '../../utils/date-range'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const { t } = useT()
const viewOnly = useViewOnly()
const { target: portalTarget } = useAdminPortal()

const props = withDefaults(
  defineProps<{
    precision?: IsoPrecision | 'time'
    disabled?: boolean
    readonly?: boolean
    locale?: string
    timeZone?: string
    fromLabel?: string
    toLabel?: string

    ariaLabel?: string
    labelledby?: string
    describedby?: string
    invalid?: boolean | RangeEnd
    warning?: boolean
    required?: boolean
    fromId?: string
    reveal?: boolean
    held?: Record<RangeEnd, HeldClock> | null
  }>(),
  { precision: 'datetime', disabled: false, readonly: false, invalid: false },
)
const model = defineModel<DateRangeValue | null>()
const emit = defineEmits<{ invalid: [end: RangeEnd, invalid: boolean]; incomplete: [incomplete: boolean] }>()

const ENDS: readonly RangeEnd[] = ['from', 'to']
const range = computed(() => normalizeRange(model.value))
const displayLocale = computed(() => props.locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'))
const zone = computed(() => props.timeZone ?? getLocalTimeZone())
const datePrecision = computed<IsoPrecision>(() => (props.precision === 'date' ? 'date' : 'datetime'))
const labelIds: Record<RangeEnd, string> = { from: useId(), to: useId() }
const contentId = useId()

const open = ref(false)
const active = ref<RangeEnd>('from')
let opener: RangeEnd = 'from'
let interactedOutside = false
const triggerEls: Record<RangeEnd, ShallowRef<HTMLElement | null>> = { from: shallowRef(null), to: shallowRef(null) }
const contentLabel = computed(() => (props.precision === 'date'
  ? t('dateRange.chooseDate', { label: labelOf(active.value) })
  : t('dateRange.chooseDateTime', { label: labelOf(active.value) })))

function labelOf(end: RangeEnd): string {
  return end === 'from' ? props.fromLabel ?? t('dateRange.from') : props.toLabel ?? t('dateRange.to')
}

const timed = computed(() => props.precision === 'datetime')
interface EndParts { date: DateValue | undefined; time: string | null }
const restored = props.held ?? null
function restoredParts(end: RangeEnd): EndParts {
  const date = restored?.[end].date
  return { date: date ? parseDate(date) : undefined, time: restored?.[end].time ?? null }
}
const parts = shallowReactive<Record<RangeEnd, EndParts>>({ from: restoredParts('from'), to: restoredParts('to') })
const rejected = reactive<Record<RangeEnd, string | null>>({ from: restored?.from.rejected ?? null, to: restored?.to.rejected ?? null })
const timeInvalid = reactive<Record<RangeEnd, boolean>>({ from: rejected.from !== null, to: rejected.to !== null })
const missingIds: Record<RangeEnd, string> = { from: useId(), to: useId() }
const timeIds: Record<RangeEnd, string> = { from: useId(), to: useId() }

function composeEnd(end: RangeEnd): string | null {
  const { date, time } = parts[end]
  return date && time ? dateToIso(isoToDate(`${date.toString()}T${time}`, 'datetime')) : null
}

function syncParts() {
  if (!timed.value) return
  for (const end of ENDS) {
    const current = isoToDate(range.value[end], 'datetime')
    if (dateToIso(current) === composeEnd(end)) continue
    parts[end] = partsOf(current)
  }
}
function partsOf(current: ReturnType<typeof isoToDate>): EndParts {
  return { date: current ? toCalendarDate(current) : undefined, time: current ? timeTextOf(current.toString().slice(11)) || null : null }
}
watch(range, syncParts, { immediate: true })

function setParts(end: RangeEnd, next: Partial<EndParts>) {
  parts[end] = { ...parts[end], ...next }
  write(end, composeEnd(end))
}

function missingOf(end: RangeEnd): 'time' | 'date' | null {
  if (!timed.value) return null
  const { date, time } = parts[end]
  if (date && !time && !timeInvalid[end]) return 'time'
  if (!date && time) return 'date'
  return null
}
const leftEnd = reactive<Record<RangeEnd, boolean>>({ from: restored !== null, to: restored !== null })
function shownOf(end: RangeEnd): 'time' | 'date' | null {
  return leftEnd[end] || props.reveal === true ? missingOf(end) : null
}
function onFocusOut(end: RangeEnd, event: FocusEvent) {
  const next = event.relatedTarget
  if (next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next)) return
  leftEnd[end] = true
}
const incomplete = computed(() => timed.value && ENDS.some((end) => missingOf(end) !== null || timeInvalid[end]))
watch(incomplete, (value) => emit('incomplete', value), { immediate: true, flush: 'sync' })

function heldEnd(end: RangeEnd): HeldClock {
  const time = timed.value ? parts[end].time : range.value[end]
  return { date: timed.value ? parts[end].date?.toString() ?? null : null, time, rejected: timeInvalid[end] ? rejected[end] : null }
}

defineExpose({
  held(): { draft: Record<RangeEnd, HeldClock>, text: string } | null {
    if (!ENDS.some((end) => timeInvalid[end] || missingOf(end) !== null)) return null
    const draft = { from: heldEnd('from'), to: heldEnd('to') }
    return { draft, text: ENDS.map((end) => heldClockText(draft[end])).filter(Boolean).join(' – ') }
  },
  reset() {
    for (const end of ENDS) {
      rejected[end] = null
      onTimeInvalid(end, false)
      leftEnd[end] = false
      if (timed.value) parts[end] = partsOf(isoToDate(range.value[end], 'datetime'))
    }
  },
})

function setNow(end: RangeEnd) {
  const current = now(zone.value)
  setParts(end, { date: toCalendarDate(current), time: timeTextOf(current.toString().slice(11)) })
}

function onTimeInvalid(end: RangeEnd, invalid: boolean) {
  timeInvalid[end] = invalid
  emit('invalid', end, invalid)
}

function invalidOf(end: RangeEnd): boolean {
  return props.invalid === true || props.invalid === end || shownOf(end) !== null
}

const datesOf = computed<Record<RangeEnd, string | null>>(() => ({ from: parts.from.date?.toString() ?? null, to: parts.to.date?.toString() ?? null }))

function valueOf(end: RangeEnd): DateValue | undefined {
  return timed.value ? parts[end].date : isoToDate(range.value[end], datePrecision.value)
}

function onField(end: RangeEnd, v: DateValue | undefined) {
  if (timed.value) setParts(end, { date: v ? toCalendarDate(v) : undefined })
  else write(end, dateToIso(v))
}

function write(end: RangeEnd, iso: string | null) {
  model.value = { ...range.value, [end]: iso }
}

function setEl(store: Record<RangeEnd, ShallowRef<HTMLElement | null>>, end: RangeEnd, el: unknown) {
  store[end].value = el instanceof HTMLElement ? el : null
}

function toggle(end: RangeEnd) {
  if (open.value && active.value === end) {
    open.value = false
    return
  }
  active.value = end
  opener = end
  open.value = true
}

function onSet(iso: string | null) {
  const end = active.value
  const advance = !!iso && end === 'from' && !range.value.to
  write(end, iso)
  if (advance) active.value = 'to'
  else open.value = false
}

function onDay(iso: string | null) {
  const end = active.value
  if (!iso) {
    parts[end] = { date: undefined, time: null }
    write(end, null)
    open.value = false
    return
  }
  const advance = end === 'from' && !parts.to.date
  setParts(end, { date: isoToDate(iso, 'date'), time: parts[end].time ?? defaultTime(end) })
  if (advance) active.value = 'to'
  else open.value = false
}

function focusInitialDay(event: Event) {
  event.preventDefault()
  if (!(event.target instanceof HTMLElement)) return
  const day = event.target.querySelector<HTMLElement>('[data-selected]')
    ?? event.target.querySelector<HTMLElement>('[data-today]')
    ?? event.target.querySelector<HTMLElement>('[data-value]:not([data-outside-view]):not([data-disabled])')
  day?.focus()
}

function onInteractOutside(event: Event) {
  const target = event.target
  if (target instanceof Node && ENDS.some((end) => triggerEls[end].value?.contains(target))) {
    event.preventDefault()
    return
  }
  interactedOutside = true
}

function returnFocus(event: Event) {
  event.preventDefault()
  if (!interactedOutside) triggerEls[opener].value?.focus()
  interactedOutside = false
}
</script>

<template>
  <div class="ui-daterange" role="group" :aria-label="ariaLabel" :aria-labelledby="labelledby" :aria-describedby="describedby">
    <UiDateRangeTimes
      v-if="precision === 'time'"
      :value="range"
      :labels="{ from: labelOf('from'), to: labelOf('to') }"
      :invalid="invalid"
      :warning="warning"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :from-id="fromId"
      :rejected="rejected"
      @set="write"
      @rejected="(end, typed) => { rejected[end] = typed }"
      @invalid="onTimeInvalid"
    />
    <div v-else-if="viewOnly" class="ui-daterange__ends">
      <div v-for="end in ENDS" :key="end" class="ui-daterange__end" :class="timed ? 'ui-daterange__end--timed' : 'ui-daterange__end--time'">
        <span :id="labelIds[end]" class="ui-daterange__label">{{ labelOf(end) }}</span>
        <UiTextInput :id="end === 'from' ? fromId : undefined" :model-value="shownDate(range[end], datePrecision, displayLocale)" readonly :aria-labelledby="labelIds[end]" />
      </div>
    </div>
    <PopoverRoot v-else v-model:open="open">
      <PopoverAnchor as-child>
      <div class="ui-daterange__ends">
        <div v-for="end in ENDS" :key="end" class="ui-daterange__end" :class="{ 'ui-daterange__end--timed': timed }">
          <span :id="labelIds[end]" class="ui-daterange__label">{{ labelOf(end) }}</span>
          <div class="ui-datepicker" :class="{ 'ui-datepicker--pair': timed }" @focusout="onFocusOut(end, $event)" @focusin="leftEnd[end] = false">
          <DateFieldRoot
            :id="end === 'from' ? fromId : undefined"
            v-slot="{ segments }"
            :model-value="valueOf(end)"
            granularity="day"
            :disabled="disabled"
            :readonly="readonly"
            :locale="displayLocale"
            class="ui-datepicker__field ui-daterange__field"
            :aria-labelledby="labelIds[end]"
            :aria-describedby="shownOf(end) ? missingIds[end] : undefined"
            :aria-invalid="invalidOf(end) || undefined"
            :aria-required="required || undefined"
            :data-warning="warning || undefined"
            :data-active="(open && active === end) || undefined"
            @update:model-value="(v: DateValue | undefined) => onField(end, v)"
          >
            <span class="ui-datepicker__segments">
              <span v-if="readonly && !valueOf(end)" class="ui-datepicker__segment ui-datepicker__segment--empty"><span aria-hidden="true">—</span><span class="ui-datepicker__empty-text">{{ t('common.noValue') }}</span></span>
              <template v-else>
                <DateFieldInput v-for="item in segments" :key="item.part" :part="item.part" v-bind="segmentNames(item.part, item.value, t)" class="ui-datepicker__segment">{{ segmentText(item.part, item.value) }}</DateFieldInput>
              </template>
            </span>
            <UiTooltip v-if="!(readonly && !valueOf(end))">
            <button
              :ref="(el) => setEl(triggerEls, end, el)"
              type="button"
              class="ui-datepicker__trigger"
              :aria-label="t('dateRange.openCalendar', { label: labelOf(end) })"
              aria-haspopup="dialog"
              :aria-expanded="open && active === end"
              :aria-controls="open && active === end ? contentId : undefined"
              :disabled="disabled"
              @click="toggle(end)"
            ><UiIcon name="calendar" :size="16" /></button>
              <template #content>{{ t('dateRange.openHint') }}</template>
            </UiTooltip>
          </DateFieldRoot>
          <template v-if="timed">
            <div class="ui-datepicker__clock">
              <UiTimeInput
                :id="timeIds[end]"
                :model-value="parts[end].time"
                :disabled="disabled"
                :readonly="readonly"
                :class="{ 'is-warning': warning }"
                :aria-label="`${labelOf(end)}: ${t('datePicker.time')}`"
                :aria-describedby="shownOf(end) ? missingIds[end] : undefined"
                :aria-invalid="invalidOf(end) ? 'true' : undefined"
                :aria-required="required || undefined"
                :rejected="rejected[end]"
                @update:model-value="(time: string | null | undefined) => setParts(end, { time: time ?? null })"
                @rejected="(typed: string) => { rejected[end] = typed }"
                @invalid="onTimeInvalid(end, $event)"
              />
            </div>
            <UiButton v-if="!readonly" class="ui-datepicker__now" size="sm" icon="clock" :disabled="disabled" @click="setNow(end)">{{ t('datePicker.now') }}</UiButton>
            <p v-if="shownOf(end)" :id="missingIds[end]" class="ui-field__error ui-datepicker__missing"><UiIcon :name="noticeIcon.error" :size="14" />{{ shownOf(end) === 'time' ? t('datePicker.timeMissing') : t('datePicker.dateMissing') }}</p>
          </template>
          </div>
        </div>
      </div>
      </PopoverAnchor>
      <PopoverPortal :to="portalTarget">
        <PopoverContent
          :id="contentId"
          class="ui-datepicker__content"
          :aria-label="contentLabel"
          align="start"
          :side-offset="POPUP_GAP"
          :collision-padding="8"
          @open-auto-focus="focusInitialDay"
          @close-auto-focus="returnFocus"
          @interact-outside="onInteractOutside"
        >
          <p class="ui-daterange__popover-label" aria-hidden="true">{{ labelOf(active) }}</p>
          <UiDateRangeCalendar
            :value="range"
            :active-end="active"
            :precision="datePrecision"
            :locale="displayLocale"
            :zone="zone"
            :disabled="disabled"
            :readonly="readonly"
            :dates="datesOf"
            @set="onSet"
            @day="onDay"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/datepicker';
@use '../../assets/scss/daterange';
@use '../../assets/scss/scope' as *;

#{$root} {
  @include datepicker.ui-datepicker;
  @include daterange.ui-daterange;
}
</style>
