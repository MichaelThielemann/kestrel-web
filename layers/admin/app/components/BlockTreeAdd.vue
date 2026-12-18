<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlockTreeCtx } from '../utils/block-tree'
import BlockPicker from './BlockPicker.vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  ctx: BlockTreeCtx
  disabled?: boolean
  parentId?: string | null
  slotName?: string | null
  slotTitle?: string | null
}>()

const { t, lang } = useT()

const picking = ref(false)
const addLabel = computed(() => (props.slotTitle ? t('blocks.addInto', { slot: props.slotTitle }) : t('blocks.add')))

function openPicker(): void {
  picking.value = true
  props.ctx.clipboard.refresh()
}
function pick(type: string): void {
  picking.value = false

  requestAnimationFrame(() => props.ctx.ops.add(props.parentId ?? null, props.slotName ?? null, type))
}
function pasteFromPicker(): void {
  picking.value = false
  props.ctx.clipboard.pasteInto(props.parentId ?? null, props.slotName ?? null)
}
</script>

<template>
  <div class="block-tree__add">
    <KestrelUiButton
      variant="bare"
      class="block-tree__add-btn"
      :class="{ 'block-tree__add-btn--active': picking }"
      :disabled="disabled"
      aria-haspopup="dialog"
      :aria-expanded="picking"
      @click="openPicker"
    >
      <KestrelUiIcon name="plus" :size="16" />
      <span>{{ addLabel }}</span>
    </KestrelUiButton>

    <BlockPicker
      :open="picking"
      :types="ctx.allowedTypes"
      :lang="lang"
      :disabled="disabled"
      :paste-count="ctx.clipboard.count"
      :aliased-blocks="ctx.aliasedBlocks"
      @update:open="picking = $event"
      @pick="pick"
      @paste="pasteFromPicker"
      @jump="ctx.ops.jumpTo"
    />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    &__add {
      position: relative;
      margin-top: var(--k-space-2);
    }
    &__add-btn {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      width: 100%;
      min-height: var(--k-h-row);
      padding: var(--k-space-4) var(--k-space-8) var(--k-space-4) var(--k-space-10);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      color: var(--k-text-secondary);
      font: inherit;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      text-align: left;
      cursor: pointer;
      min-width: 0;
      transition:
        background-color var(--k-duration) var(--k-ease),
        color var(--k-duration) var(--k-ease);

      @include mixins.hover {
        &:not(:disabled) {
          background: var(--k-bg-subtle);
          color: var(--k-text);
        }
      }
      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
      > svg {
        flex-shrink: 0;
        margin-top: var(--k-space-2);
      }
      &:disabled {
        color: var(--k-disabled-text);
        cursor: default;
      }
    }

    &__add-btn--active {
      background: var(--k-accent-tint);
      box-shadow: inset 4px 0 0 var(--k-accent);
      color: var(--k-text);
      font-weight: var(--k-weight-semibold);

      @include mixins.hover {
        &:not(:disabled) {
          background: var(--k-accent-tint-hover);
          color: var(--k-text);
        }
      }
    }
  }
}
</style>
