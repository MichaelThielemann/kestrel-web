<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiTimeInput from '../ui/TimeInput.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { joinHints } from '../../utils/field-hint'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import { isoToStored, storedToIso } from '../../utils/kestrel/datetime-value'
import { zoneLabel } from '../../utils/zone-label'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()

const model = defineModel<unknown>()

const cfg = computed(() => {
  const field = props.field
  if (!fieldIs(field, 'datetime')) return { precision: 'datetime' as const }
  return { precision: field.options?.precision ?? 'datetime' }
})
const required = computed(() => !!props.field.required)
const isTime = computed(() => cfg.value.precision === 'time')
const pickerPrecision = computed<'date' | 'datetime'>(() => (cfg.value.precision === 'date' ? 'date' : 'datetime'))

const zone = siteTimeZone()
const zoneName = zone.state === 'set' ? zone.name : null
const zoneUnknown = zone.state === 'unknown'

const unreadable = computed(() => model.value != null && model.value !== '' && !(typeof model.value === 'number' && Number.isFinite(model.value)))
const notice = computed(() => (zoneUnknown ? t('field.datetime.zone_unavailable') : unreadable.value ? t('field.datetime.unreadable') : undefined))
const zoneHint = computed(() => {
  if (!zoneName) return undefined
  const at = typeof model.value === 'number' && Number.isFinite(model.value) ? new Date(model.value) : new Date()
  return t('field.datetime.zone_field', { zone: zoneLabel(zoneName, at) })
})

const single = computed<string | null>({
  get: () => (zoneUnknown ? null : storedToIso(model.value, cfg.value.precision, zoneName)),
  set: (v) => { if (!zoneUnknown) model.value = isoToStored(v, cfg.value.precision, zoneName) },
})
</script>

<template>
  <UiField :id="id" :label="name" :hint="joinHints(hint, notice, zoneHint)" :error="error" :required="required">
    <template #default="f">
      <UiTimeInput v-if="isTime" v-model="single" :disabled="disabled || zoneUnknown" v-bind="f" />
      <UiDatePicker
        v-else
        v-model="single"
        :precision="pickerPrecision"
        :disabled="disabled || zoneUnknown"
        :aria-label="name"
        :locale="lang"
        :time-zone="zoneName ?? undefined"
        :describedby="f['aria-describedby']"
        :invalid="f['aria-invalid'] === 'true'"
        :required="!!f.required"
      />
    </template>
  </UiField>
</template>
