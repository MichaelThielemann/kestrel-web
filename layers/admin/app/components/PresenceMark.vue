<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import { editingRowText, editingText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  names: readonly string[]
  label: string
  tabindex?: number
}>()

const { t, lang } = useT()
const text = computed(() => editingText(t, lang.value, props.names))
const name = computed(() => editingRowText(t, lang.value, props.label, props.names))
const anchor = useTemplateRef<HTMLElement>('anchor')

watch(
  () => props.names.length > 0,
  (present) => {
    const mark = anchor.value
    if (present || !mark?.contains(document.activeElement)) return
    mark.closest('tr, li')?.querySelector<HTMLElement>('a[href]')?.focus()
  },
  { flush: 'pre' },
)
</script>

<template>
  <span v-if="text" ref="anchor" class="presence-mark">
    <KestrelUiTooltip touch keep-open>
      <KestrelUiButton
        type="button"
        variant="bare"
        class="presence-mark__button"
        :tabindex="tabindex"
        :aria-label="name"
      >
        <KestrelUiIcon :name="names.length === 1 ? 'user' : 'users'" :size="14" />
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
    display: inline-block;
    position: relative;
    inline-size: 0;
    block-size: 0;
    vertical-align: middle;

    &--narrow {
      display: none;
    }

    @media (max-width: 48rem) {
      &--wide {
        display: none;
      }

      &--narrow {
        display: inline-block;
      }
    }

    &__button {
      position: absolute;
      inset-block-start: calc(var(--k-h-target-min) / -2);
      inset-inline-start: calc(var(--k-space-4) + 7px - var(--k-h-target-min) / 2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--k-h-target-min);
      block-size: var(--k-h-target-min);
      padding: 0;
      border: 0;
      border-radius: var(--k-radius-sm);
      background: transparent;
      color: var(--k-text-muted);
      cursor: default;
      @include mixins.focus-ring;

      &:focus-visible {
        color: var(--k-text);
      }

      @include mixins.hover {
        color: var(--k-text);
      }
    }
  }
}
</style>
