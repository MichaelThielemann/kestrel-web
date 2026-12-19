<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BlockTreeCtx } from '../utils/block-tree'
import BlockPicker from './BlockPicker.vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{
  ctx: BlockTreeCtx
  disabled?: boolean
  parentId?: string | null
  slotName?: string | null
  slotTitle?: string | null
  label?: string
  variant?: 'header' | 'icon'
}>(), { variant: 'icon', label: undefined })

const { t, lang } = useT()

const picking = ref(false)
const addLabel = computed(() => props.label ?? (props.slotTitle ? t('blocks.addInto', { slot: props.slotTitle }) : t('blocks.add')))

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
  <div class="block-tree__add" :class="`block-tree__add--${variant}`">
    <KestrelUiButton
      v-if="variant === 'header'"
      variant="secondary"
      size="sm"
      icon="plus"
      class="block-tree__add-btn"
      :class="{ 'block-tree__add-btn--active': picking }"
      :disabled="disabled"
      :aria-label="addLabel"
      aria-haspopup="dialog"
      :aria-expanded="picking"
      @click="openPicker"
    >{{ t('blocks.addShort') }}</KestrelUiButton>
    <KestrelUiButton
      v-else
      variant="bare"
      class="block-tree__add-btn block-tree__add-btn--icon"
      :class="{ 'block-tree__add-btn--active': picking }"
      :disabled="disabled"
      :aria-label="addLabel"
      aria-haspopup="dialog"
      :aria-expanded="picking"
      @click="openPicker"
    >
      <KestrelUiIcon name="plus" :size="16" />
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
      flex-shrink: 0;
    }

    &__add-btn--icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--k-h-target-min);
      height: var(--k-h-target-min);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      color: var(--k-text-secondary);
      cursor: pointer;
      transition:
        background-color var(--k-duration) var(--k-ease),
        color var(--k-duration) var(--k-ease);

      @include mixins.hover {
        &:not(:disabled) {
          background: var(--k-bg-active);
          color: var(--k-text);
        }
      }
      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
      &:disabled {
        color: var(--k-disabled-text);
        cursor: default;
      }
    }

    &__add-btn--icon.block-tree__add-btn--active {
      background: var(--k-bg-active);
      color: var(--k-text);
    }
  }
}
</style>
