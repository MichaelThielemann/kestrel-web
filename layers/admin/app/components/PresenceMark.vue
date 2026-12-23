<script setup lang="ts">
import { computed } from 'vue'
import { editingText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[], tabindex?: number }>()

const { t, lang } = useT()
const text = computed(() => editingText(t, lang.value, props.names))
</script>

<template>
  <span class="presence-mark">
    <KestrelUiTooltip v-if="text" touch>
      <KestrelUiButton type="button" variant="bare" class="presence-mark__button" :tabindex="tabindex" :aria-label="text" :aria-describedby="undefined">
        <KestrelUiIcon name="users" :size="14" />
      </KestrelUiButton>
      <template #content>{{ text }}</template>
    </KestrelUiTooltip>
  </span>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .presence-mark {
    display: inline-flex;
    flex: none;
    inline-size: var(--k-h-control-sm);
    block-size: var(--k-h-control-sm);
    vertical-align: top;

    &__button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 100%;
      block-size: 100%;
      padding: 0;
      border: 0;
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-active);
      color: var(--k-text);
      cursor: default;
      @include mixins.focus-ring;
    }
  }
}
</style>
