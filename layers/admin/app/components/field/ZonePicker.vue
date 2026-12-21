<script setup lang="ts">
import { computed, ref } from 'vue'
import UiCombobox from '../ui/Combobox.vue'
import { SITE_ZONE_VALUE, zoneOptions, zoneSelection } from '../../utils/time-zones'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  siteZone: string | null
  disabled?: boolean
  inputId?: string
  ariaLabel?: string
  invalid?: boolean
  describedby?: string
  required?: boolean
}>()

const model = defineModel<string | null>()
const { t } = useT()
const term = ref('')

const siteLabel = computed(() => (props.siteZone === null ? t('field.zone.siteUnset') : t('field.zone.site', { zone: props.siteZone })))
const options = computed(() => zoneOptions(term.value, props.required ? null : siteLabel.value, t('field.zone.other')))
const selected = computed(() => (props.required && model.value == null ? [] : [zoneSelection(model.value ?? null, siteLabel.value)]))
const chosen = computed<string | string[] | null>({
  get: () => model.value ?? (props.required ? null : SITE_ZONE_VALUE),
  set: (value) => { model.value = typeof value === 'string' && value !== SITE_ZONE_VALUE ? value : null },
})
</script>

<template>
  <UiCombobox
    v-model="chosen"
    :options="options"
    :selected="selected"
    :disabled="disabled"
    :input-id="inputId"
    :aria-label="ariaLabel"
    :invalid="invalid"
    :describedby="describedby"
    :required="required"
    :clearable="false"
    :placeholder="t('field.zone.choose')"
    @search="term = $event"
  />
</template>
