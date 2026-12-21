<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import UiButton from '../ui/Button.vue'
import UiField from '../ui/Field.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import DateZone from './DateZone.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { datetimePrecision, isoToStored, storedToIso, storedValueText } from '../../utils/kestrel/datetime-value'
import { isKnownZone } from '../../utils/time-zones'
import { useDateZone } from '#kestrel-admin/composables/useDateZone'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()
const emit = defineEmits<{ 'update:zone': [zone: string | null] }>()

const model = defineModel<unknown>()

const precision = computed(() => datetimePrecision(props.field))
const required = computed(() => !!props.field.required)

const zone = useDateZone(() => props.zone)
const zoneBlocks = computed(() => zone.blocked.value)
const shownHint = computed(() => (zone.own.value ? [props.hint, t('field.zone.moves')].filter(Boolean).join(' ') : props.hint))

const unreadable = computed(() => model.value != null && model.value !== '' && !(typeof model.value === 'number' && Number.isFinite(model.value)))
const notice = computed(() => {
  if (zone.needsChoice.value) return t('field.zone.chooseFirst')
  if (zoneBlocks.value) return t('field.datetime.zone_unavailable')
  return zone.unknown.value === null ? undefined : t('field.zone.unknownFallback', { zone: zone.unknown.value, site: zone.name.value })
})
const shownError = computed(() => (unreadable.value ? t('field.datetime.unreadable', { value: storedValueText(model.value) }) : typedInvalid.value || incomplete.value ? null : props.error))
const root = ref<HTMLElement | null>(null)
function clearStored() {
  model.value = null
  void nextTick(() => root.value?.querySelector<HTMLElement>('.ui-datepicker__segment, input')?.focus())
}
const typedInvalid = ref(false)
const incomplete = ref(false)
const holdInput = useHeldInput(() => props.fieldKey, () => props.name, () => t('datePicker.incomplete'))
function onIncomplete(value: boolean) {
  incomplete.value = value
  holdInput(value)
}

const single = computed<string | null>({
  get: () => (zoneBlocks.value ? null : storedToIso(model.value, precision.value, zone.name.value)),
  set: (v) => { if (!zoneBlocks.value) model.value = isoToStored(v, precision.value, zone.name.value) },
})

function changeZone(chosen: string | null | undefined) {
  const next = chosen ?? null
  const wallClock = zoneBlocks.value ? null : storedToIso(model.value, precision.value, zone.name.value)
  emit('update:zone', next)
  const nextName = next !== null && isKnownZone(next) ? next : zone.site
  if (wallClock !== null && nextName !== null) model.value = isoToStored(wallClock, precision.value, nextName)
}
</script>

<template>
  <div ref="root" class="field-datetime">
    <UiField class="field-datetime__field" :id="id" :label="name" :hint="shownHint" :warning="notice" :error="shownError" :required="required">
      <template #default="f">
        <UiDatePicker
          v-model="single"
          :precision="precision"
          :disabled="disabled || zoneBlocks"
          :aria-label="name"
          :locale="lang"
          :time-zone="zone.name.value"
          :describedby="f['aria-describedby']"
          :invalid="f['aria-invalid'] === 'true'"
          :required="!!f.required"
          :reveal="!!error"
          @incomplete="onIncomplete"
        />
        <DateZone v-if="props.zone" :model-value="props.zone.value" :required="props.zone.required" :error="props.zone.error" :name="name" :site-zone="zone.site" :disabled="disabled" @update:model-value="changeZone" />
      </template>
    </UiField>
    <UiButton v-if="unreadable && !disabled" type="button" data-test="datetime-clear-stored" size="sm" variant="secondary" icon="x" @click="clearStored">{{ t('field.datetime.clearStored') }}</UiButton>
  </div>
</template>

<style lang="scss" scoped>
.field-datetime { display: flex; flex-direction: column; gap: var(--k-space-6); align-items: flex-start; }
.field-datetime__field { align-self: stretch; }
</style>
