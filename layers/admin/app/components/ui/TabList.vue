<script setup lang="ts" generic="T extends TabListItem">
import { nextTick } from 'vue'
import type { TabListItem } from '../../utils/tab-list'

const props = withDefaults(defineProps<{
  tabs: readonly T[]
  modelValue: string
  idPrefix: string
  label: string
  orientation?: 'horizontal' | 'vertical'
  variant?: 'segmented' | 'tiles'
}>(), { orientation: 'horizontal', variant: 'segmented' })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
defineSlots<{ tab?: (scope: { tab: T, selected: boolean }) => unknown }>()

const NEXT = new Set(['ArrowRight'])
const PREVIOUS = new Set(['ArrowLeft'])
const NEXT_VERTICAL = new Set(['ArrowRight', 'ArrowDown'])
const PREVIOUS_VERTICAL = new Set(['ArrowLeft', 'ArrowUp'])

function select(id: string) {
  if (id !== props.modelValue) emit('update:modelValue', id)
}

async function focusTab(id: string) {
  select(id)
  await nextTick()
  document.getElementById(`${props.idPrefix}-tab-${id}`)?.focus()
}

function onKeydown(event: KeyboardEvent) {
  const ids = props.tabs.map((tab) => tab.id)
  const index = ids.indexOf(props.modelValue)
  if (index < 0) return
  const vertical = props.orientation === 'vertical'
  const next = (vertical ? NEXT_VERTICAL : NEXT).has(event.key)
    ? ids[(index + 1) % ids.length]
    : (vertical ? PREVIOUS_VERTICAL : PREVIOUS).has(event.key)
      ? ids[(index - 1 + ids.length) % ids.length]
      : event.key === 'Home'
        ? ids[0]
        : event.key === 'End'
          ? ids[ids.length - 1]
          : undefined
  if (next === undefined) return
  event.preventDefault()
  void focusTab(next)
}
</script>

<script lang="ts">
export type { TabListItem } from '../../utils/tab-list'
</script>

<template>
  <div
    class="ui-tabs"
    :class="`ui-tabs--${variant}`"
    role="tablist"
    :aria-label="label"
    :aria-orientation="orientation === 'vertical' ? 'vertical' : undefined"
    :data-orientation="orientation"
    @keydown="onKeydown"
  >
    <KestrelUiButton
      v-for="tab in tabs"
      :id="`${idPrefix}-tab-${tab.id}`"
      :key="tab.id"
      variant="bare"
      role="tab"
      class="ui-tabs__item"
      :aria-selected="tab.id === modelValue"
      :aria-controls="`${idPrefix}-panel-${tab.id}`"
      :tabindex="tab.id === modelValue ? 0 : -1"
      :data-state="tab.id === modelValue ? 'on' : 'off'"
      @click="select(tab.id)"
    >
      <slot name="tab" :tab="tab" :selected="tab.id === modelValue">{{ tab.label }}</slot>
    </KestrelUiButton>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} .ui-tabs--segmented {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 1px;
  border: 1px solid var(--k-border-strong);
  border-radius: var(--k-radius-md);
  overflow: hidden;
  width: fit-content;
  max-width: 100%;
  background: var(--k-border-strong);
}

#{$root} .ui-tabs--segmented .ui-tabs__item {
  @include mixins.focus-ring;

  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  gap: var(--k-space-4);
  padding: var(--k-space-6) var(--k-space-8);
  border: 0;
  background: var(--k-bg-surface);
  color: var(--k-text);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-regular);
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;

  &:hover {
    background: var(--k-bg-subtle);
  }

  &[data-state='on'] {
    background: var(--k-accent-tint);
    color: var(--k-accent);
    font-weight: var(--k-weight-medium);
  }
}

#{$root} .ui-tabs--tiles {
  display: grid;
  gap: var(--k-space-6);

  &[data-orientation='vertical'] {
    grid-template-columns: minmax(0, 1fr);
  }

  &[data-orientation='horizontal'] {
    grid-auto-flow: column;
    grid-auto-columns: var(--ui-tabs-tile-width, minmax(8rem, 9rem));
  }
}

#{$root} .ui-tabs--tiles .ui-tabs__item {
  @include mixins.focus-ring;

  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
  padding: var(--k-space-6);
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  color: var(--k-text);
  font: inherit;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  letter-spacing: normal;
  text-align: start;
  text-transform: none;
  cursor: pointer;

  &:hover {
    background: var(--k-bg-subtle);
  }

  &:focus-visible {
    outline-offset: var(--k-focus-offset);
  }

  &[data-state='on'] {
    border-color: var(--k-accent);
    box-shadow: inset 0 0 0 1px var(--k-accent);
  }
}
</style>
