<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import UiField from '../ui/Field.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import DateZone from './DateZone.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { resolveLocalized } from '../../utils/localized'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { isKnownZone } from '../../utils/time-zones'
import { useDateZone } from '#kestrel-admin/composables/useDateZone'
import { dateRangeDuration, dateRangeMode, dateRangeProblem, dateRangeToText, isDateRange, textToDateRange, type DateRangeText } from '../../utils/kestrel/date-range-value'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()
const emit = defineEmits<{ 'update:zone': [zone: string | null] }>()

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
const shownHint = computed(() => (zone.own.value ? [props.hint, t('field.zone.moves')].filter(Boolean).join(' ') : props.hint))

const unreadable = computed(() => model.value != null && !isDateRange(model.value, mode.value))
const notice = computed(() => {
  if (zone.needsChoice.value) return t('field.zone.chooseFirst')
  if (zoneBlocks.value) return t('field.datetime.zone_unavailable')
  if (zone.unknown.value !== null) return t('field.zone.unknownFallback', { zone: zone.unknown.value, site: zone.name.value })
  return unreadable.value ? t('field.datetime.unreadable') : undefined
})
const typedInvalid = reactive({ from: false, to: false })
const incomplete = ref(false)
const holdInput = useHeldInput(() => props.fieldKey, () => props.name, () => t('dateRange.incomplete'))
function onIncomplete(value: boolean) {
  incomplete.value = value
  holdInput(value)
}
const duration = computed(() => (zoneBlocks.value || typedInvalid.from || typedInvalid.to ? null : dateRangeDuration(model.value, lang.value, mode.value)))

const text = computed<DateRangeText>({
  get: () => (zoneBlocks.value ? { from: null, to: null } : dateRangeToText(model.value, mode.value, zoneName.value)),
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

function changeZone(chosen: string | null | undefined) {
  const next = chosen ?? null
  const wallClock = zoneBlocks.value ? null : dateRangeToText(model.value, mode.value, zoneName.value)
  emit('update:zone', next)
  const nextName = next !== null && isKnownZone(next) ? next : zone.site
  if (wallClock !== null && nextName !== null && isDateRange(model.value, mode.value)) model.value = textToDateRange(wallClock, mode.value, nextName, undefined)
}

function onInvalid(end: 'from' | 'to', invalid: boolean) {
  typedInvalid[end] = invalid
}
</script>

<template>
  <UiField :id="id" :label="name" :hint="shownHint" :warning="notice" :error="shownError" :required="required" :counter="duration ?? undefined">
    <template #default="f">
      <UiDateRangePicker
        v-model="text"
        :precision="mode"
        :disabled="(disabled && !viewOnly) || zoneBlocks"
        :readonly="viewOnly"
        :aria-label="name"
        :from-label="labels.from"
        :to-label="labels.to"
        :locale="lang"
        :time-zone="zoneName"
        :describedby="f['aria-describedby']"
        :invalid="invalidPart(f['aria-invalid'])"
        :required="!!f.required"
        :from-id="f.id"
        @invalid="onInvalid"
        :reveal="!!error"
        @incomplete="onIncomplete"
      />
      <DateZone v-if="props.zone && mode !== 'time'" :model-value="props.zone.value" :required="props.zone.required" :error="props.zone.error" :name="name" :site-zone="zone.site" :disabled="disabled" @update:model-value="changeZone" />
    </template>
  </UiField>
</template>
