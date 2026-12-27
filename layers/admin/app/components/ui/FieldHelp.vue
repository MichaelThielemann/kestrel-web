<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  name: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
}>()

const { t } = useT()
</script>

<template>
  <KestrelUiPopover :side="side ?? 'top'" :align="align ?? 'start'">
    <template #trigger>
      <KestrelUiButton variant="icon" icon="info" class="ui-field-help" :aria-label="t('field.helpFor', { name })" />
    </template>
    <div class="ui-field-help__text"><slot /></div>
  </KestrelUiPopover>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-help-pair {
    display: inline-flex;
    align-items: center;
    gap: 0;
    min-inline-size: 0;
  }
  .ui-field-help {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    vertical-align: middle;
    inline-size: 24px;
    min-inline-size: 24px;
    block-size: 24px;
    min-block-size: 24px;
    margin-block: -4px;
    padding: 0;
    border-radius: var(--k-radius-full);
    color: var(--k-text-muted);

    &:focus-visible {
      outline-offset: calc(-1 * var(--k-focus-width));
    }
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
  .ui-field-help__text {
    max-inline-size: min(22rem, calc(100vw - 96px));
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text);

    p {
      margin: 0;
    }
    p + p {
      margin-block-start: var(--k-space-4);
    }
  }
}
</style>
