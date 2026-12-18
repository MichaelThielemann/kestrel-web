<script setup lang="ts">
import { presenceText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[] }>()

const { t, lang } = useT()
const text = computed(() => presenceText(t, lang.value, props.names))
</script>

<template>
  <KestrelUiLiveStatus :message="text" />
  <KestrelUiTooltip v-if="text" side="bottom" touch>
    <KestrelUiButton variant="bare" class="presence-status">
      <KestrelUiIcon name="users" :size="14" class="presence-status__icon" />
      <span class="presence-status__text"><span class="presence-status__line">{{ text }}</span></span>
    </KestrelUiButton>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .presence-status {
    display: inline-flex;
    flex: 0 100000 auto;
    align-items: center;
    gap: var(--k-space-6);
    min-width: calc(14px + 2 * var(--k-space-4));
    max-width: 28ch;
    padding: 0 var(--k-space-4);
    border: 0;
    border-radius: var(--k-radius-sm);
    background: none;
    color: var(--k-text);
    font: inherit;
    cursor: default;
    @include mixins.focus-ring;

    &__icon {
      flex: none;
      color: var(--k-text-secondary);
    }

    &__text {
      display: grid;
      grid-template-columns: minmax(0, max-content);
      min-width: 0;
    }

    &__line {
      overflow: hidden;
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-medium);
      line-height: var(--k-leading-sm);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}
</style>
