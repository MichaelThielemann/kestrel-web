<script setup lang="ts">
import type { FieldComponentProps } from '../../utils/field-component'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<FieldComponentProps>()
defineModel<unknown>()
const { t } = useT()
</script>

<template>
  <div class="field-unsupported">
    <span class="field-unsupported__label">{{ name }}</span>
    <p class="field-unsupported__note">{{ t('field.unsupported', { type: field.type }) }}</p>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-unsupported {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);

    &__label {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
    }
    &__note {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
      padding: var(--k-space-6) var(--k-space-8);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-subtle);
    }
  }
}
</style>
