<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
import ZonePicker from './ZonePicker.vue'
import { isKnownZone, zoneLabel } from '../../utils/time-zones'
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
}>()

const model = defineModel<string | null>()
const { t } = useT()
const viewOnly = useViewOnly()

const shown = computed(() => {
  if (typeof model.value === 'string') return zoneLabel(model.value)
  return props.siteZone === null ? t('field.zone.siteUnset') : t('field.zone.site', { zone: props.siteZone })
})

const warning = computed(() => {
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
