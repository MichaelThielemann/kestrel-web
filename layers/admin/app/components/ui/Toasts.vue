<script setup lang="ts">
import { onUnmounted } from 'vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

const toasts = useToast()
const { t } = useT()
const { target: portalTarget } = useAdminPortal()

function spoken(toast: { message: string; action?: { label: string } }): string {
  if (!toast.action) return toast.message
  return t('toast.withAction', { message: toast.message.replace(/[.!?]$/, ''), action: toast.action.label })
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
            <span class="ui-toast__msg">{{ toast.message }}</span>
            <KestrelUiButton v-if="toast.action" variant="ghost" size="sm" class="ui-toast__action" @click="leave($event, () => toasts.runAction(toast.id))">{{ toast.action.label }}</KestrelUiButton>
            <button type="button" class="ui-toast__close" :aria-label="t('toast.dismiss')" @click="leave($event, () => toasts.dismiss(toast.id))">
              <KestrelUiIcon name="x" size="0.875rem" />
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
    width: min(22rem, calc(100vw - calc(var(--k-space-16) * 4)));
    pointer-events: none;
  }

  .ui-toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    padding: var(--k-space-8) var(--k-space-8) var(--k-space-8) var(--k-space-10);
    background: var(--k-bg-surface);
    color: var(--k-text);
    border: 1px solid var(--k-border);
    border-inline-start: 4px solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &--success { border-inline-start-color: var(--k-success); }
    &--error { border-inline-start-color: var(--k-danger); }
    &--warning { border-inline-start-color: var(--k-warning-icon); }
    &--info { border-inline-start-color: var(--k-accent); }

    &__msg { flex: 1 1 auto; min-width: 0; }

    &__action {
      flex-shrink: 0;
      min-height: 1.5rem;
    }

    &__close {
      @include mixins.focus-ring;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 1.5rem;
      min-height: 1.5rem;
      padding: var(--k-space-4);
      border: 0;
      border-radius: var(--k-radius-sm);
      background: transparent;
      color: var(--k-text-secondary);

      &:hover { background: var(--k-bg-subtle); color: var(--k-text); }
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
