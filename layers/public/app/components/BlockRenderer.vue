<script setup lang="ts">
import { withoutHiddenBlocks } from '../utils/public-shapes'
import BlockRenderer from './BlockRenderer.vue'
import BlockBoundary from './BlockBoundary.vue'
import { blockComponents } from '#kestrel/blocks'
import type { BlockNode } from '#kestrel-core/app/types/api'
import { BLOCK_ERROR_MARK, markedBlockName } from '../utils/block-error-mark'
import { blockMarkerAttrs } from '../utils/block-marker'
import { blockPosition, reportUnknownBlocks } from '../utils/render-problems'

const props = defineProps<{
  nodes: BlockNode[]
  editable?: boolean
  selectedId?: string | null
  selectedLabel?: string

  unknownLabel?: (type: string) => string
  errorLabel?: string
  unknownLang?: string
  errorLang?: string
  hiddenLabel?: string
  hiddenLang?: string

  within?: string
}>()
const emit = defineEmits<{ select: [id: string] }>()

const shown = computed(() => (props.editable ? props.nodes : withoutHiddenBlocks(props.nodes)))

if (import.meta.server) reportUnknownBlocks(useNuxtApp(), shown.value, blockComponents, useRoute().path, props.within)

const previewNames = inject(BLOCK_ERROR_MARK, null)
const namesOf = computed(() => previewNames?.value.names)
const componentOf = (type: string) => (Object.hasOwn(blockComponents, type) ? blockComponents[type] : undefined)
const slotsOf = (node: BlockNode): Record<string, BlockNode[]> => node.slots ?? {}
const isSelected = (node: BlockNode): boolean => !!props.editable && !!node.id && node.id === props.selectedId
const isHidden = (node: BlockNode): boolean => !!props.editable && node.hidden === true
const nameEls = new Map<string, HTMLElement>()
let nameObserver: ResizeObserver | null = null
const placeNameEl = (el: HTMLElement): void => {
  if (!el.parentElement) return
  const top = el.parentElement.getBoundingClientRect().top + window.scrollY
  if (top < el.offsetHeight) el.dataset.inside = ''
  else delete el.dataset.inside
}
const placeName = (id: string, el: unknown): void => {
  const previous = nameEls.get(id)
  if (previous) nameObserver?.unobserve(previous)
  if (!(el instanceof HTMLElement)) {
    nameEls.delete(id)
    return
  }
  nameEls.set(id, el)
  placeNameEl(el)
  if (typeof ResizeObserver === 'undefined') return
  if (!nameObserver) {
    nameObserver = new ResizeObserver(() => nameEls.forEach(placeNameEl))
    nameObserver.observe(document.documentElement)
  }
  nameObserver.observe(el)
}
onUnmounted(() => {
  nameObserver?.disconnect()
  nameObserver = null
  nameEls.clear()
})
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
      'block-marker--selected': isSelected(node),
      'block-marker--hidden': isHidden(node),
    }"
    :data-type="node.type"
    v-bind="blockMarkerAttrs(!!editable, isSelected(node))"
    @click="onClick($event, node)"
    @keydown="onKey($event, node)"
  >
    <span v-if="isSelected(node) && selectedLabel" :ref="(el) => placeName(node.id ?? String(i), el)" class="block-marker__name" aria-hidden="true">{{ selectedLabel }}</span>
    <p v-if="isHidden(node) && hiddenLabel" class="block-marker__hidden" :lang="hiddenLang">{{ hiddenLabel }}</p>
    <BlockBoundary v-if="componentOf(node.type)" :node-props="node.props" :type="node.type" :node-id="node.id" :position="blockPosition(i, within)" :editable="editable" :label="errorLabel ?? ''" :label-lang="errorLang">
      <component :is="componentOf(node.type)" v-bind="node.props">
        <template v-for="(children, name) in slotsOf(node)" :key="name" #[name]>
          <BlockRenderer
            :nodes="children"
            :editable="editable"
            :selected-id="selectedId"
            :selected-label="selectedLabel"
            :unknown-label="unknownLabel"
            :error-label="errorLabel"
            :unknown-lang="unknownLang"
            :error-lang="errorLang"
            :hidden-label="hiddenLabel"
            :hidden-lang="hiddenLang"
            :within="`${blockPosition(i, within)}.${String(name)}`"
            @select="emit('select', $event)"
          />
        </template>
      </component>
    </BlockBoundary>
    <p v-else-if="unknownLabel" class="block-marker__unknown"><strong v-if="namesOf" :lang="namesOf.lang">{{ markedBlockName(namesOf, node.type) }}</strong><span :lang="unknownLang">{{ unknownLabel(node.type) }}</span></p>
  </div>
</template>

<style lang="scss">
.block-marker {
  --kestrel-selection: var(--color-primary, #4f46e5);
  --_focus: var(--color-focus, #2563eb);
  --_line: min(12px, calc(2px / var(--kestrel-preview-zoom, 1)));
  position: relative;

  @media (prefers-color-scheme: dark) {
    --_focus: var(--color-focus, #60a5fa);
  }

  &--editable {
    outline: min(6px, calc(1px / var(--kestrel-preview-zoom, 1))) solid transparent;
    outline-offset: max(-6px, calc(-1px / var(--kestrel-preview-zoom, 1)));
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
        inset: min(24px, calc(4px / var(--kestrel-preview-zoom, 1)));
        z-index: 2147483647;
        outline: var(--_line) dashed var(--_focus);
        outline-offset: 0;
        pointer-events: none;
      }
    }
  }
  &--selected,
  &--selected:hover,
  &--selected:focus-visible {
    outline: var(--_line) solid var(--kestrel-selection);
    outline-offset: max(-12px, calc(-2px / var(--kestrel-preview-zoom, 1)));
  }
  &--hidden {
    --_hidden-line: var(--color-text-muted, currentColor);

    &:not(.block-marker--selected) {
      outline: var(--_line) dashed var(--_hidden-line);
      outline-offset: max(-12px, calc(-2px / var(--kestrel-preview-zoom, 1)));
    }

    > :not(.block-marker__hidden, .block-marker__name) {
      opacity: 0.5;
    }
  }
  &--hidden &--hidden > :not(.block-marker__hidden) {
    opacity: 1;
  }
  &--hidden &--hidden > &__hidden {
    display: none;
  }
  &__name {
    position: absolute;
    z-index: 2147483647;
    inset-block-end: 100%;
    inset-inline-start: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    overflow: hidden;
    padding: calc(4px / var(--kestrel-preview-zoom, 1)) calc(8px / var(--kestrel-preview-zoom, 1));
    border-start-start-radius: calc(6px / var(--kestrel-preview-zoom, 1));
    border-start-end-radius: calc(6px / var(--kestrel-preview-zoom, 1));
    background: var(--kestrel-selection);
    color: var(--color-on-accent, #fff);
    font: 600 calc(12px / var(--kestrel-preview-zoom, 1)) / 1.3 system-ui, sans-serif;
    letter-spacing: 0;
    text-overflow: ellipsis;
    text-transform: none;
    white-space: nowrap;
    box-shadow: 0 0 0 calc(1px / var(--kestrel-preview-zoom, 1)) var(--color-surface, #fff), 0 calc(2px / var(--kestrel-preview-zoom, 1)) calc(6px / var(--kestrel-preview-zoom, 1)) rgb(0 0 0 / 0.28);
    pointer-events: none;

    &[data-inside] {
      inset-block: 0 auto;
      border-radius: 0 0 calc(6px / var(--kestrel-preview-zoom, 1));
    }
  }
  &__name[data-inside] + &__hidden {
    margin-block-start: calc(var(--space-2, 0.5rem) + var(--_line) + 28px / var(--kestrel-preview-zoom, 1));
  }
  &__hidden {
    display: inline-block;
    margin: calc(var(--space-2, 0.5rem) + var(--_line));
    padding: 0.125rem var(--space-2, 0.5rem);
    border: 1px solid var(--_hidden-line);
    border-radius: 999px;
    background: var(--color-surface-2, transparent);
    color: inherit;
    font-size: var(--text-sm, 0.875rem);
    font-weight: 600;
    line-height: 1.4;
  }
  &__error {
    --_danger: var(--color-danger, #b91c1c);
    --_surface: var(--color-surface, var(--site-bg, #fff));
    margin: 0;
    padding: calc(12px / var(--kestrel-preview-zoom, 1)) calc(16px / var(--kestrel-preview-zoom, 1));
    border: calc(1px / var(--kestrel-preview-zoom, 1)) dashed var(--_danger);
    background: var(--_surface);
    color: var(--_danger);
    font-size: calc(14px / var(--kestrel-preview-zoom, 1));
    line-height: 1.5;
    overflow-wrap: anywhere;

    strong {
      display: block;
    }

    @media (prefers-color-scheme: dark) {
      --_danger: var(--color-danger, #f87171);
      --_surface: var(--color-surface, var(--site-bg, #14161b));
    }
  }

  &__unknown {
    margin: 0;
    padding: calc(12px / var(--kestrel-preview-zoom, 1)) calc(16px / var(--kestrel-preview-zoom, 1));
    font-size: calc(14px / var(--kestrel-preview-zoom, 1));
    line-height: 1.5;
    color: var(--color-text-muted);
    background: var(--color-surface-2);

    strong {
      display: block;
    }
  }
}
</style>
