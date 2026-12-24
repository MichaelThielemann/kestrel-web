<script setup lang="ts">
import type { BlockTreeCtx } from '../utils/block-tree'
import BlockTreeAdd from './BlockTreeAdd.vue'

defineProps<{
  label: string
  depth: number
  ctx: BlockTreeCtx
  parentId: string
  slotName: string
  disabled?: boolean
  readonly?: boolean
}>()
</script>

<template>
  <div class="block-tree__group" :style="{ '--block-tree-depth': depth }">
    <KestrelUiClipped class="block-tree__slot-label" :text="label" />
    <BlockTreeAdd v-if="!readonly" :ctx="ctx" :disabled="disabled" :parent-id="parentId" :slot-name="slotName" :slot-title="label" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    &__group {
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      min-height: var(--k-h-row);
      padding-inline: calc(var(--k-space-4) + var(--block-tree-depth, 0) * 16px + 22px) var(--k-space-2);

      .block-tree__add { margin-inline-end: calc(var(--k-line) + var(--k-h-target-min)); }
    }

    &__slot-label {
      flex: 1 1 auto;
      min-width: 0;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text-secondary);
    }
  }
}
</style>
