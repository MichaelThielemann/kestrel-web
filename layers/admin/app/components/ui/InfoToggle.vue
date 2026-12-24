<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ label: string }>()
const open = defineModel<boolean>('open', { default: false })
const panelId = `${useId()}-info`
</script>

<template>
  <div class="ui-info-toggle">
    <div class="ui-info-toggle__head">
      <div class="ui-info-toggle__title"><slot name="head" /></div>
      <KestrelUiButton
        variant="icon"
        icon="info"
        class="ui-info-toggle__button"
        :aria-label="label"
        :aria-expanded="open"
        :aria-controls="panelId"
        @click="open = !open"
      />
    </div>
    <div :id="panelId" class="ui-info-toggle__panel" :hidden="!open"><slot /></div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} .ui-info-toggle {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  min-width: 0;

  &__head {
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-6);
  }

  &__title {
    flex: 1 1 auto;
    min-width: 0;
    padding-block: var(--k-space-2);
  }

  &__button {
    flex: 0 0 auto;
    min-inline-size: var(--k-h-target-min);
    min-block-size: var(--k-h-target-min);
    padding: 0;
    border-radius: var(--k-radius-full);
    color: var(--k-text-muted);

    @include mixins.hover {
      background: var(--ui-button-hover, var(--k-bg-subtle));
      color: var(--k-text);
    }
    &:active {
      background: var(--k-bg-active);
    }
    &[aria-expanded='true'] {
      color: var(--k-accent);
    }
  }

  &__panel {
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text-secondary);
  }

  &__panel[hidden] {
    display: none;
  }
}
</style>
