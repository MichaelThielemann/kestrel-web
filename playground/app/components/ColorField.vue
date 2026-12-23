<script setup lang="ts">
import { computed } from 'vue'
import type { FieldComponentProps } from '#kestrel-admin/utils/field-component'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()

const viewOnly = useViewOnly()
const required = computed(() => props.field.required === true)
const swatch = computed(() => (/^#[0-9a-f]{6}$/.test(model.value ?? '') ? model.value ?? undefined : undefined))
</script>

<template>
  <KestrelUiField :id="id" :label="name" :error="error" :warning="gap" :required="required">
    <template #default="f">
      <span class="color-field">
        <span v-if="!viewOnly || model" class="color-field__swatch" :style="{ background: swatch }" aria-hidden="true" />
        <KestrelUiTextInput v-model="model" :disabled="disabled && !viewOnly" :readonly="viewOnly" v-bind="f" />
      </span>
    </template>
  </KestrelUiField>
</template>

<style lang="scss">
.admin .color-field {
  display: flex;
  align-items: center;
  gap: var(--k-space-6);
  min-inline-size: 0;

  &__swatch {
    flex: none;
    inline-size: 1.75rem;
    block-size: 1.75rem;
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-full);
    background: var(--k-bg-subtle);
  }
}
</style>
