<script setup lang="ts">
import { computed, ref } from 'vue'
import UiField from '../ui/Field.vue'
import UiTimeInput from '../ui/TimeInput.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import { datetimePrecision, isoToStored, storedToIso } from '../../utils/kestrel/datetime-value'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()

const model = defineModel<unknown>()

const cfg = computed(() => ({ precision: datetimePrecision(props.field) }))
const required = computed(() => !!props.field.required)
const isTime = computed(() => cfg.value.precision === 'time')
const pickerPrecision = computed<'date' | 'datetime'>(() => (cfg.value.precision === 'date' ? 'date' : 'datetime'))

const zone = siteTimeZone()
const zoneName = zone.state === 'set' ? zone.name : 'UTC'
const zoneBlocks = zone.state !== 'set'

const unreadable = computed(() => model.value != null && model.value !== '' && !(typeof model.value === 'number' && Number.isFinite(model.value)))
const notice = computed(() => (zoneBlocks ? t('field.datetime.zone_unavailable') : unreadable.value ? t('field.datetime.unreadable') : undefined))
const typedInvalid = ref(false)
const incomplete = ref(false)
const holdInput = useHeldInput(() => props.fieldKey, () => props.name, () => t('datePicker.incomplete'))
function onIncomplete(value: boolean) {
  incomplete.value = value
  holdInput(value)
}

const single = computed<string | null>({
  get: () => (zoneBlocks ? null : storedToIso(model.value, cfg.value.precision, zoneName)),
  set: (v) => { if (!zoneBlocks) model.value = isoToStored(v, cfg.value.precision, zoneName) },
})
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :warning="notice" :error="typedInvalid || incomplete ? null : error" :required="required">
    <template #default="f">
      <UiTimeInput v-if="isTime" v-model="single" :disabled="disabled || zoneBlocks" v-bind="f" @invalid="typedInvalid = $event" />
      <UiDatePicker
        v-else
        v-model="single"
        :precision="pickerPrecision"
        :disabled="disabled || zoneBlocks"
        :aria-label="name"
        :locale="lang"
        :time-zone="zoneName"
        :describedby="f['aria-describedby']"
        :invalid="f['aria-invalid'] === 'true'"
        :required="!!f.required"
        :reveal="!!error"
        @incomplete="onIncomplete"
      />
    </template>
  </UiField>
</template>
