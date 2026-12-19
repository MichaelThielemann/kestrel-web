<script setup lang="ts">
import { computed, ref, shallowRef, useId, type ShallowRef } from 'vue'
import { DateFieldRoot, DateFieldInput, PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent, PopoverArrow } from 'reka-ui'
import { getLocalTimeZone, type DateValue } from '@internationalized/date'
import UiIcon from './Icon.vue'
import UiDateRangeCalendar from './DateRangeCalendar.vue'
import UiDateRangeTimes from './DateRangeTimes.vue'
import { isoToDate, dateToIso, type IsoPrecision } from '../../utils/iso-date'
import { segmentText } from '../../utils/date-segment'
import { normalizeRange, type DateRangeValue, type RangeEnd } from '../../utils/date-range'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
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
  }>(),
  { precision: 'datetime', disabled: false, readonly: false, invalid: false },
)
const model = defineModel<DateRangeValue | null>()
const emit = defineEmits<{ invalid: [end: RangeEnd, invalid: boolean] }>()

const ENDS: readonly RangeEnd[] = ['from', 'to']
const range = computed(() => normalizeRange(model.value))
const displayLocale = computed(() => props.locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'))
const zone = computed(() => props.timeZone ?? getLocalTimeZone())
const datePrecision = computed<IsoPrecision>(() => (props.precision === 'date' ? 'date' : 'datetime'))
const granularity = computed(() => (props.precision === 'date' ? 'day' : 'minute'))
const labelIds: Record<RangeEnd, string> = { from: useId(), to: useId() }
const contentId = useId()

const open = ref(false)
const active = ref<RangeEnd>('from')
let opener: RangeEnd = 'from'
let interactedOutside = false
const endEls: Record<RangeEnd, ShallowRef<HTMLElement | null>> = { from: shallowRef(null), to: shallowRef(null) }
const triggerEls: Record<RangeEnd, ShallowRef<HTMLElement | null>> = { from: shallowRef(null), to: shallowRef(null) }
const anchor = computed(() => endEls[active.value].value ?? undefined)
const contentLabel = computed(() => (props.precision === 'date'
  ? t('dateRange.chooseDate', { label: labelOf(active.value) })
  : t('dateRange.chooseDateTime', { label: labelOf(active.value) })))

function labelOf(end: RangeEnd): string {
  return end === 'from' ? props.fromLabel ?? t('dateRange.from') : props.toLabel ?? t('dateRange.to')
}

function invalidOf(end: RangeEnd): boolean {
  return props.invalid === true || props.invalid === end
}

function valueOf(end: RangeEnd): DateValue | undefined {
  return isoToDate(range.value[end], datePrecision.value)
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
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :from-id="fromId"
      @set="write"
      @invalid="(end, invalid) => emit('invalid', end, invalid)"
    />
    <PopoverRoot v-else v-model:open="open">
      <PopoverAnchor :reference="anchor" class="ui-daterange__anchor" />
      <div class="ui-daterange__ends">
        <div v-for="end in ENDS" :key="end" :ref="(el) => setEl(endEls, end, el)" class="ui-daterange__end">
          <span :id="labelIds[end]" class="ui-daterange__label">{{ labelOf(end) }}</span>
          <DateFieldRoot
            :id="end === 'from' ? fromId : undefined"
            v-slot="{ segments }"
            :model-value="valueOf(end)"
            :granularity="granularity"
            :disabled="disabled"
            :readonly="readonly"
            :locale="displayLocale"
            class="ui-datepicker__field ui-daterange__field"
            :aria-labelledby="labelIds[end]"
            :aria-invalid="invalidOf(end) || undefined"
            :aria-required="required || undefined"
            :data-warning="warning || undefined"
            :data-active="(open && active === end) || undefined"
            @update:model-value="(v: DateValue | undefined) => write(end, dateToIso(v))"
          >
            <span class="ui-datepicker__segments">
              <DateFieldInput v-for="item in segments" :key="item.part" :part="item.part" class="ui-datepicker__segment">{{ segmentText(item.part, item.value) }}</DateFieldInput>
            </span>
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
          </DateFieldRoot>
        </div>
      </div>
      <PopoverPortal :to="portalTarget">
        <PopoverContent
          :id="contentId"
          class="ui-datepicker__content"
          :aria-label="contentLabel"
          align="start"
          :side-offset="6"
          :collision-padding="8"
          @open-auto-focus="focusInitialDay"
          @close-auto-focus="returnFocus"
          @interact-outside="onInteractOutside"
        >
          <PopoverArrow class="ui-datepicker__arrow" />
          <UiDateRangeCalendar
            :value="range"
            :active-end="active"
            :precision="datePrecision"
            :locale="displayLocale"
            :zone="zone"
            :disabled="disabled"
            :readonly="readonly"
            @set="onSet"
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
