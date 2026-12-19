<script setup lang="ts">
import { ref, useId } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

defineProps<{ alias?: string; disabled?: boolean }>()
const emit = defineEmits<{ update: [value: string] }>()

const { t } = useT()
const viewOnly = useViewOnly()
const open = ref(false)
const panelId = useId()
</script>

<template>
  <div class="block-alias">
    <KestrelUiButton
      variant="bare"
      class="block-alias__toggle"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="open = !open"
    >
      <KestrelUiIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="14" />
      <span class="block-alias__label">{{ t('blocks.aliasLabel') }}</span>
      <span v-if="alias && !open" class="block-alias__value">{{ alias }}</span>
    </KestrelUiButton>
    <div v-show="open" :id="panelId" class="block-alias__panel">
      <KestrelUiField :label="t('blocks.aliasLabel')" :hint="viewOnly ? undefined : t('blocks.aliasHint')">
        <template #default="f">
          <KestrelUiTextInput
            :model-value="alias ?? ''"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            maxlength="200"
            v-bind="f"
            @update:model-value="(v) => emit('update', v ?? '')"
          />
        </template>
      </KestrelUiField>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-alias {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);

    &__toggle {
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      min-block-size: var(--k-h-control-sm);
      padding: 0 var(--k-space-4);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      color: var(--k-text-secondary);
      font: inherit;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      text-align: start;
      cursor: pointer;

      @include mixins.hover {
        background: var(--k-bg-subtle);
        color: var(--k-text);
      }
    }
    &__label {
      flex: 0 0 auto;
    }
    &__value {
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: var(--k-weight-regular);
      color: var(--k-text-muted);
    }
  }
}
</style>
