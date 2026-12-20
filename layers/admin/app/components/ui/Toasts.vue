<script setup lang="ts">
import { onUnmounted } from 'vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { noticeIcon } from '../../utils/notice-icon'
import { plainText, type DisplayText } from '../../utils/display-text'

const toasts = useToast()
const { t } = useT()
const { target: portalTarget } = useAdminPortal()

function spoken(toast: { message: DisplayText; action?: { label: string } }): string {
  const message = plainText(toast.message)
  if (!toast.action) return message
  return t('toast.withAction', { message: message.replace(/[.!?]$/, ''), action: toast.action.label })
}

let returnTo: HTMLElement | null = null

function onRegionFocusIn(e: FocusEvent) {
  const region = e.currentTarget
  const from = e.relatedTarget
  if (region instanceof HTMLElement && from instanceof HTMLElement && !region.contains(from)) returnTo = from
}

function leave(e: MouseEvent, dismiss: () => void) {
  const toast = e.currentTarget instanceof Element ? e.currentTarget.closest('.ui-toast') : null
  const focused = toast !== null && toast.contains(document.activeElement)
  dismiss()
  if (!focused) return
  const target = returnTo?.isConnected ? returnTo : document.querySelector<HTMLElement>('main[tabindex]')
  returnTo = null
  target?.focus()
}

function onFocusOut(id: number, e: FocusEvent) {
  const toast = e.currentTarget
  const next = e.relatedTarget
  if (toast instanceof HTMLElement && next instanceof Node && toast.contains(next)) return
  toasts.release(id, 'focus')
}

onUnmounted(() => toasts.clear())
</script>

<template>
  <Teleport :to="portalTarget">
    <div class="admin-portal">
      <div class="ui-toasts__live" aria-live="polite" role="status">
        <template v-for="toast in toasts.items" :key="`p-${toast.id}`">
          <div v-if="toast.type !== 'error' && toast.type !== 'warning'">{{ spoken(toast) }}</div>
        </template>
      </div>
      <div class="ui-toasts__live" aria-live="assertive" role="alert">
        <template v-for="toast in toasts.items" :key="`a-${toast.id}`">
          <div v-if="toast.type === 'error' || toast.type === 'warning'">{{ spoken(toast) }}</div>
        </template>
      </div>
      <div class="ui-toasts" role="region" :aria-label="t('toast.region')" @focusin="onRegionFocusIn">
        <TransitionGroup name="ui-toast">
          <div
            v-for="toast in toasts.items"
            :key="toast.id"
            class="ui-toast"
            :class="`ui-toast--${toast.type}`"
            @mouseenter="toasts.hold(toast.id, 'hover')"
            @mouseleave="toasts.release(toast.id, 'hover')"
            @focusin="toasts.hold(toast.id, 'focus')"
            @focusout="onFocusOut(toast.id, $event)"
          >
            <KestrelUiIcon :name="noticeIcon[toast.type]" :size="16" class="ui-toast__icon" />
            <KestrelUiMessageLines class="ui-toast__msg" :text="toast.message" keep-names />
            <KestrelUiButton v-if="toast.action" variant="ghost" size="sm" class="ui-toast__action" @click="leave($event, () => toasts.runAction(toast.id))">{{ toast.action.label }}</KestrelUiButton>
            <button type="button" class="ui-toast__close" :aria-label="t('toast.dismiss')" @click="leave($event, () => toasts.dismiss(toast.id))">
              <KestrelUiIcon name="x" :size="14" />
            </button>
          </div>
        </TransitionGroup>
      </div>
    </div>
  </Teleport>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-toasts__live { @include mixins.sr-only; }

  .ui-toasts {
    position: fixed;
    inset-block-end: var(--k-space-16);
    inset-inline-end: var(--k-space-16);
    z-index: var(--k-z-toast);
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    width: min(22rem, calc(100vw - var(--k-w-rail-collapsed) - var(--k-space-16) * 2));
    pointer-events: none;
  }

  .ui-toast {
    --_tone: var(--k-border-strong);
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-8);
    padding: var(--k-space-8) var(--k-space-8) var(--k-space-8) var(--k-space-10);
    background: var(--k-bg-surface);
    color: var(--k-text);
    border: var(--k-line) solid var(--k-border-strong);
    border-inline-start: var(--k-line-strong) solid var(--_tone);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &--success { --_tone: var(--k-success); }
    &--error { --_tone: var(--k-danger); }
    &--warning { --_tone: var(--k-warning-icon); }
    &--info { --_tone: var(--k-info); }

    &__icon { flex-shrink: 0; margin-block-start: var(--k-space-4); color: var(--_tone); }

    &__msg { flex: 1 1 auto; min-width: 0; padding-block: var(--k-space-2); }

    &__action {
      flex-shrink: 0;
      min-height: var(--k-h-target-min);
    }

    &__close {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: var(--k-h-target-min);
      min-height: var(--k-h-target-min);
      padding: 0;
      border: 0;
      border-radius: var(--k-radius-sm);
      background: transparent;
      color: var(--k-text-secondary);
      cursor: pointer;

      @include mixins.hover { background: var(--k-bg-subtle); color: var(--k-text); }
      &:active { background: var(--k-bg-active); color: var(--k-text); }
    }
  }

  .ui-toast-enter-active,
  .ui-toast-leave-active {
    transition:
      opacity var(--k-duration) var(--k-ease),
      transform var(--k-duration) var(--k-ease);
  }
  .ui-toast-enter-from,
  .ui-toast-leave-to {
    opacity: 0;
    transform: translateY(var(--k-space-8));
  }
}
</style>
