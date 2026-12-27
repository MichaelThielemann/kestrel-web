<script setup lang="ts">
import { useSlots } from 'vue'
import UiIcon from './Icon.vue'
import UiWarningMark from './WarningMark.vue'
import type { IconName } from '../../utils/icons'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  label: string
  index: number
  total: number
  hintId: string
  disabled?: boolean
  removable?: boolean
  reorderable?: boolean
  numbered?: boolean
  lifted?: boolean
  dragging?: boolean
  dropBefore?: boolean
  dropAfter?: boolean
  warning?: boolean
  warningLabel?: string
  mark?: 'error' | 'warning'
  notes?: readonly { text: string; tone?: 'info' }[]
  noteId?: string
  as?: 'li' | 'div'
  upLabel?: string
  downLabel?: string
  removeIcon?: IconName
}>()

const emit = defineEmits<{
  gripKeydown: [event: KeyboardEvent]
  gripBlur: [event: FocusEvent]
  pointerdown: [event: PointerEvent]
  pointermove: [event: PointerEvent]
  pointerup: [event: PointerEvent]
  pointercancel: [event: PointerEvent]
  move: [dir: -1 | 1]
  end: [dir: -1 | 1]
  remove: []
}>()

const slots = useSlots()
const { t } = useT()

function step(dir: -1 | 1) {
  if (props.disabled) return
  if (dir === -1 ? props.index === 0 : props.index === props.total - 1) {
    emit('end', dir)
    return
  }
  emit('move', dir)
}
</script>

<template>
  <component
    :is="as ?? 'li'"
    class="ui-sort-row"
    :class="{
      'ui-sort-row--lead': !!slots.lead,
      'ui-sort-row--fixed': !reorderable,
      'ui-sort-row--expandable': !!slots.body || !!notes?.length,
      'is-invalid': mark === 'error',
      'is-warning': mark === 'warning',
      'is-dragging': dragging || lifted,
    }"
  >
    <div v-if="dropBefore" class="ui-sort-row__drop is-drop-target" aria-hidden="true"></div>
    <div class="ui-sort-row__head">
      <span v-if="reorderable && total < 2" class="ui-sort-row__grip-room" aria-hidden="true"></span>
      <KestrelUiTooltip v-else-if="reorderable" touch>
        <button
          type="button"
          class="ui-sort-row__grip"
          data-sort="grip"
          :aria-label="t('sortList.grip', { label })"
          :aria-describedby="hintId"
          :aria-pressed="lifted ? 'true' : 'false'"
          :disabled="disabled"
          :style="{ touchAction: 'none' }"
          @keydown="emit('gripKeydown', $event)"
          @blur="emit('gripBlur', $event)"
          @pointerdown="emit('pointerdown', $event)"
          @pointermove="emit('pointermove', $event)"
          @pointerup="emit('pointerup', $event)"
          @pointercancel="emit('pointercancel', $event)"
        >
          <UiIcon name="grip" :size="16" />
        </button>
        <template #content>{{ t('sortList.gripTitle') }}</template>
      </KestrelUiTooltip>
      <span v-if="numbered" class="ui-sort-row__pos" aria-hidden="true">{{ index + 1 }}</span>
      <span v-if="slots.lead" class="ui-sort-row__lead"><slot name="lead" /></span>
      <slot name="heading">
        <span class="ui-sort-row__body">
          <KestrelUiClipped class="ui-sort-row__label" :text="label"
            ><slot name="label">{{ label }}</slot></KestrelUiClipped
          >
          <slot name="meta" />
        </span>
      </slot>
      <KestrelUiTooltip v-if="warning" touch>
        <span class="ui-sort-row__warning" tabindex="0">
          <UiWarningMark :label="warningLabel ?? t('sortList.warning')" />
        </span>
        <template #content>{{ warningLabel ?? t('sortList.warning') }}</template>
      </KestrelUiTooltip>
      <slot name="actions" />
      <KestrelUiTooltip v-if="reorderable && total > 1">
        <button
          type="button"
          class="ui-sort-row__btn"
          data-sort="up"
          :aria-label="upLabel ?? t('sortList.up', { label })"
          :aria-disabled="index === 0 ? 'true' : undefined"
          :disabled="disabled"
          @click="step(-1)"
        >
          <UiIcon name="arrow-up" :size="16" />
        </button>
        <template #content>{{ upLabel ?? t('sortList.up', { label }) }}</template>
      </KestrelUiTooltip>
      <KestrelUiTooltip v-if="reorderable && total > 1">
        <button
          type="button"
          class="ui-sort-row__btn"
          data-sort="down"
          :aria-label="downLabel ?? t('sortList.down', { label })"
          :aria-disabled="index === total - 1 ? 'true' : undefined"
          :disabled="disabled"
          @click="step(1)"
        >
          <UiIcon name="arrow-down" :size="16" />
        </button>
        <template #content>{{ downLabel ?? t('sortList.down', { label }) }}</template>
      </KestrelUiTooltip>
      <template v-if="slots.menu">
        <span class="ui-sort-row__wide"><slot name="trailing" /></span>
        <span class="ui-sort-row__narrow"><slot name="menu" /></span>
      </template>
      <slot v-else name="trailing" />
      <KestrelUiTooltip v-if="removable">
        <button
          type="button"
          class="ui-sort-row__btn ui-sort-row__btn--remove"
          data-sort="remove"
          :aria-label="t('sortList.remove', { label })"
          :disabled="disabled"
          @click="emit('remove')"
        >
          <UiIcon :name="removeIcon ?? 'x'" :size="16" />
        </button>
        <template #content>{{ t('sortList.remove', { label }) }}</template>
      </KestrelUiTooltip>
    </div>
    <div v-if="notes?.length" :id="noteId">
      <KestrelUiNoteLine
        v-for="(note, at) in notes"
        :key="at"
        :tone="note.tone ?? 'warning'"
        size="sm"
        class="ui-sort-row__note"
        >{{ note.text }}</KestrelUiNoteLine
      >
    </div>
    <slot name="body" />
    <div v-if="dropAfter" class="ui-sort-row__drop ui-sort-row__drop--after is-drop-target" aria-hidden="true"></div>
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-sort-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--k-space-2);
    min-height: var(--k-h-row-lg);
    padding: var(--k-space-2) var(--k-space-2) var(--k-space-2) 0;
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &--lead {
      min-height: calc(var(--k-h-row-lg) + var(--k-space-4));
    }

    &.is-warning {
      @include mixins.warning-frame;
    }

    &.is-invalid {
      @include mixins.invalid-frame;
    }

    &.is-dragging {
      z-index: 2;
      border-color: var(--k-accent);
      box-shadow: var(--k-shadow-drag);
    }
  }

  .ui-sort-row__head {
    display: contents;
  }

  .ui-sort-row--expandable {
    display: block;
    min-height: 0;
    padding: 0;

    > .ui-sort-row__head {
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      min-height: calc(var(--k-h-row-lg) - 2 * var(--k-line));
      padding: var(--k-space-2) var(--k-space-2) var(--k-space-2) 0;
    }

    &.ui-sort-row--fixed > .ui-sort-row__head {
      padding-inline-start: var(--k-space-6);
    }
  }

  .ui-sort-row__note {
    padding: 0 var(--k-space-8) var(--k-space-6);
    color: var(--k-text-secondary);
  }

  .ui-sort-row__grip,
  .ui-sort-row__btn {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--k-h-control-sm);
    height: var(--k-h-control-sm);
    padding: 0;
    border: 0;
    border-radius: var(--k-radius-md);
    background: transparent;
    color: var(--k-text-secondary);
    cursor: pointer;
    transition:
      background-color var(--k-duration) var(--k-ease),
      color var(--k-duration) var(--k-ease);

    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }

    &:disabled,
    &[aria-disabled='true'] {
      color: var(--k-disabled-text);
      cursor: default;
    }
  }

  .ui-sort-row__btn:not(:disabled, [aria-disabled='true']) {
    @include mixins.hover {
      background: var(--ui-button-hover, var(--k-bg-subtle));
      color: var(--k-text);
    }

    &:active {
      background: var(--k-bg-active);
    }
  }

  .ui-sort-row__btn--remove:not(:disabled) {
    @include mixins.hover {
      background: var(--k-danger-tint);
      color: var(--k-danger-text);
    }
  }

  .ui-sort-row__grip {
    color: var(--k-text-muted);
    cursor: grab;

    &[aria-pressed='true'] {
      color: var(--k-accent);
    }
  }

  .ui-sort-row.is-dragging .ui-sort-row__grip {
    cursor: grabbing;
  }

  .ui-sort-row--fixed {
    padding-inline-start: var(--k-space-6);
  }

  .ui-sort-row__pos {
    flex: none;
    min-width: 14px;
    color: var(--k-text-muted);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-variant-numeric: tabular-nums;
    text-align: end;
  }

  .ui-sort-row__lead {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 28px;
    overflow: hidden;
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-active);
    color: var(--k-text-secondary);

    > :is(img, span) {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  .ui-sort-row__grip-room {
    flex: none;
    width: var(--k-h-control-sm);
  }

  .ui-sort-row__body {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
  }

  .ui-sort-row__wide {
    display: contents;
  }

  .ui-sort-row__narrow {
    display: none;
  }

  @include mixins.sort-list-narrow {
    .ui-sort-row__body {
      flex-direction: column;
      align-items: stretch;
    }

    .ui-sort-row__wide {
      display: none;
    }

    .ui-sort-row__narrow {
      display: contents;
    }
  }

  .ui-sort-row__label {
    flex: 1;
    min-width: 0;
    padding: 0 var(--k-space-4);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ui-sort-row__warning {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--k-h-target-min);
    height: var(--k-h-control-sm);
    border-radius: var(--k-radius-md);
  }

  .ui-sort-row__drop {
    position: absolute;
    z-index: 1;
    top: calc(-1 * (var(--k-space-4) + var(--k-line)));
    right: 0;
    left: 0;
    height: var(--k-space-4);
    border: var(--k-line-strong) dashed var(--k-accent);
    border-radius: var(--k-radius-sm);
    background: var(--k-accent-tint);
    pointer-events: none;

    &--after {
      top: auto;
      bottom: calc(-1 * (var(--k-space-4) + var(--k-line)));
    }
  }
}
</style>
