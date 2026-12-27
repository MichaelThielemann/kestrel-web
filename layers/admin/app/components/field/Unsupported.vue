<script setup lang="ts">
import UiFieldset from '../ui/Fieldset.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<FieldComponentProps>()
defineModel<unknown>()
const { t } = useT()
</script>

<template>
  <UiFieldset
    :id="id"
    class="field-unsupported"
    :label="name"
    :hint="hint"
    :error="error"
    :warning="gap"
    :required="!!field.required"
  >
    <template #default="f">
      <div
        class="field-unsupported__note"
        :class="f.class"
        role="group"
        tabindex="0"
        :aria-label="`${name}: ${t('field.unsupported', { type: field.type })}`"
        :aria-invalid="f['aria-invalid']"
        :aria-describedby="f['aria-describedby']"
      >
        {{ t('field.unsupported', { type: field.type }) }}
      </div>
    </template>
  </UiFieldset>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-unsupported__note {
    padding: var(--k-space-6) var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-subtle);
    color: var(--k-text-secondary);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &.is-warning {
      @include mixins.warning-frame;
    }

    &[aria-invalid='true'] {
      @include mixins.invalid-frame($focus: true);
    }
  }
}
</style>
