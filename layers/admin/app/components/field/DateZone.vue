<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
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
  const name = typeof model.value === 'string' ? model.value : props.siteZone
  if (name === null) return t('field.zone.siteUnset')
  const offset = zoneOffset(name, props.at)
  return offset === '' ? zoneLabel(name) : `${zoneLabel(name)} · ${offset}`
})

const warning = computed(() => {
  if (model.value == null || model.value === '') {
    if (!props.required && props.siteZone !== null) return undefined
    return props.keeps === true ? t('field.zone.keptUntilChosen') : t('field.zone.chooseFirst')
  }
  if (typeof model.value !== 'string' || isKnownZone(model.value)) return undefined
  const zone = zoneLabel(model.value)
  return props.siteZone === null ? t('field.zone.unknownNoSite', { zone }) : t('field.zone.unknownFallback', { zone, site: zoneLabel(props.siteZone) })
})
</script>

<template>
  <UiField class="field-date-zone" :label="label" :hint="hint" :warning="warning" :error="error" :required="required">
    <template #default="f">
      <UiTextInput v-if="viewOnly" :model-value="shown" readonly v-bind="f" />
      <ZonePicker
        v-else
        v-model="model"
        :site-zone="siteZone"
        :disabled="disabled"
        :input-id="f.id"
        :invalid="f['aria-invalid'] === 'true'"
        :describedby="f['aria-describedby']"
        :required="f.required"
        :at="at"
      />
    </template>
  </UiField>
</template>
