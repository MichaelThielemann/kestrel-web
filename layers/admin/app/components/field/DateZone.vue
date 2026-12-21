<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
import ZonePicker from './ZonePicker.vue'
import { zoneLabel } from '../../utils/time-zones'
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
</script>

<template>
  <UiField class="field-date-zone" :label="label" :hint="hint" :error="error" :required="required">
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
