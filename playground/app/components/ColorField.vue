<script setup lang="ts">
import { computed } from 'vue'
import type { FieldComponentProps } from '#kestrel-admin/utils/field-component'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()

const viewOnly = useViewOnly()
const { t } = useT()
const required = computed(() => props.field.required === true)
const swatch = computed(() => (/^#[0-9a-f]{6}$/.test(model.value ?? '') ? (model.value ?? undefined) : undefined))
</script>

<template>
  <KestrelUiField :id="id" :label="name" :error="error" :warning="gap" :required="required">
    <template #default="f">
      <span class="color-field">
        <span
          v-if="!viewOnly || model"
          class="color-field__swatch"
          :class="{ 'color-field__swatch--none': !swatch }"
          :style="{ background: swatch }"
          aria-hidden="true"
        />
        <span v-if="!swatch && !viewOnly" class="color-field__none">{{ t('common.noValue') }}</span>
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

    &--none {
      background:
        linear-gradient(
          to top right,
          transparent calc(50% - 1px),
          var(--k-border-strong) 50%,
          transparent calc(50% + 1px)
        ),
        var(--k-bg-subtle);
    }
  }

  &__none {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>
