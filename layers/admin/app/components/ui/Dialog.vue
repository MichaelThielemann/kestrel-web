<script setup lang="ts">
import {
  DialogRoot,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from 'reka-ui'
import UiIcon from './Icon.vue'
import { nameParts } from '../../utils/name-parts'
import { useDialogLayer } from '#kestrel-admin/composables/useDialogLayer'
import { useDialogPin } from '#kestrel-admin/composables/useDialogPin'
import { useDialogRefocus } from '#kestrel-admin/composables/useDialogRefocus'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useScrollStop } from '#kestrel-admin/composables/useScrollStop'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useT } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  open: boolean
  title: string
  titleFile?: string
  description?: string
  size?: 'md' | 'lg' | 'xl' | 'screen'
  fill?: boolean
  anchor?: 'center' | 'top'
  nested?: boolean
  persistent?: boolean
  locked?: boolean
  ignoreDoubleClick?: boolean
  session?: boolean
}>()
const emit = defineEmits<{
  'update:open': [boolean]
  openAutoFocus: [Event]
  escapeKeyDown: [KeyboardEvent]
  openerGone: [Event]
}>()
const { t } = useT()
const { target: portalTarget } = useAdminPortal()
provide(viewOnlyKey, ref(false))
const bodyEl = ref<HTMLElement | null>(null)
const bodyNeedsStop = useScrollStop(bodyEl)
const more = useMoreBelow(bodyEl)

const pin = useDialogPin(
  () => props.open,
  () => props.anchor !== 'top' && props.size !== 'screen',
)

const fileAt = computed(() => (props.titleFile ? props.title.indexOf(props.titleFile) : -1))

const FIELDS =
  '.ui-dialog__body :is(input:not([type="checkbox"], [type="radio"], [type="hidden"]), textarea, [role="combobox"], [role="spinbutton"]):not(:disabled)'
function onOpenAutoFocus(event: Event) {
  emit('openAutoFocus', event)
  const content = event.target
  if (
    event.defaultPrevented ||
    !(content instanceof HTMLElement) ||
    !content.querySelector('.ui-button--danger-primary')
  )
    return
  const start = content.querySelector<HTMLElement>(FIELDS) ?? content.querySelector<HTMLElement>('[data-dialog-cancel]')
  if (!start) return
  event.preventDefault()
  start.focus()
}

let focused: HTMLElement | null = null
function onFocusIn(e: Event) {
  if (e.target instanceof HTMLElement) focused = e.target
}
useDialogRefocus(bodyEl)
const { layer, focusOpenedOver } = useDialogLayer(
  () => props.open,
  props.session === true,
  () => {
    if (focused?.isConnected) focused.focus()
  },
)

const DOUBLE_CLICK_MS = 500
let openedAt = 0
const returnTarget = shallowRef<HTMLElement | null>(null)
const stopOpenWatch = watch(
  () => props.open,
  (open) => {
    if (!open) return
    openedAt = performance.now()
    returnTarget.value = focusOrigin()
  },
  { immediate: true, flush: 'sync' },
)
onUnmounted(() => stopOpenWatch())

function focusOrigin(): HTMLElement | null {
  if (!import.meta.client) return null
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || active === document.body) return null
  const menuId = active.closest('[role="menu"]')?.getAttribute('aria-labelledby')
  const trigger = menuId ? document.getElementById(menuId) : null
  return trigger ?? active
}
function onCloseAutoFocus(e: Event) {
  if (props.open) {
    e.preventDefault()
    return
  }
  const target = returnTarget.value
  returnTarget.value = null
  if (props.session && focusOpenedOver()) {
    e.preventDefault()
    return
  }
  if (!target?.isConnected) {
    emit('openerGone', e)
    return
  }
  e.preventDefault()
  target.focus()
}

const CLICK_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'file'])

function onInteractOutside(e: CustomEvent<{ originalEvent: Event }>) {
  const target = e.detail.originalEvent.target
  if (props.ignoreDoubleClick && performance.now() - openedAt < DOUBLE_CLICK_MS) e.preventDefault()
  if (props.persistent || props.locked || (target instanceof Element && target.closest('.ui-toasts')))
    e.preventDefault()
}
function onEscapeKeyDown(e: KeyboardEvent) {
  if (props.locked) e.preventDefault()
  emit('escapeKeyDown', e)
}
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented) return
  const el = e.target
  if (!(el instanceof HTMLInputElement) || CLICK_INPUT_TYPES.has(el.type)) return
  e.preventDefault()
  const form = el.form
  if (!form) return
  const keepPage = (submit: Event) => submit.preventDefault()
  form.addEventListener('submit', keepPage)
  try {
    form.requestSubmit()
  } finally {
    form.removeEventListener('submit', keepPage)
  }
}
</script>

<template>
  <DialogRoot :open="props.open" @update:open="emit('update:open', $event)">
    <DialogPortal :key="layer" :to="portalTarget">
      <DialogOverlay
        class="ui-dialog__overlay"
        :class="{ 'ui-dialog__overlay--nested': nested, 'ui-dialog__overlay--session': session }"
      />
      <DialogContent
        class="ui-dialog__content"
        :class="[
          `ui-dialog__content--${size ?? 'md'}`,
          {
            'ui-dialog__content--fill': fill,
            'ui-dialog__content--nested': nested,
            'ui-dialog__content--session': session,
            'ui-dialog__content--top': anchor === 'top',
          },
        ]"
        v-bind="description ? {} : { 'aria-describedby': undefined }"
        @pointerdown.capture="pin"
        @keydown.capture="pin"
        @keydown="onKeydown"
        @focusin="onFocusIn"
        @open-auto-focus="onOpenAutoFocus"
        @escape-key-down="onEscapeKeyDown"
        @close-auto-focus="onCloseAutoFocus"
        @interact-outside="onInteractOutside"
      >
        <header
          class="ui-dialog__header"
          :class="{ 'ui-dialog__header--help': $slots.help, 'ui-dialog__header--status': $slots.status }"
        >
          <DialogTitle class="ui-dialog__title"
            ><template v-if="titleFile && fileAt >= 0"
              >{{ title.slice(0, fileAt)
              }}<span class="ui-dialog__file"
                ><template v-for="(part, n) in nameParts(titleFile)" :key="n">{{ part }}<wbr /></template></span
              >{{ title.slice(fileAt + titleFile.length) }}</template
            ><template v-else>{{ title }}</template></DialogTitle
          >
          <KestrelUiFieldHelp v-if="$slots.help" :name="title" side="bottom"><slot name="help" /></KestrelUiFieldHelp>
          <slot name="status" />
          <DialogClose
            data-test="dialog-close"
            class="ui-dialog__close"
            :disabled="locked"
            :aria-label="t('common.close')"
            ><UiIcon name="x" :size="16"
          /></DialogClose>
        </header>
        <DialogDescription v-if="description" class="ui-dialog__desc">{{ description }}</DialogDescription>
        <div
          ref="bodyEl"
          class="ui-dialog__body"
          :data-more="more || undefined"
          :tabindex="bodyNeedsStop ? 0 : undefined"
          :role="bodyNeedsStop ? 'region' : undefined"
          :aria-label="bodyNeedsStop ? title : undefined"
        >
          <slot />
        </div>
        <footer v-if="$slots.footer" class="ui-dialog__footer"><slot name="footer" /></footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;
@use '../../assets/scss/scroll-fade' as fade;

#{$root} {
  .ui-dialog__overlay {
    position: fixed;
    inset: 0;
    z-index: var(--k-z-dialog);
    background: var(--k-overlay);
  }
  .ui-dialog__content {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: var(--k-z-dialog);
    max-height: calc(100svh - calc(var(--k-space-16) * 2));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--k-bg-surface);
    color: var(--k-text);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-lg);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-10);

    @include mixins.focus-ring;
  }
  @supports (top: round(down, 50%, 1px)) {
    .ui-dialog__content {
      top: round(down, 50%, 1px);
      left: round(down, 50%, 1px);
      transform: translate(round(-50%, 1px), round(-50%, 1px));
    }
  }
  .ui-dialog__content--md,
  .ui-dialog__content--lg,
  .ui-dialog__content--xl {
    width: max-content;
    min-width: min(32rem, calc(100vw - 2rem));
    max-width: min(var(--ui-dialog-max), calc(100vw - 2rem));
  }
  .ui-dialog__content--md {
    --ui-dialog-max: 32rem;
  }
  .ui-dialog__content--lg {
    --ui-dialog-max: 64rem;
  }
  .ui-dialog__content--xl {
    --ui-dialog-max: 80rem;
  }
  .ui-dialog__content--fill {
    width: min(var(--ui-dialog-max), calc(100vw - 2rem));
  }
  .ui-dialog__content--lg:not(.ui-dialog__content--fill),
  .ui-dialog__content--xl:not(.ui-dialog__content--fill) {
    .ui-dialog__desc,
    .ui-dialog__body :is(p:not([data-sets-width]), .ui-alert),
    .ui-dialog__footer p {
      contain: inline-size;
    }

    .ui-dialog__title,
    .ui-dialog__desc,
    .ui-dialog__body :is(p, dd),
    .ui-dialog__footer p {
      max-inline-size: 48rem;
    }
  }
  .ui-dialog__content--screen {
    inset: var(--k-space-16);
    transform: none;
    width: auto;
    max-width: 1600px;
    max-height: none;
    margin-inline: auto;

    @supports (top: round(down, 50%, 1px)) {
      margin-inline: max(0px, round(down, 50% - var(--k-space-16) - 800px, 1px)) auto;
    }
  }
  .ui-dialog__content--top {
    top: max(var(--k-space-16), 12svh);
    transform: translateX(-50%);
    max-height: calc(100svh - max(var(--k-space-16), 12svh) - var(--k-space-16));

    @supports (top: round(down, 50%, 1px)) {
      top: round(max(var(--k-space-16), 12svh), 1px);
      transform: translateX(round(-50%, 1px));
    }
  }
  .ui-dialog__content[data-pinned] {
    transform: translateX(-50%);

    @supports (top: round(down, 50%, 1px)) {
      transform: translateX(round(-50%, 1px));
    }
  }
  @media (max-width: 40rem) {
    .ui-dialog__content--top {
      top: var(--k-space-8);
      max-height: calc(100svh - var(--k-space-16));
    }
  }
  .ui-dialog__header,
  .ui-dialog__desc,
  .ui-dialog__footer {
    flex: 0 0 auto;
  }
  .ui-dialog__body {
    @include mixins.focus-room;
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    @include fade.scroll-fade($end: calc(var(--k-focus-width) + var(--k-focus-offset)));
  }
  .ui-dialog__stack {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);

    > * {
      margin-block: 0;
    }
  }
  .ui-dialog__body:focus-visible {
    outline: var(--k-focus-width) solid var(--k-focus-ring);
    outline-offset: var(--k-focus-offset);
  }
  .ui-dialog__content--screen > .ui-dialog__body {
    display: flex;
    flex-direction: column;
  }
  @media (max-width: 48rem) {
    .ui-dialog__content--screen {
      inset: var(--k-space-8);
    }
  }
  @media (max-width: 40rem) {
    .ui-dialog__content--screen {
      inset: 0;
      max-width: none;
      border-radius: 0;
    }
  }
  .ui-dialog__overlay--nested,
  .ui-dialog__content--nested {
    z-index: var(--k-z-popover);
  }
  .ui-dialog__overlay--session,
  .ui-dialog__content--session {
    z-index: var(--k-z-session);
  }
  .ui-dialog__content--nested {
    max-height: calc(100svh - 6rem);
    overflow: auto;
  }
  .ui-dialog__content--nested.ui-dialog__content--screen {
    max-height: none;
  }
  .ui-dialog__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--k-space-6);
    margin-bottom: var(--k-space-8);
  }
  .ui-dialog__header--help {
    justify-content: flex-start;
    gap: 0;

    .ui-dialog__title {
      flex-grow: 0;
    }
    .ui-dialog__close {
      margin-inline-start: auto;
    }
  }
  .ui-dialog__header--status {
    --ui-control-h: var(--k-h-control-sm);
  }
  .ui-dialog__title {
    flex: 1 1 auto;
    min-width: 0;
    padding-block: max(0px, calc((var(--ui-control-h, var(--k-h-target-min)) - var(--k-leading-lg)) / 2));
    hyphens: auto;
    hyphenate-limit-chars: 16 6 6;
    overflow-wrap: anywhere;
    font-size: var(--k-text-lg);
    line-height: var(--k-leading-lg);
    font-weight: var(--k-weight-bold);
    margin: 0;
  }
  .ui-dialog__file {
    hyphens: manual;
  }
  .ui-dialog__desc {
    margin: 0 0 var(--k-space-8);
    color: var(--k-text);
  }
  .ui-dialog__desc:has(+ .ui-dialog__body:empty) {
    margin-bottom: 0;
  }
  .ui-dialog__close {
    display: inline-flex;
    flex: none;
    align-self: flex-start;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--ui-control-h, var(--k-h-target-min));
    min-block-size: var(--ui-control-h, var(--k-h-target-min));
    padding: 0;
    background: none;
    border: 0;
    cursor: pointer;
    color: var(--k-text-secondary);
    border-radius: var(--k-radius-sm);

    @include mixins.hover {
      background: var(--ui-button-hover, var(--k-bg-subtle));
      color: var(--k-text);
    }
    &:active {
      background: var(--k-bg-active);
      color: var(--k-text);
    }

    &:disabled {
      background: none;
      color: var(--k-disabled-text);
      cursor: not-allowed;
    }
  }
  .ui-dialog__footer {
    margin-top: var(--k-space-10);

    @include mixins.dialog-actions;

    > p {
      flex: 1 1 16rem;
      order: -1;
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }
  }
  @media (max-width: 40rem) {
    .ui-dialog__footer > p {
      flex: 0 0 auto;
    }
  }
}
</style>
