<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import UiButton from '../ui/Button.vue'
import UiField from '../ui/Field.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { datetimePrecision, isoToStored, storedToIso, storedValueText } from '../../utils/kestrel/datetime-value'
import { useDateZone } from '#kestrel-admin/composables/useDateZone'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()

const model = defineModel<unknown>()

const precision = computed(() => datetimePrecision(props.field))
const required = computed(() => !!props.field.required)

const viewOnly = useViewOnly()
const zone = useDateZone(() => props.zone)
const zoneBlocks = computed(() => zone.blocked.value)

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
</script>

<template>
  <div ref="root" class="field-datetime">
    <UiField class="field-datetime__field" :id="id" :label="name" :hint="hint" :warning="notice" :error="shownError" :required="required">
      <template #default="f">
        <UiDatePicker
          v-model="single"
          :precision="precision"
          :disabled="(disabled && !viewOnly) || zoneBlocks"
          :readonly="viewOnly"
          :aria-label="name"
          :locale="lang"
          :time-zone="zone.name.value"
          :describedby="f['aria-describedby']"
          :invalid="f['aria-invalid'] === 'true'"
          :required="!!f.required"
          :reveal="!!error"
          @incomplete="onIncomplete"
        />
      </template>
    </UiField>
    <UiButton v-if="unreadable && !disabled && !viewOnly" type="button" data-test="datetime-clear-stored" size="sm" variant="secondary" icon="x" @click="clearStored">{{ t('field.datetime.clearStored') }}</UiButton>
  </div>
</template>

<style lang="scss" scoped>
.field-datetime { display: flex; flex-direction: column; gap: var(--k-space-6); align-items: flex-start; }
.field-datetime__field { align-self: stretch; }
</style>
