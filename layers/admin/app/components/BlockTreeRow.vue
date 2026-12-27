<script setup lang="ts">
import { computed, ref, useSlots } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
import { noticeIcon } from '../utils/notice-icon'
import { KEPT_HINTS } from '../utils/conflict-blocks'
import type { KeptReason } from '../utils/block-merge'

const props = defineProps<{
  label: string
  excerpt?: string
  excerptFull?: string
  icon: string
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
  markName?: string
  gapName?: string
  nestedGap?: boolean
  uploading?: boolean
  overLimit?: boolean
  limitMessage?: string
  failedMark?: string
  failedMessage?: string
  nestedFailure?: boolean
  collapsible?: boolean
  expanded?: boolean
}>()

const emit = defineEmits<{
  select: []
  toggle: []
  move: [dir: -1 | 1]
  menu: [action: string]
  pointerdown: [event: PointerEvent]
  pointermove: [event: PointerEvent]
  pointerup: [event: PointerEvent]
  pointercancel: [event: PointerEvent]
}>()

const { t } = useT()
const isPhone = useIsPhone()
const slots = useSlots()
const name = computed(() => (props.excerpt ? `${props.label} – ${props.excerpt}` : props.label))

const nameEl = ref<HTMLElement | null>(null)
const nameClipped = useTruncated(nameEl, () => props.label)
const excerptEl = ref<HTMLElement | null>(null)
const excerptClipped = useTruncated(excerptEl, () => props.excerptFull || props.excerpt || '', true)
const tipLines = computed(() =>
  [
    nameClipped.value ? props.label : null,
    props.excerpt && (excerptClipped.value || (props.excerptFull && props.excerptFull !== props.excerpt))
      ? props.excerptFull || props.excerpt
      : null,
    props.directError ? props.errorMessage || t('blocks.hasProblems') : null,
    props.failedMessage ?? null,
    props.uploading ? t('blocks.uploading') : null,
    props.directError || props.failedMessage
      ? null
      : props.overLimit
        ? props.limitMessage || t('blocks.overLimit')
        : props.nestedError
          ? t('blocks.invalid')
          : props.nestedFailure
            ? t('blocks.renderFailedInside')
            : (props.gapName ?? (props.nestedGap ? t('blocks.gapsInside') : null)),
  ].filter((line): line is string => !!line),
)

const marked = computed(
  () =>
    !!(
      props.directError ||
      props.failedMessage ||
      props.overLimit ||
      props.nestedError ||
      props.nestedFailure ||
      props.uploading ||
      props.gapName ||
      props.nestedGap
    ),
)

const rowMenu = computed<MenuItem[]>(() => [
  { label: t('blocks.menuDuplicate'), value: 'duplicate', icon: 'copy' },
  { label: t('blocks.menuCopy'), value: 'copy', icon: 'clipboard' },
  { label: t('blocks.menuPaste'), value: 'paste', icon: 'clipboard-paste' },
  { label: t('blocks.menuMoveUp'), value: 'up', icon: 'arrow-up', disabled: props.index === 0 },
  { label: t('blocks.menuMoveDown'), value: 'down', icon: 'arrow-down', disabled: props.index === props.total - 1 },
  ...(props.hidden
    ? [{ label: t('blocks.menuShow'), value: 'show', icon: 'eye' as const }]
    : props.hideable
      ? [{ label: t('blocks.menuHide'), value: 'hide', icon: 'eye-off' as const }]
      : []),
  { label: t('blocks.menuRemove'), value: 'remove', icon: 'trash', danger: true },
])

function onMenu(action: string): void {
  if (action === 'up') emit('move', -1)
  else if (action === 'down') emit('move', 1)
  else emit('menu', action)
}
</script>

<template>
  <div
    class="block-tree__row"
    :class="{
      'block-tree__row--selected': selected,
      'block-tree__row--readonly': readonly,
      'block-tree__row--add': !!slots.add && !readonly,
      'block-tree__row--touch': isPhone,
      'block-tree__row--marked': marked,
    }"
  >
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
    <KestrelUiButton
      v-if="collapsible"
      variant="icon"
      size="xs"
      class="block-tree__toggle"
      :aria-expanded="expanded"
      :aria-label="t(expanded ? 'blocks.collapse' : 'blocks.expand', { name })"
      @click="emit('toggle')"
    >
      <KestrelUiIcon :name="expanded ? 'chevron-down' : 'chevron-right'" :size="16" />
    </KestrelUiButton>
    <span v-else class="block-tree__toggle-gap" aria-hidden="true" />
    <KestrelUiTooltip side="bottom" :align="marked ? 'end' : 'center'" :disabled="tipLines.length === 0">
      <KestrelUiButton
        variant="bare"
        class="block-tree__node-label"
        :class="{
          'block-tree__node-label--selected': selected,
          'block-tree__node-label--hidden': hidden,
          'block-tree__node-label--hidden-parent': !hidden && hiddenByParent,
        }"
        :aria-pressed="selected"
        :aria-expanded="collapsible ? expanded : undefined"
        @click="emit('select')"
      >
        <KestrelUiIcon :name="icon" :size="16" class="block-tree__type-icon" />
        <span ref="nameEl" class="block-tree__node-name">{{ label }}</span>
        <span v-if="excerpt" class="block-tree__node-excerpt"
          ><span ref="excerptEl" class="block-tree__node-excerpt-text">{{ excerpt }}</span></span
        >
        <span v-if="kept" class="block-tree__kept"
          ><KestrelUiBadge variant="warning">{{ t('editor.conflictBlockKeptMarker') }}</KestrelUiBadge></span
        >
        <span v-if="!hidden && hiddenByParent" class="block-tree__sr-only">{{ t('blocks.hiddenWithParent') }}</span>
        <span v-if="kept" class="block-tree__sr-only">{{ t(KEPT_HINTS[kept]) }}</span>
        <span v-if="hidden" class="block-tree__hidden">
          <KestrelUiIcon name="eye-off" :size="14" class="block-tree__hidden-icon" :label="t('blocks.hiddenMarker')" />
          <span class="block-tree__hidden-word" aria-hidden="true">{{ t('blocks.hiddenOff') }}</span>
        </span>
        <KestrelUiIcon
          v-if="directError"
          :name="noticeIcon.error"
          :size="16"
          class="block-tree__error-icon"
          :label="markName ?? t('blocks.hasProblems')"
        />
        <KestrelUiIcon
          v-else-if="failedMessage"
          :name="noticeIcon.error"
          :size="16"
          class="block-tree__error-icon"
          :label="failedMark"
        />
        <KestrelUiIcon
          v-else-if="overLimit"
          :name="noticeIcon.warning"
          :size="16"
          class="block-tree__limit-icon"
          :label="markName ?? t('blocks.overLimit')"
        />
        <KestrelUiStatusDot
          v-else-if="nestedError || nestedFailure"
          class="block-tree__error-dot"
          tone="danger"
          :label="t(nestedError ? 'blocks.invalid' : 'blocks.renderFailedInside')"
        />
        <KestrelUiMark
          v-else-if="uploading"
          busy
          :size="16"
          class="block-tree__upload-icon"
          :label="t('blocks.uploading')"
        />
        <KestrelUiIcon
          v-else-if="gapName"
          :name="noticeIcon.warning"
          :size="16"
          class="block-tree__limit-icon"
          :label="gapName"
        />
        <KestrelUiStatusDot
          v-else-if="nestedGap"
          class="block-tree__error-dot"
          tone="warning"
          :label="t('blocks.gapsInside')"
        />
      </KestrelUiButton>
      <template #content
        ><span v-for="line in tipLines" :key="line" class="block-tree__tip-line">{{ line }}</span></template
      >
    </KestrelUiTooltip>
    <div v-if="!readonly" class="block-tree__actions">
      <div v-if="slots.add" class="block-tree__row-add"><slot name="add" /></div>
      <div class="block-tree__row-more">
        <KestrelUiActionMenu
          :items="rowMenu"
          :label="t('blocks.more', { n: index + 1, name })"
          :disabled="disabled"
          size="xs"
          @select="onMenu"
        />
      </div>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    &__row {
      --_add: 0px;
      --_more: 0px;
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      min-height: var(--k-h-row);
      padding-inline: calc(var(--k-space-4) + var(--k-line) + var(--block-tree-indent, 0px)) var(--k-line);
      border-radius: var(--k-radius-md);
      transition: background-color var(--k-duration) var(--k-ease);
    }
    &__row--add:not(.block-tree__row--readonly) {
      --_add: calc(2 * var(--k-h-target-min) + var(--k-space-4));
    }
    &__row:not(.block-tree__row--readonly, .block-tree__row--add):is(
        :hover,
        :focus-within,
        .block-tree__row--touch,
        .block-tree__row--marked
      ) {
      --_more: calc(var(--k-h-target-min) + var(--k-space-4));
    }
    @media (hover: none) {
      &__row:not(.block-tree__row--readonly, .block-tree__row--add) {
        --_more: calc(var(--k-h-target-min) + var(--k-space-4));
      }
    }
    &__row--marked:not(.block-tree__row--readonly, .block-tree__row--add) .block-tree__node-label::after {
      content: '';
      flex: var(--_spare, 0 10000 var(--k-h-target-min));
      max-inline-size: var(--k-h-target-min);
      margin-inline-start: calc(-1 * var(--k-space-4));
    }

    &__row:has(.block-tree__node-label:focus-visible) {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }

    &__node-label {
      display: flex;
      align-items: center;
      gap: var(--k-space-4);
      flex: 1;
      min-width: 0;
      min-height: var(--k-h-row);
      padding: 0 max(calc(var(--k-space-6) - var(--k-line)), var(--_add) + var(--_more)) 0 var(--k-space-2);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      font: inherit;
      font-weight: var(--k-weight-medium);
      text-align: left;
      color: var(--k-text);
      cursor: pointer;

      &[aria-pressed='true'] {
        font-weight: var(--k-weight-semibold);
      }
      &:focus-visible {
        outline: none;
      }
    }

    &__type-icon {
      color: var(--k-text-muted);
    }

    &__type-icon,
    &__hidden-icon,
    &__error-icon,
    &__limit-icon,
    &__upload-icon {
      max-inline-size: none;
    }

    &__node-name {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__node-excerpt {
      container-type: inline-size;
      flex: 1 1 0;
      min-width: 0;
      font-weight: var(--k-weight-regular);
      color: var(--k-text-muted);
    }

    &__node-excerpt-text {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      @container (max-width: 2em) {
        @include mixins.sr-only;
      }
    }

    @media (max-width: 342px) {
      &__node-label:has(.block-tree__node-excerpt) {
        --_spare: 1 1 0;
        flex-wrap: wrap;
        align-content: center;
        row-gap: 0;
        padding-block: var(--k-space-4);

        .block-tree__node-name {
          flex: 10000 1 0;
          max-inline-size: max-content;
        }
        .block-tree__node-excerpt {
          order: 1;
          flex: 0 0 100%;
          padding-inline-start: var(--block-tree-icon-room, calc(16px + var(--k-space-4)));
        }
      }
    }

    &__node-label:is(.block-tree__node-label--hidden, .block-tree__node-label--hidden-parent)
      :is(.block-tree__node-name, .block-tree__type-icon) {
      color: var(--k-text-muted);
    }

    &__node-label--hidden-parent .block-tree__type-icon {
      opacity: 0.7;
    }
    &__node-label[aria-pressed='true'] .block-tree__node-name {
      color: var(--k-text);
    }

    &__kept,
    &__hidden {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      gap: var(--k-space-4);
      margin-inline-start: auto;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-medium);
      color: var(--k-text-muted);
    }

    &__tip-line {
      display: block;
      overflow-wrap: anywhere;
    }
    &__node--error .block-tree__node-name,
    &__node--error .block-tree__node-label .block-tree__node-name {
      color: var(--k-danger-text);
    }

    &__error-icon {
      color: var(--k-danger-text);
    }
    &__error-icon,
    &__limit-icon,
    &__upload-icon,
    &__error-dot {
      margin-inline-start: auto;
    }
    &__error-dot {
      margin-inline-end: calc((16px - var(--k-space-6)) / 2);
    }
    &__kept ~ :is(.block-tree__error-icon, .block-tree__limit-icon, .block-tree__upload-icon, .block-tree__error-dot),
    &__hidden
      ~ :is(.block-tree__error-icon, .block-tree__limit-icon, .block-tree__upload-icon, .block-tree__error-dot) {
      margin-inline-start: 0;
    }
    &__upload-icon {
      color: var(--k-accent);
    }
    &__limit-icon {
      color: var(--k-warning-text);
    }
    &__handle {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 20px;
      height: var(--k-h-target-min);
      color: var(--k-text-muted);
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

    &__toggle,
    &__toggle-gap {
      flex-shrink: 0;
      width: var(--k-h-target-min);
      height: var(--k-h-target-min);
    }
    &__actions {
      position: absolute;
      top: 0;
      right: var(--k-line);
      bottom: 0;
      display: flex;
      align-items: center;
      padding-inline-end: var(--k-space-2);
      pointer-events: none;
    }
    &__row-add,
    &__row-more {
      display: flex;
      pointer-events: auto;
    }
    &__row-more {
      transition: opacity var(--k-duration) var(--k-ease);
    }
    &__row {
      @include mixins.row-hover;
    }
    @media (hover: hover) {
      &__row:not(:hover, :focus-within, .block-tree__row--touch, :has(.block-tree__row-more [aria-expanded='true']))
        .block-tree__row-more {
        opacity: 0;
        pointer-events: none;
      }
    }
    &__row.block-tree__row--selected {
      @include mixins.selected-accent;
    }
  }
}
</style>
