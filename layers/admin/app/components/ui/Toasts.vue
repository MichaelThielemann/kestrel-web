<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast, type Toast } from '#kestrel-admin/composables/useToast'
import { useToastScroll } from '#kestrel-admin/composables/useToastScroll'
import { noticeIcon } from '../../utils/notice-icon'
import { spokenText, type DisplayText } from '../../utils/display-text'

const toasts = useToast()
const { t } = useT()
const { target: portalTarget } = useAdminPortal()

function spoken(toast: { message: DisplayText; action?: { label: string } }): string {
  const message = spokenText(toast.message)
  if (!toast.action) return message
  return t('toast.withAction', { message: message.replace(/[.!?]$/, ''), action: toast.action.label })
}

let returnTo: HTMLElement | null = null

function onRegionFocusIn(e: FocusEvent) {
  const region = e.currentTarget
  const from = e.relatedTarget
  if (region instanceof HTMLElement && from instanceof HTMLElement && !region.contains(from)) returnTo = from
  onFocusIn(e)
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

function act(e: MouseEvent, toast: Toast) {
  if (toast.action?.done === undefined) leave(e, () => toasts.runAction(toast.id))
  else toasts.runAction(toast.id)
}

function onFocusOut(id: number, e: FocusEvent) {
  const toast = e.currentTarget
  const next = e.relatedTarget
  if (toast instanceof HTMLElement && next instanceof Node && toast.contains(next)) return
  toasts.release(id, 'focus')
}

const BAND_PX = 128
const PHONE = '(max-width: 40rem)'
const RESERVE_VAR = '--ui-toasts-reserve'
const lift = ref(0)
const reserve = ref(0)
const region = ref<HTMLElement | null>(null)
const { scrolls, onFocusIn } = useToastScroll(region, () => toasts.items.at(-1)?.id)

function setReserve(px: number): void {
  reserve.value = px
  const style = document.documentElement.style
  if (px > 0) style.setProperty(RESERVE_VAR, `${px}px`)
  else style.removeProperty(RESERVE_VAR)
}

function barsFromBelow(): { top: number; bottom: number }[] {
  return [...document.querySelectorAll<HTMLElement>('.ui-dialog__footer, [data-toast-clear]')]
    .flatMap((el) => {
      const box = el.getBoundingClientRect()
      const shifted = el.matches('[data-toast-clear]') ? reserve.value : 0
      return el.closest('[aria-hidden="true"]') || box.height === 0
        ? []
        : [{ top: box.top + shifted, bottom: box.bottom + shifted }]
    })
    .sort((a, b) => b.bottom - a.bottom)
}

function measureLift(): void {
  if (!import.meta.client) return
  const bottom = window.innerHeight
  let covered = 0
  for (const bar of barsFromBelow())
    if (bar.bottom >= bottom - covered - BAND_PX) covered = Math.max(covered, bottom - bar.top)
  lift.value = Math.min(covered, bottom / 2)
  const box = region.value?.getBoundingClientRect()
  const phone = window.matchMedia(PHONE).matches
  if (toasts.items.length > 0 && lift.value === 0 && phone && box !== undefined && box.height > 0) {
    disarmRelease()
    const stack = region.value?.firstElementChild
    const inset = stack ? Number.parseFloat(getComputedStyle(stack).paddingTop) || 0 : 0
    setReserve(Math.ceil(Math.min(bottom - box.top - inset, bottom / 2)))
  } else if (reserve.value > 0 && lift.value === 0 && phone && toasts.items.length === 0) {
    armRelease()
  } else {
    disarmRelease()
    setReserve(0)
  }
}

const RELEASE_EVENTS = ['scroll', 'pointerdown', 'keydown'] as const
let releaseArmed = false

function releaseReserve(): void {
  disarmRelease()
  setReserve(0)
}

function armRelease(): void {
  if (releaseArmed) return
  releaseArmed = true
  for (const name of RELEASE_EVENTS) document.addEventListener(name, releaseReserve, { capture: true, passive: true })
}

function disarmRelease(): void {
  if (!releaseArmed) return
  releaseArmed = false
  for (const name of RELEASE_EVENTS) document.removeEventListener(name, releaseReserve, { capture: true })
}

let frame: number | null = null
function measureSoon(): void {
  if (!toasts.items.length || frame !== null) return
  frame = requestAnimationFrame(() => {
    frame = null
    measureLift()
  })
}

let portalObserver: MutationObserver | null = null
function observePortal(target: string | HTMLElement): void {
  portalObserver?.disconnect()
  portalObserver = new MutationObserver(measureSoon)
  const portal = typeof target === 'string' ? document.querySelector(target) : target
  for (const host of [portal, document.getElementById('admin-main')])
    if (host) portalObserver.observe(host, { childList: true })
}

const stopLift = watch(() => toasts.items.length, measureLift, { flush: 'post' })
const stopPortal = watch(
  portalTarget,
  (target) => {
    if (import.meta.client) observePortal(target)
  },
  { flush: 'post' },
)
let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  if (region.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measureSoon)
    resizeObserver.observe(region.value)
  }
  window.addEventListener('resize', measureLift, { passive: true })
  document.addEventListener('transitionend', measureSoon, { passive: true })
  document.addEventListener('animationend', measureSoon, { passive: true })
  observePortal(portalTarget.value)
})
onUnmounted(() => {
  stopLift()
  stopPortal()
  portalObserver?.disconnect()
  portalObserver = null
  if (frame !== null) cancelAnimationFrame(frame)
  frame = null
  resizeObserver?.disconnect()
  resizeObserver = null
  releaseReserve()
  document.removeEventListener('transitionend', measureSoon)
  document.removeEventListener('animationend', measureSoon)
  window.removeEventListener('resize', measureLift)
  toasts.clear()
})
</script>

<template>
  <Teleport :to="portalTarget">
    <div class="admin-portal">
      <div class="ui-toasts__live" aria-live="polite" role="status">
        <template v-for="toast in toasts.items" :key="`p-${toast.id}`">
          <div v-if="toast.type !== 'error' && toast.type !== 'warning'">{{ spoken(toast) }}</div>
          <div v-if="toast.confirmed">{{ toast.action?.done }}</div>
        </template>
      </div>
      <div class="ui-toasts__live" aria-live="assertive" role="alert">
        <template v-for="toast in toasts.items" :key="`a-${toast.id}`">
          <div v-if="toast.type === 'error' || toast.type === 'warning'">{{ spoken(toast) }}</div>
        </template>
      </div>
      <div
        ref="region"
        class="ui-toasts"
        :class="{ 'ui-toasts--scrolls': scrolls }"
        role="region"
        :aria-label="t('toast.region')"
        :style="lift ? { '--ui-toasts-lift': `${lift}px` } : undefined"
        @focusin="onRegionFocusIn"
      >
        <TransitionGroup name="ui-toast" tag="div" class="ui-toasts__stack">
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
            <button
              type="button"
              class="ui-toast__close"
              :aria-label="t('toast.dismiss')"
              @click="leave($event, () => toasts.dismiss(toast.id))"
            >
              <KestrelUiIcon name="x" :size="14" />
            </button>
            <div v-if="toast.action" class="ui-toast__footer">
              <KestrelUiButton
                variant="ghost"
                size="sm"
                class="ui-toast__action"
                v-bind="toast.confirmed ? { icon: 'check' } : {}"
                @click="act($event, toast)"
                >{{ toast.confirmed ? toast.action.done : toast.action.label }}</KestrelUiButton
              >
            </div>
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
  .ui-toasts__live {
    @include mixins.sr-only;
  }

  .ui-toasts {
    position: fixed;
    inset-block-end: var(--ui-toasts-lift, 0px);
    inset-inline-end: 0;
    z-index: var(--k-z-toast);
    display: flex;
    flex-direction: column-reverse;
    max-block-size: calc(100dvh - var(--ui-toasts-lift, 0px));
    overflow: hidden auto;
    overscroll-behavior: contain;
    pointer-events: none;

    &--scrolls {
      pointer-events: auto;
    }
  }

  .ui-toasts__stack {
    box-sizing: content-box;
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--k-space-6);
    width: min(22rem, calc(100vw - var(--k-w-rail-collapsed) - var(--k-space-16) * 2));
    padding: var(--k-space-16);
  }

  .ui-toast {
    --_tone: var(--k-border-strong);
    scroll-margin-block: var(--k-space-16);
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--k-space-8);
    padding: var(--k-space-8) var(--k-space-8) var(--k-space-8) calc(var(--k-space-10) + var(--k-line));
    background: var(--k-bg-surface);
    color: var(--k-text);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &--success {
      --_tone: var(--k-success);
    }
    &--error {
      --_tone: var(--k-danger);
    }
    &--warning {
      --_tone: var(--k-warning-icon);
    }
    &--info {
      --_tone: var(--k-info);
    }

    &__icon {
      flex-shrink: 0;
      margin-block-start: var(--k-space-4);
      color: var(--_tone);
    }

    &__msg {
      flex: 1 1 0;
      min-width: 0;
      padding-block: var(--k-space-2);
    }

    &__footer {
      display: flex;
      flex: 1 0 100%;
      justify-content: flex-end;
      margin-block-start: calc(var(--k-space-4) * -1);
    }

    &__action {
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

      @include mixins.hover {
        background: var(--ui-button-hover, var(--k-bg-subtle));
        color: var(--k-text);
      }
      &:active {
        background: var(--k-bg-active);
        color: var(--k-text);
      }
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
