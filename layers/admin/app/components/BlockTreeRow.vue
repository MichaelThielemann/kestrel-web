<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
import { noticeIcon } from '../utils/notice-icon'
import { KEPT_HINTS } from '../utils/conflict-blocks'
import type { KeptReason } from '../utils/block-merge'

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
  kept?: KeptReason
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

const excerptEl = ref<HTMLElement | null>(null)
const excerptClipped = useTruncated(excerptEl, () => props.excerptFull || props.excerpt || '')
const tipLines = computed(() => [
  props.excerpt && (excerptClipped.value || (props.excerptFull && props.excerptFull !== props.excerpt)) ? (props.excerptFull || props.excerpt) : null,
  props.hidden ? t('blocks.hiddenMarker') : null,
  props.directError ? (props.errorMessage || t('blocks.hasProblems')) : props.nestedError ? t('blocks.invalid') : null,
].filter((line): line is string => !!line))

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
    <KestrelUiTooltip v-if="!readonly" touch>
      <div
        class="block-tree__handle"
        :class="{ 'block-tree__handle--disabled': disabled || total < 2 }"
        :style="{ touchAction: 'none' }"
        aria-hidden="true"
        @pointerdown="emit('pointerdown', $event)"
        @pointermove="emit('pointermove', $event)"
        @pointerup="emit('pointerup', $event)"
        @pointercancel="emit('pointercancel', $event)"
      >
        <KestrelUiIcon name="grip" :size="16" />
      </div>
      <template #content>{{ t('blocks.dragHint') }}</template>
    </KestrelUiTooltip>
    <span v-else class="block-tree__gutter" aria-hidden="true" />
    <KestrelUiTooltip touch side="bottom" :disabled="tipLines.length === 0">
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
          <span v-if="excerpt" ref="excerptEl" class="block-tree__node-excerpt">{{ excerpt }}</span>
          <span v-if="kept" class="block-tree__kept"><KestrelUiBadge variant="warning">{{ t('editor.conflictBlockKeptMarker') }}</KestrelUiBadge></span>
          <span v-if="!hidden && hiddenByParent" class="block-tree__sr-only">{{ t('blocks.hiddenWithParent') }}</span>
          <span v-if="kept" class="block-tree__sr-only">{{ t(KEPT_HINTS[kept]) }}</span>
        </span>
        <KestrelUiIcon
          v-if="hidden"
          name="eye-off"
          :size="16"
          class="block-tree__hidden-icon"
          :label="t('blocks.hiddenMarker')"
        />
        <KestrelUiIcon
          v-if="directError"
          :name="noticeIcon.error"
          :size="16"
          class="block-tree__error-icon"
          :label="t('blocks.hasProblems')"
        />
        <span
          v-else-if="nestedError"
          class="block-tree__error-dot"
          role="img"
          :aria-label="t('blocks.invalid')"
        ></span>
      </KestrelUiButton>
      <template #content><span v-for="line in tipLines" :key="line" class="block-tree__tip-line">{{ line }}</span></template>
    </KestrelUiTooltip>
    <div v-if="!readonly" class="block-tree__actions">
      <KestrelUiButton variant="icon" class="block-tree__btn" :disabled="disabled || index === 0" :aria-label="t('blocks.moveUp', { n: index + 1, name })" :aria-describedby="moveHintId" @click="emit('move', -1)"><KestrelUiIcon name="chevron-up" :size="16" /></KestrelUiButton>
      <KestrelUiButton variant="icon" class="block-tree__btn" :disabled="disabled || index === total - 1" :aria-label="t('blocks.moveDown', { n: index + 1, name })" :aria-describedby="moveHintId" @click="emit('move', 1)"><KestrelUiIcon name="chevron-down" :size="16" /></KestrelUiButton>
      <KestrelUiActionMenu
        :items="rowMenu"
        :label="t('blocks.more', { n: index + 1, name })"
        :disabled="disabled"
        trigger-class="block-tree__btn"
        @select="(action) => emit('menu', action)"
      ><KestrelUiIcon name="more-horizontal" :size="16" /></KestrelUiActionMenu>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    &__node-label {
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      flex: 1;
      min-width: 0;
      min-height: var(--k-h-row);
      padding: var(--k-space-4) var(--k-space-8) var(--k-space-4) var(--k-space-10);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      font: inherit;
      font-weight: var(--k-weight-medium);
      text-align: left;
      color: var(--k-text);
      cursor: pointer;
      transition: background-color var(--k-duration) var(--k-ease);

      &[aria-pressed='true'] {
        background: var(--k-accent-tint);
        box-shadow: inset 4px 0 0 var(--k-accent);
        font-weight: var(--k-weight-semibold);
      }
    }

    &__node-label--hidden,
    &__node-label--hidden-parent {
      border-inline-start: var(--k-line-strong) solid var(--k-text-muted);
      border-start-start-radius: 0;
      border-end-start-radius: 0;
    }

    &__node-label--hidden-parent {
      border-inline-start-style: dashed;
    }

    &__node-label--hidden .block-tree__node-name,
    &__node-label--hidden-parent .block-tree__node-name {
      color: var(--k-text-muted);
    }

    &__node-label[aria-pressed='true'] .block-tree__node-name {
      color: var(--k-text);
    }

    &__kept {
      display: inline-flex;
      align-self: flex-start;
      margin-top: var(--k-space-2);
    }

    &__hidden-icon {
      flex-shrink: 0;
      color: var(--k-text-muted);
    }

    &__node-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    &__tip-line {
      display: block;
      overflow-wrap: anywhere;
    }

    &__node-excerpt {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-regular);
      color: var(--k-text-secondary);
    }

    &__node-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__node--error .block-tree__node-name {
      color: var(--k-danger-text);
    }

    &__row {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      border: var(--k-line) solid transparent;
      border-radius: var(--k-radius-md);
    }

    &__error-icon {
      flex-shrink: 0;
      color: var(--k-danger-text);
    }
    &__error-dot {
      flex-shrink: 0;
      width: 6px;
      height: 6px;
      border-radius: var(--k-radius-full);
      background: var(--k-text-secondary);
    }

    &__handle {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 20px;
      height: var(--k-h-target-min);
      color: var(--k-text-secondary);
      cursor: grab;

      &:active {
        cursor: grabbing;
      }
    }
    &__gutter {
      flex-shrink: 0;
      width: 20px;
    }
    &__handle--disabled {
      color: var(--k-disabled-text);
      cursor: default;
    }

    &__actions {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      padding-inline: var(--k-space-16) var(--k-space-2);
      border-radius: var(--k-radius-md);
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--k-duration) var(--k-ease);
    }
    &__row:focus-within .block-tree__actions,
    &__node--selected > .block-tree__row .block-tree__actions {
      opacity: 1;
      pointer-events: auto;
    }
    &__row:not(.block-tree__row--readonly):focus-within .block-tree__node-label,
    &__node--selected > .block-tree__row:not(.block-tree__row--readonly) .block-tree__node-label {
      padding-right: 96px;
    }
    @media (hover: hover) {
      &__row:hover > .block-tree__node-label {
        background: var(--k-bg-subtle);
      }
      &__row:hover > .block-tree__node-label[aria-pressed='true'] {
        background: var(--k-accent-tint-hover);
      }
      &__row:hover .block-tree__actions {
        opacity: 1;
        pointer-events: auto;
      }
      &__row:not(.block-tree__row--readonly):hover .block-tree__node-label {
        padding-right: 96px;
      }
    }
    &__btn {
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
          background: var(--k-bg-subtle);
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
  }
}
</style>
