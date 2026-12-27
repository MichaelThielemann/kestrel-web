<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiBreakableText from '../ui/BreakableText.vue'
import ZonePicker from './ZonePicker.vue'
import { isKnownZone, zoneLabel, zoneOffset } from '../../utils/time-zones'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  label: string
  siteZone: string | null
  hint?: string
  required?: boolean
  error?: string | null
  disabled?: boolean
  at?: number
  keeps?: boolean
}>()

const model = defineModel<string | null>()
const { t } = useT()
const viewOnly = useViewOnly()

const shown = computed(() => {
  if (viewOnly.value && props.required && !model.value) return '—'
  const name = typeof model.value === 'string' ? model.value : props.siteZone
  if (name === null) return t('field.zone.siteUnset')
  const offset = zoneOffset(name, props.at)
  return offset === '' ? zoneLabel(name) : `${zoneLabel(name)} · ${offset}`
})

const warning = computed(() => {
  if (model.value == null || model.value === '') {
    if (viewOnly.value || (!props.required && props.siteZone !== null)) return undefined
    return props.keeps === true ? t('field.zone.keptUntilChosen') : t('field.zone.chooseFirst')
  }
  if (typeof model.value !== 'string' || isKnownZone(model.value)) return undefined
  const zone = zoneLabel(model.value)
  return props.siteZone === null
    ? t('field.zone.unknownNoSite', { zone })
    : t('field.zone.unknownFallback', { zone, site: zoneLabel(props.siteZone) })
})
</script>

<template>
  <UiField
    class="field-date-zone"
    :label="label"
    :hint="viewOnly ? undefined : hint"
    :warning="warning"
    :error="error"
    :required="required"
  >
    <template #default="f">
      <output
        v-if="viewOnly"
        :id="f.id"
        class="field-date-zone__readonly"
        tabindex="0"
        :aria-describedby="f['aria-describedby']"
        ><UiBreakableText :text="shown"
      /></output>
      <ZonePicker
        v-else
        v-model="model"
        :site-zone="siteZone"
        :disabled="disabled"
        :input-id="f.id"
        :invalid="f['aria-invalid'] === 'true'"
        :warning="!!f.class"
        :describedby="f['aria-describedby']"
        :required="f.required"
        :at="at"
      />
    </template>
  </UiField>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-date-zone__readonly {
    @include mixins.focus-ring;
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: var(--k-h-control);
    padding: var(--k-space-4) var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-subtle);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }
}
</style>
