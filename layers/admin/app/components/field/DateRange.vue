<script setup lang="ts">
import { computed, reactive } from 'vue'
import UiField from '../ui/Field.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { joinHints } from '../../utils/field-hint'
import { resolveLocalized } from '../../utils/localized'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import { dateRangeDuration, dateRangeMode, dateRangeProblem, dateRangeToText, isDateRange, textToDateRange, type DateRangeText } from '../../utils/kestrel/date-range-value'
import { useT } from '#kestrel-admin/composables/useT'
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

const zone = siteTimeZone()
const zoneName = zone.state === 'set' ? zone.name : 'UTC'
const zoneBlocks = computed(() => zone.state !== 'set' && mode.value !== 'time')

const unreadable = computed(() => model.value != null && !isDateRange(model.value, mode.value))
const notice = computed(() => (zoneBlocks.value ? t('field.datetime.zone_unavailable') : unreadable.value ? t('field.datetime.unreadable') : undefined))
const typedInvalid = reactive({ from: false, to: false })
const duration = computed(() => (zoneBlocks.value || typedInvalid.from || typedInvalid.to ? null : dateRangeDuration(model.value, lang.value, mode.value)))

const text = computed<DateRangeText>({
  get: () => (zoneBlocks.value ? { from: null, to: null } : dateRangeToText(model.value, mode.value, zoneName)),
  set: (next) => {
    if (!zoneBlocks.value) model.value = textToDateRange(next, mode.value, zoneName, model.value)
  },
})

const problem = computed(() => (zoneBlocks.value ? null : dateRangeProblem(model.value, required.value, mode.value)))
const shownError = computed(() => {
  if (typedInvalid.from || typedInvalid.to || !props.error) return null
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
}
</script>

<template>
  <UiField :id="id" :label="name" :hint="joinHints(hint, notice)" :error="shownError" :required="required">
    <template v-if="duration" #aside>{{ duration }}</template>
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
      />
    </template>
  </UiField>
</template>
