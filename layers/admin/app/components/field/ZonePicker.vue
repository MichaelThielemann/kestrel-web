<script setup lang="ts">
import { computed, ref } from 'vue'
import UiCombobox from '../ui/Combobox.vue'
import { SITE_ZONE_VALUE, zoneOptions, zoneSelection, type SiteZone } from '../../utils/time-zones'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  siteZone: string | null
  disabled?: boolean
  inputId?: string
  ariaLabel?: string
  invalid?: boolean
  warning?: boolean
  describedby?: string
  required?: boolean
  at?: number
}>()

const model = defineModel<string | null>()
const { t } = useT()
const term = ref('')

const site = computed<SiteZone>(() => ({
  zone: props.siteZone,
  title: t('field.zone.siteUnset'),
  mark: t('field.zone.siteMark'),
}))
const options = computed(() =>
  zoneOptions(term.value, props.required ? null : site.value, t('field.zone.other'), props.at),
)
const selected = computed(() =>
  props.required && model.value == null ? [] : [zoneSelection(model.value ?? null, site.value, props.at)],
)
const chosen = computed<string | string[] | null>({
  get: () => model.value ?? (props.required ? null : SITE_ZONE_VALUE),
  set: (value) => {
    model.value = typeof value === 'string' && value !== SITE_ZONE_VALUE ? value : null
  },
})
</script>

<template>
  <div class="zone-picker">
    <UiCombobox
      v-model="chosen"
      :options="options"
      :selected="selected"
      :disabled="disabled"
      :input-id="inputId"
      :aria-label="ariaLabel"
      :invalid="invalid"
      :warning="warning"
      :describedby="describedby"
      :required="required"
      :clearable="false"
      break-names
      :placeholder="t('field.choice.placeholder')"
      content-class="ui-combobox__content--anchored"
      @search="term = $event"
    />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .zone-picker .ui-combobox__value {
    white-space: normal;
  }
}
</style>
