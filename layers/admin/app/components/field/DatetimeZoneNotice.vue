<script setup lang="ts">
import { computed } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import UiAlert from '../ui/Alert.vue'
import { hasDatetimeField } from '../../utils/kestrel/datetime-value'
import { zoneFieldsOf } from '../../utils/kestrel/zone-field'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ fields: Record<string, FieldDef> }>()
const { t } = useT()

const zone = siteTimeZone()
const shown = computed(
  () =>
    zone.state !== 'unset' &&
    hasDatetimeField(props.fields) &&
    (zone.state === 'unknown' || zoneFieldsOf(props.fields).size === 0),
)
</script>

<template>
  <template v-if="shown && zone.state !== 'unset'">
    <UiAlert v-if="zone.state === 'unknown'" variant="warning" class="field-zone-notice">
      {{ t('field.datetime.zone_unknown', { zone: zone.name }) }}
    </UiAlert>
    <p v-else class="field-zone-hint">{{ t('field.datetime.zone_hint', { zone: zone.name }) }}</p>
  </template>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-zone-hint {
    margin: 0;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text-secondary);
  }
}
</style>
