<script setup lang="ts">
import { withoutHiddenBlocks } from '../utils/public-shapes'
import BlockRenderer from './BlockRenderer.vue'
import BlockBoundary from './BlockBoundary.vue'
import { blockComponents } from '#kestrel/blocks'
import type { BlockNode } from '#kestrel-core/app/types/api'
import { BLOCK_ERROR_MARK, markedBlockName } from '../utils/block-error-mark'
import { blockSelectAttrs } from '../utils/block-marker'
import { blockPosition, reportUnknownBlocks } from '../utils/render-problems'
import { useNameTab } from '../utils/name-tab'
import { declaredValues } from '../utils/declared-values'
import { humanizeName } from '#kestrel-core/app/utils/humanize-name'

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
const buttonAttrs = (node: BlockNode) => {
  const given: unknown = node.id === undefined ? undefined : namesOf.value?.markers?.[node.id]
  const sent = typeof given === 'string' ? given : undefined
  return blockSelectAttrs(
    isSelected(node),
    sent ?? humanizeName(node.type),
    sent === undefined ? undefined : namesOf.value?.lang,
  )
}
const componentOf = (type: unknown) =>
  typeof type === 'string' && Object.hasOwn(blockComponents, type) ? blockComponents[type] : undefined
const givenTo = (node: BlockNode) => {
  const component = componentOf(node.type)
  return component ? declaredValues(component, node.props) : {}
}
const slotsOf = (node: BlockNode): Record<string, BlockNode[]> => node.slots ?? {}
const isSelected = (node: BlockNode): boolean => !!props.editable && !!node.id && node.id === props.selectedId
const isHidden = (node: BlockNode): boolean => !!props.editable && node.hidden === true
const nameTab = useNameTab()
const select = (node: BlockNode): void => {
  if (props.editable && node.id) emit('select', node.id)
}
const onClick = (event: MouseEvent, node: BlockNode): void => {
  if (!props.editable) return
  event.stopPropagation()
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
    @click="onClick($event, node)"
  >
    <template v-if="editable">
      <button class="block-marker__select" v-bind="buttonAttrs(node)" />
      <span v-if="isSelected(node) && selectedLabel" :ref="nameTab" class="block-marker__name" aria-hidden="true">{{
        selectedLabel
      }}</span>
      <p v-if="isHidden(node) && hiddenLabel" class="block-marker__hidden" :lang="hiddenLang">
        <span class="block-marker__hidden-chip">{{ hiddenLabel }}</span>
      </p>
    </template>
    <BlockBoundary
      v-if="componentOf(node.type)"
      :node-props="node.props"
      :type="node.type"
      :node-id="node.id"
      :position="blockPosition(i, within)"
      :editable="editable"
      :label="errorLabel ?? ''"
      :label-lang="errorLang"
    >
      <component :is="componentOf(node.type)" v-bind="givenTo(node)">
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
    <p v-else-if="unknownLabel" class="block-marker__error block-marker__unknown">
      <strong v-if="namesOf" :lang="namesOf.lang">{{ markedBlockName(namesOf, node.type, node.id) }}</strong><span
        :lang="unknownLang"
        >{{ unknownLabel(node.type) }}</span
      >
    </p>
  </div>
</template>

<style lang="scss">
.block-marker {
  --kestrel-selection: #244e87;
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
      outline-color: var(--kestrel-selection);

      &::before {
        content: '';
        position: absolute;
        inset: min(6px, calc(1px / var(--kestrel-preview-zoom, 1)));
        z-index: 2147483646;
        border: min(6px, calc(1px / var(--kestrel-preview-zoom, 1))) solid #fcfcfd;
        pointer-events: none;
      }
    }

    &:has(> .block-marker__select:focus-visible) {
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
  &--selected:hover {
    outline: var(--_line) solid var(--kestrel-selection);
    outline-offset: max(-12px, calc(-2px / var(--kestrel-preview-zoom, 1)));
  }
  &--selected:has(> .block-marker__select:focus-visible) {
    outline: var(--_line) solid var(--kestrel-selection);
    outline-offset: max(-12px, calc(-2px / var(--kestrel-preview-zoom, 1)));
  }
  &--selected::before {
    content: '';
    position: absolute;
    inset: var(--_line);
    z-index: 2147483646;
    border: min(6px, calc(1px / var(--kestrel-preview-zoom, 1))) solid #fcfcfd;
    pointer-events: none;
  }
  &__select {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    opacity: 0;
    pointer-events: none;
  }
  &--hidden {
    --_hidden-line: var(--color-text-muted, currentColor);

    &:not(.block-marker--selected) {
      outline: var(--_line) dashed var(--_hidden-line);
      outline-offset: max(-12px, calc(-2px / var(--kestrel-preview-zoom, 1)));
    }

    :is(img, video, canvas, iframe, svg):not(svg *) {
      opacity: 0.5;
    }
  }
  &--hidden:not(.block-marker--selected):hover::before {
    inset: var(--_line);
  }
  &:has(.block-marker__name[data-side='below']) {
    z-index: 1;
  }
  &__name {
    position: absolute;
    z-index: 2147483647;
    inset-block-start: 0;
    inset-inline-start: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    overflow: hidden;
    padding: calc(2px / var(--kestrel-preview-zoom, 1)) calc(10px / var(--kestrel-preview-zoom, 1));
    border-end-end-radius: calc(6px / var(--kestrel-preview-zoom, 1));
    background: var(--kestrel-selection);
    color: #fff;
    font:
      600 calc(12px / var(--kestrel-preview-zoom, 1)) / calc(16px / var(--kestrel-preview-zoom, 1)) system-ui,
      sans-serif;
    letter-spacing: 0;
    text-overflow: ellipsis;
    text-transform: none;
    white-space: nowrap;
    pointer-events: none;

    &[data-side='above'] {
      inset-block: auto 100%;
      border-radius: 0;
      border-start-end-radius: calc(6px / var(--kestrel-preview-zoom, 1));
    }
    &[data-side='below'] {
      inset-block-start: 100%;
    }
  }
  &__hidden {
    display: flex;
    flex-wrap: wrap;
    gap: calc(2px / var(--kestrel-preview-zoom, 1)) calc(8px / var(--kestrel-preview-zoom, 1));
    margin: 0;
  }
  &__name:not([data-side]) + &__hidden::before {
    content: '';
    flex: 0 0 var(--_tab-width, 0px);
    block-size: calc(18px / var(--kestrel-preview-zoom, 1));
  }
  &__hidden-chip {
    box-sizing: border-box;
    max-inline-size: 100%;
    padding: calc(1px / var(--kestrel-preview-zoom, 1)) calc(10px / var(--kestrel-preview-zoom, 1));
    border: calc(1px / var(--kestrel-preview-zoom, 1)) solid var(--_hidden-line);
    border-radius: calc(4px / var(--kestrel-preview-zoom, 1));
    background: var(--color-surface-2, transparent);
    color: inherit;
    font:
      600 calc(12px / var(--kestrel-preview-zoom, 1)) / calc(16px / var(--kestrel-preview-zoom, 1)) system-ui,
      sans-serif;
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
}
</style>
