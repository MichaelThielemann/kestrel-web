<script setup lang="ts">
import { computed } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  label: string
  excerpt?: string
  excerptFull?: string
  index: number
  total: number
  disabled?: boolean
  readonly?: boolean
  selected: boolean
  hidden?: boolean
  hiddenByParent?: boolean
  hideable?: boolean
  directError: boolean
  nestedError: boolean
  errorMessage?: string
  moveHintId: string
}>()

const emit = defineEmits<{
  select: []
  move: [dir: -1 | 1]
  menu: [action: string]
  pointerdown: [event: PointerEvent]
  pointermove: [event: PointerEvent]
  pointerup: [event: PointerEvent]
  pointercancel: [event: PointerEvent]
}>()

const { t } = useT()
const name = computed(() => (props.excerpt ? `${props.label} – ${props.excerpt}` : props.label))

const rowMenu = computed<MenuItem[]>(() => [
  { label: t('blocks.menuDuplicate'), value: 'duplicate' },
  { label: t('blocks.menuCopy'), value: 'copy' },
  { label: t('blocks.menuPaste'), value: 'paste' },
  ...(props.hidden ? [{ label: t('blocks.menuShow'), value: 'show' }] : props.hideable ? [{ label: t('blocks.menuHide'), value: 'hide' }] : []),
  { label: t('blocks.menuRemove'), value: 'remove', danger: true },
])
</script>

<template>
  <div class="block-tree__row" :class="{ 'block-tree__row--readonly': readonly }">
    <div
      v-if="!readonly"
      class="block-tree__handle"
      :class="{ 'block-tree__handle--disabled': disabled || total < 2 }"
      :style="{ touchAction: 'none' }"
      :title="t('blocks.dragHint')"
      aria-hidden="true"
      @pointerdown="emit('pointerdown', $event)"
      @pointermove="emit('pointermove', $event)"
      @pointerup="emit('pointerup', $event)"
      @pointercancel="emit('pointercancel', $event)"
    >
      <KestrelUiIcon name="grip" :size="14" />
    </div>
    <KestrelUiButton
      variant="bare"
      class="block-tree__node-label"
      :class="{
        'block-tree__node-label--selected': selected,
        'block-tree__node-label--hidden': hidden,
        'block-tree__node-label--hidden-parent': !hidden && hiddenByParent,
      }"
      :aria-pressed="selected"
      @click="emit('select')"
    >
      <span class="block-tree__node-text">
        <span class="block-tree__node-name">{{ label }}</span>
        <span v-if="excerpt" class="block-tree__node-excerpt" :title="excerptFull || excerpt">{{ excerpt }}</span>
        <span v-if="!hidden && hiddenByParent" class="block-tree__sr-only">{{ t('blocks.hiddenWithParent') }}</span>
      </span>
      <KestrelUiIcon
        v-if="hidden"
        name="eye-off"
        :size="14"
        class="block-tree__hidden-icon"
        :label="t('blocks.hiddenMarker')"
        :title="t('blocks.hiddenMarker')"
      />
      <KestrelUiIcon
        v-if="directError"
        name="triangle-alert"
        :size="14"
        class="block-tree__error-icon"
        :label="t('blocks.hasProblems')"
        :title="errorMessage || t('blocks.hasProblems')"
      />
      <span
        v-else-if="nestedError"
        class="block-tree__error-dot"
        role="img"
        :aria-label="t('blocks.invalid')"
        :title="t('blocks.invalid')"
      ></span>
    </KestrelUiButton>
    <div v-if="!readonly" class="block-tree__actions">
      <KestrelUiButton variant="icon" class="block-tree__btn" :disabled="disabled || index === 0" :aria-label="t('blocks.moveUp', { n: index + 1, name })" :aria-describedby="moveHintId" @click="emit('move', -1)"><KestrelUiIcon name="chevron-up" :size="15" /></KestrelUiButton>
      <KestrelUiButton variant="icon" class="block-tree__btn" :disabled="disabled || index === total - 1" :aria-label="t('blocks.moveDown', { n: index + 1, name })" :aria-describedby="moveHintId" @click="emit('move', 1)"><KestrelUiIcon name="chevron-down" :size="15" /></KestrelUiButton>
      <KestrelUiActionMenu
        :items="rowMenu"
        :label="t('blocks.more', { n: index + 1, name })"
        :disabled="disabled"
        trigger-class="block-tree__btn"
        @select="(action) => emit('menu', action)"
      ><KestrelUiIcon name="more-horizontal" :size="15" /></KestrelUiActionMenu>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    &__node-label {
      @include mixins.accent-slot;
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex: 1;
      min-width: 0;
      padding: var(--space-1) var(--space-2);
      background: transparent;
      font: inherit;
      text-align: left;
      color: var(--color-text);
      cursor: pointer;

      &:hover {
        background: var(--color-hover);
      }
    }

    &__node-label--selected {
      @include mixins.selected-accent;
      color: var(--color-text);
      font-weight: var(--weight-medium);
    }

    &__node-label--hidden:not(.block-tree__node-label--selected),
    &__node-label--hidden-parent:not(.block-tree__node-label--selected) {
      border-inline-start-color: var(--color-text-muted);
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }

    &__node-label--hidden-parent {
      border-inline-start-style: dashed;
    }

    &__node-label--hidden:not(.block-tree__node-label--selected) .block-tree__node-name,
    &__node-label--hidden-parent:not(.block-tree__node-label--selected) .block-tree__node-name {
      color: var(--color-text-muted);
    }

    &__hidden-icon {
      flex-shrink: 0;
      color: var(--color-text-muted);
    }

    &__node-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    &__node-excerpt {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--text-xs);
      font-weight: var(--weight-normal);
      color: var(--color-text-muted);
    }

    &__node-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__node--error .block-tree__node-name {
      color: var(--color-danger);
    }

    &__row {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-1);
      border-radius: var(--radius-sm);
    }

    &__error-icon {
      flex-shrink: 0;
      color: var(--color-danger);
    }
    &__error-dot {
      flex-shrink: 0;
      width: 6px;
      height: 6px;
      border-radius: var(--radius-full);
      background: var(--color-text-muted);
    }

    &__handle {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 1rem;
      height: 1.5rem;
      color: var(--color-text-muted);
      cursor: grab;

      &:active {
        cursor: grabbing;
      }
    }
    &__handle--disabled {
      opacity: 0.35;
      cursor: default;
    }

    &__actions {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      display: flex;
      align-items: center;
      gap: 1px;
      padding-left: var(--space-5);
      border-radius: var(--radius-sm);
      background: linear-gradient(to right, transparent, var(--color-surface) var(--space-4));
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--motion-fast) var(--ease-standard);
    }
    &__row:hover .block-tree__actions,
    &__row:focus-within .block-tree__actions,
    &__node--selected > .block-tree__row .block-tree__actions {
      opacity: 1;
      pointer-events: auto;
    }

    &__row:not(.block-tree__row--readonly):hover .block-tree__node-label,
    &__row:not(.block-tree__row--readonly):focus-within .block-tree__node-label,
    &__node--selected > .block-tree__row:not(.block-tree__row--readonly) .block-tree__node-label {
      padding-right: 6rem;
    }

    &__btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1.5rem;
      height: 1.5rem;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-muted);
      cursor: pointer;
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
      &:disabled {
        opacity: 0.35;
        cursor: default;
      }
      &--danger:hover:not(:disabled) {
        color: var(--color-danger);
      }
    }
  }
}
</style>
