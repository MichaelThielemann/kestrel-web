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
      <KestrelUiIcon name="plus" :size="15" />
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
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    &__add {
      position: relative;
      margin-top: 2px;
    }
    &__add-btn {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
      width: 100%;
      padding: var(--space-1) var(--space-2);
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-muted);
      font: inherit;
      font-size: var(--text-sm);
      text-align: left;
      cursor: pointer;
      min-width: 0;
      transition:
        background-color var(--motion-fast) var(--ease-standard),
        color var(--motion-fast) var(--ease-standard);

      &:hover:not(:disabled) {
        background: var(--color-hover);
        color: var(--color-text);
      }
      &:focus-visible {
        outline: 2px solid var(--color-focus);
        outline-offset: -2px;
      }
      > svg {
        flex-shrink: 0;
        margin-top: 0.1875rem;
      }
      &:disabled {
        opacity: 0.5;
        cursor: default;
      }
    }

    &__add-btn--active,
    &__add-btn--active:hover:not(:disabled) {
      background: var(--color-primary-solid);
      color: var(--color-on-primary);
    }
  }
}
</style>
