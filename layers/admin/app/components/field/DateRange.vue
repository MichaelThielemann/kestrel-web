<script setup lang="ts">
import { computed, reactive, ref, useTemplateRef } from 'vue'
import UiField from '../ui/Field.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { resolveLocalized } from '../../utils/localized'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { storedValueText } from '../../utils/kestrel/datetime-value'
import { useDateZone } from '#kestrel-admin/composables/useDateZone'
import { dateRangeDuration, dateRangeMode, dateRangeProblem, dateRangeToText, isDateRange, textToDateRange, type DateRangeText } from '../../utils/kestrel/date-range-value'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { typedDateProblem } from '#kestrel-admin/composables/useTypedDate'
import type { HeldClock } from '../../utils/date-range'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()

const model = defineModel<unknown>()
const viewOnly = useViewOnly()

const mode = computed(() => dateRangeMode(props.field))
const labels = computed(() => {
  const field = props.field
  const options = fieldIs(field, 'dateRange') ? field.options : undefined
  return { from: resolveLocalized(options?.fromLabel, lang.value), to: resolveLocalized(options?.toLabel, lang.value) }
})
const required = computed(() => !!props.field.required)

const zone = useDateZone(() => props.zone)
const zoneName = computed(() => zone.name.value)
const zoneBlocks = computed(() => zone.blocked.value && mode.value !== 'time')

const unreadable = computed(() => model.value != null && !isDateRange(model.value, mode.value))
const showsUtc = computed(() => zoneBlocks.value && isDateRange(model.value, mode.value) && (model.value.from !== null || model.value.to !== null))
const shownZone = computed(() => (showsUtc.value ? 'UTC' : zoneName.value))
const label = computed(() => (showsUtc.value ? t('field.zone.utcLabel', { label: props.name }) : props.name))
const notice = computed(() => {
  if (zoneBlocks.value) return zone.own.value ? undefined : t('field.datetime.zone_unavailable')
  return unreadable.value ? t(viewOnly.value ? 'field.datetime.unreadableStored' : 'field.datetime.unreadable', { value: storedValueText(model.value) }) : undefined
})
const typedInvalid = reactive({ from: false, to: false })
const incomplete = ref(false)
const cause = ref<string>()
const picker = useTemplateRef<{ held: () => { draft: Record<'from' | 'to', HeldClock>, text: string } | null, reset: () => void }>('picker')
const kept = ref<Record<'from' | 'to', HeldClock> | null>(null)
const holdInput = useHeldInput<Record<'from' | 'to', HeldClock>>(() => props.fieldKey, () => props.name, () => cause.value ?? t(mode.value === 'time' ? 'timeInput.invalid' : 'dateRange.incomplete'), {
  listed: true,
  value: () => model.value,
  read: () => picker.value?.held() ?? null,
  restore: (draft) => {
    kept.value = draft
    typedInvalid.from = draft.from.rejected !== null
    typedInvalid.to = draft.to.rejected !== null
    incomplete.value = mode.value !== 'time'
    const typed = draft.from.typed ?? draft.to.typed
    cause.value = typed ? typedDateProblem(typed, lang.value, t)?.message : undefined
  },
  reset: () => {
    picker.value?.reset()
    kept.value = null
    typedInvalid.from = false
    typedInvalid.to = false
    incomplete.value = false
  },
})
const reportHeld = () => holdInput(incomplete.value || typedInvalid.from || typedInvalid.to)
function onIncomplete(value: boolean, why?: string) {
  incomplete.value = value
  cause.value = why
  reportHeld()
}
const duration = computed(() => (zoneBlocks.value || incomplete.value || typedInvalid.from || typedInvalid.to ? null : dateRangeDuration(model.value, lang.value, mode.value)))

const text = computed<DateRangeText>({
  get: () => (zoneBlocks.value && !showsUtc.value ? { from: null, to: null } : dateRangeToText(model.value, mode.value, shownZone.value)),
  set: (next) => {
    if (!zoneBlocks.value) model.value = textToDateRange(next, mode.value, zoneName.value, model.value)
  },
})

const problem = computed(() => (zoneBlocks.value ? null : dateRangeProblem(model.value, required.value, mode.value)))
const shownError = computed(() => {
  if (typedInvalid.from || typedInvalid.to || incomplete.value || !props.error) return null
  if (problem.value === 'bothEnds') return t('validation.dateRangeBothEnds')
  if (problem.value === 'order') return t('validation.dateRangeOrder')
  return props.error
})

function invalidPart(ariaInvalid: string | undefined): boolean | 'from' | 'to' {
  if (typedInvalid.from || typedInvalid.to) return typedInvalid.from && typedInvalid.to ? true : typedInvalid.from ? 'from' : 'to'
  if (ariaInvalid !== 'true') return false
  if (problem.value === 'order') return 'to'
  if (problem.value === 'bothEnds' && isDateRange(model.value, mode.value)) return model.value.from === null ? 'from' : 'to'
  return true
}

function onInvalid(end: 'from' | 'to', invalid: boolean) {
  typedInvalid[end] = invalid
  reportHeld()
}
</script>

<template>
  <UiField :id="id" :label="label" :hint="hint" :warning="notice ?? gap" :error="shownError" :required="required" :counter="duration ?? undefined">
    <template #default="f">
      <UiDateRangePicker
        ref="picker"
        v-model="text"
        :held="kept"
        :precision="mode"
        :disabled="!viewOnly && (disabled || (zoneBlocks && !showsUtc))"
        :readonly="viewOnly || showsUtc"
        :aria-label="label"
        :from-label="labels.from"
        :to-label="labels.to"
        :locale="lang"
        :time-zone="shownZone"
        :describedby="f['aria-describedby']"
        :invalid="invalidPart(f['aria-invalid'])"
        :warning="!!f.class"
        :required="!!f.required"
        :from-id="f.id"
        @invalid="onInvalid"
        :reveal="!!error"
        @incomplete="onIncomplete"
      />
    </template>
  </UiField>
</template>
