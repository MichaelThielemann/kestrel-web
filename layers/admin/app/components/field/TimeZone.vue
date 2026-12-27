<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
import ZonePicker from './ZonePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import { isKnownZone, zoneLabel } from '../../utils/time-zones'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const { t } = useT()
const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()
const viewOnly = useViewOnly()

const site = siteTimeZone()
const siteZone = site.state === 'set' ? site.name : null
const required = computed(() => !!props.field.required)
const stored = computed(() => (typeof model.value === 'string' ? model.value : null))
const unknown = computed(() => stored.value !== null && !isKnownZone(stored.value))
const warning = computed(() =>
  unknown.value && stored.value !== null ? t('field.zone.unknown', { zone: stored.value }) : undefined,
)
const shown = computed(() =>
  stored.value === null
    ? siteZone === null
      ? t('field.zone.siteUnset')
      : `${zoneLabel(siteZone)} · ${t('field.zone.siteMark')}`
    : zoneLabel(stored.value),
)
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :warning="warning ?? gap" :error="error" :required="required">
    <template #default="f">
      <UiTextInput v-if="viewOnly" :model-value="shown" readonly v-bind="f" />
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
      />
    </template>
  </UiField>
</template>
