<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import UiButton from '../ui/Button.vue'
import UiField from '../ui/Field.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { datetimePrecision, isoToStored, storedToIso, storedValueText } from '../../utils/kestrel/datetime-value'
import { useDateZone } from '#kestrel-admin/composables/useDateZone'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { useT } from '#kestrel-admin/composables/useT'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { typedDateProblem } from '#kestrel-admin/composables/useTypedDate'
import type { HeldClock } from '../../utils/date-range'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()

const model = defineModel<unknown>()

const precision = computed(() => datetimePrecision(props.field))
const required = computed(() => !!props.field.required)

const viewOnly = useViewOnly()
const zone = useDateZone(() => props.zone)
const zoneBlocks = computed(() => zone.blocked.value)

const unreadable = computed(() => model.value != null && model.value !== '' && !(typeof model.value === 'number' && Number.isFinite(model.value)))
const stored = computed(() => (typeof model.value === 'number' && Number.isFinite(model.value) ? model.value : null))
const showsUtc = computed(() => zoneBlocks.value && stored.value !== null)
const shownZone = computed(() => (showsUtc.value ? 'UTC' : zone.name.value))
const label = computed(() => (showsUtc.value ? t('field.zone.utcLabel', { label: props.name }) : props.name))
const notice = computed(() => (zoneBlocks.value && !zone.own.value ? t('field.datetime.zone_unavailable') : undefined))
const shownError = computed(() => (unreadable.value ? t(viewOnly.value ? 'field.datetime.unreadableStored' : 'field.datetime.unreadable', { value: storedValueText(model.value) }) : typedInvalid.value || incomplete.value ? null : props.error))
const root = ref<HTMLElement | null>(null)
function clearStored() {
  model.value = null
  void nextTick(() => root.value?.querySelector<HTMLElement>('.ui-datepicker__segment, input')?.focus())
}
const typedInvalid = ref(false)
const incomplete = ref(false)
const cause = ref<string>()
const picker = useTemplateRef<{ held: () => { draft: HeldClock, text: string } | null, reset: () => void }>('picker')
const kept = ref<HeldClock | null>(null)
const holdInput = useHeldInput<HeldClock>(() => props.fieldKey, () => props.name, () => cause.value ?? t('datePicker.incomplete'), {
  listed: true,
  value: () => model.value,
  read: () => picker.value?.held() ?? null,
  restore: (draft) => {
    kept.value = draft
    incomplete.value = true
    cause.value = draft.typed ? typedDateProblem(draft.typed, lang.value, t)?.message : undefined
  },
  reset: () => {
    picker.value?.reset()
    kept.value = null
    incomplete.value = false
  },
})
function onIncomplete(value: boolean, why?: string) {
  incomplete.value = value
  cause.value = why
  holdInput(value)
}

const single = computed<string | null>({
  get: () => (zoneBlocks.value && !showsUtc.value ? null : storedToIso(model.value, precision.value, shownZone.value)),
  set: (v) => { if (!zoneBlocks.value) model.value = isoToStored(v, precision.value, zone.name.value) },
})
</script>

<template>
  <div ref="root" class="field-datetime">
    <UiField class="field-datetime__field" :id="id" :label="label" :hint="hint" :warning="notice ?? gap" :error="shownError" :required="required">
      <template #default="f">
        <UiDatePicker
          ref="picker"
          v-model="single"
          :held="kept"
          :precision="precision"
          :disabled="!viewOnly && (disabled || (zoneBlocks && !showsUtc))"
          :readonly="viewOnly || showsUtc"
          :aria-label="label"
          :locale="lang"
          :time-zone="shownZone"
          :describedby="f['aria-describedby']"
          :invalid="f['aria-invalid'] === 'true'"
          :warning="!!f.class"
          :required="!!f.required"
          :reveal="!!error"
          @incomplete="onIncomplete"
        />
      </template>
    </UiField>
    <UiButton v-if="unreadable && !viewOnly" type="button" :disabled="disabled" data-test="datetime-clear-stored" size="sm" variant="secondary" icon="x" @click="clearStored">{{ t('field.datetime.clearStored') }}</UiButton>
  </div>
</template>

<style lang="scss" scoped>
.field-datetime { display: flex; flex-direction: column; gap: var(--k-space-6); align-items: flex-start; }
.field-datetime__field { align-self: stretch; }
</style>
