<script setup lang="ts">
import { withoutHiddenBlocks } from '../utils/public-shapes'
import BlockRenderer from './BlockRenderer.vue'
import BlockBoundary from './BlockBoundary.vue'
import { blockComponents } from '#kestrel/blocks'
import type { BlockNode } from '#kestrel-core/app/types/api'
import { blockMarkerAttrs } from '../utils/block-marker'
import { reportUnknownBlocks } from '../utils/render-problems'

const props = defineProps<{
  nodes: BlockNode[]
  editable?: boolean
  selectedId?: string | null

  unknownLabel?: (type: string) => string
  errorLabel?: string
  unknownLang?: string
  errorLang?: string
  hiddenLabel?: string
  hiddenLang?: string
}>()
const emit = defineEmits<{ select: [id: string] }>()

const shown = computed(() => (props.editable ? props.nodes : withoutHiddenBlocks(props.nodes)))

if (import.meta.server) reportUnknownBlocks(useNuxtApp(), shown.value, blockComponents, useRoute().path)

const componentOf = (type: string) => (Object.hasOwn(blockComponents, type) ? blockComponents[type] : undefined)
const slotsOf = (node: BlockNode): Record<string, BlockNode[]> => node.slots ?? {}
const isHidden = (node: BlockNode): boolean => !!props.editable && node.hidden === true
const select = (node: BlockNode): void => {
  if (props.editable && node.id) emit('select', node.id)
}
const onClick = (event: MouseEvent, node: BlockNode): void => {
  if (!props.editable) return
  event.stopPropagation()
  select(node)
}
const onKey = (event: KeyboardEvent, node: BlockNode): void => {
  if (!props.editable || event.target !== event.currentTarget) return
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  select(node)
}
</script>

<template>
  <div
    v-for="(node, i) in shown"
    :key="node.id ?? i"
    class="block-marker"
    :class="{
      'block-marker--editable': editable,
      'block-marker--selected': editable && !!node.id && node.id === selectedId,
      'block-marker--hidden': isHidden(node),
    }"
    :data-type="node.type"
    v-bind="blockMarkerAttrs(!!editable, !!editable && !!node.id && node.id === selectedId)"
    @click="onClick($event, node)"
    @keydown="onKey($event, node)"
  >
    <p v-if="isHidden(node) && hiddenLabel" class="block-marker__hidden" :lang="hiddenLang">{{ hiddenLabel }}</p>
    <BlockBoundary v-if="componentOf(node.type)" :node-props="node.props" :type="node.type" :editable="editable" :label="errorLabel ?? ''" :label-lang="errorLang">
      <component :is="componentOf(node.type)" v-bind="node.props">
        <template v-for="(children, name) in slotsOf(node)" :key="name" #[name]>
          <BlockRenderer
            :nodes="children"
            :editable="editable"
            :selected-id="selectedId"
            :unknown-label="unknownLabel"
            :error-label="errorLabel"
            :unknown-lang="unknownLang"
            :error-lang="errorLang"
            :hidden-label="hiddenLabel"
            :hidden-lang="hiddenLang"
            @select="emit('select', $event)"
          />
        </template>
      </component>
    </BlockBoundary>
    <p v-else-if="unknownLabel" class="block-marker__unknown" :lang="unknownLang">{{ unknownLabel(node.type) }}</p>
  </div>
</template>

<style lang="scss">
.block-marker {
  --kestrel-selection: var(--color-primary, #4f46e5);
  --_focus: var(--color-focus, #2563eb);
  position: relative;

  @media (prefers-color-scheme: dark) {
    --_focus: var(--color-focus, #60a5fa);
  }

  &--editable {
    outline: 1px solid transparent;
    outline-offset: -1px;
    cursor: pointer;
    isolation: isolate;

    &:not(.block-marker--selected):hover:not(:has(.block-marker:hover)) {
      outline-color: color-mix(in srgb, var(--kestrel-selection) 45%, transparent);
    }

    &:focus-visible {
      outline: none;

      &::after {
        content: '';
        position: absolute;
        inset: 4px;
        z-index: 2147483647;
        outline: 2px dashed var(--_focus);
        outline-offset: 0;
        pointer-events: none;
      }
    }
  }
  &--selected,
  &--selected:hover,
  &--selected:focus-visible {
    outline: 2px solid var(--kestrel-selection);
    outline-offset: -2px;
  }
  &--hidden {
    --_hidden-line: #6b7280;
    --_hidden-chip: #374151;
    --_hidden-chip-text: #fff;

    @media (prefers-color-scheme: dark) {
      --_hidden-line: #9ca3af;
      --_hidden-chip: #e5e7eb;
      --_hidden-chip-text: #111827;
    }

    &:not(.block-marker--selected) {
      outline: 2px dashed var(--_hidden-line);
      outline-offset: -2px;
    }

    > :not(.block-marker__hidden) {
      opacity: 0.5;
    }
  }
  &--hidden &--hidden > :not(.block-marker__hidden) {
    opacity: 1;
  }
  &--hidden &--hidden > &__hidden {
    display: none;
  }
  &__hidden {
    display: inline-block;
    margin: var(--space-2, 0.5rem);
    padding: 0.125rem var(--space-2, 0.5rem);
    border-radius: 999px;
    background: var(--_hidden-chip);
    color: var(--_hidden-chip-text);
    font-size: var(--text-sm, 0.875rem);
    font-weight: 600;
    line-height: 1.4;
  }
  &__error {
    --_danger: var(--color-danger, #b91c1c);
    margin: 0;
    padding: var(--space-3) var(--space-4);
    border: 1px dashed var(--_danger);
    color: var(--_danger);
    font-size: var(--text-sm);

    @media (prefers-color-scheme: dark) {
      --_danger: var(--color-danger, #f87171);
    }
  }

  &__unknown {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    background: var(--color-surface-2);
  }
}
</style>
