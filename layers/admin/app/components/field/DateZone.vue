<script setup lang="ts">
import { useId } from 'vue'
import UiIcon from '../ui/Icon.vue'
import ZonePicker from './ZonePicker.vue'
import { noticeIcon } from '../../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  name: string
  siteZone: string | null
  required?: boolean
  error?: string | null
  disabled?: boolean
}>()

const model = defineModel<string | null>()
const { t } = useT()
const labelId = useId()
const errorId = useId()
</script>

<template>
  <div class="field-date-zone">
    <span :id="labelId" class="field-date-zone__label">{{ t('field.zone.label') }}</span>
    <ZonePicker
      v-model="model"
      :site-zone="siteZone"
      :disabled="disabled"
      :aria-label="t('field.zone.labelFor', { name })"
      :describedby="error ? errorId : undefined"
      :invalid="!!error"
      :required="required"
    />
    <p v-if="error" :id="errorId" class="field-date-zone__error" role="alert"><UiIcon :name="noticeIcon.error" :size="14" />{{ error }}</p>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-date-zone {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6) var(--k-space-8);
  }
  .field-date-zone .ui-combobox__anchor {
    flex: 1 1 14rem;
    min-inline-size: 0;
    max-inline-size: 24rem;
  }
  .field-date-zone__error {
    flex: 1 1 100%;
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-4);
    margin: 0;
    color: var(--k-danger-text);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);

    > svg { flex: none; }
  }
  .field-date-zone__label {
    flex: none;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);
  }
}
</style>
