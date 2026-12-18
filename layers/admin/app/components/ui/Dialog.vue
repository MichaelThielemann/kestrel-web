<script setup lang="ts">
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose } from 'reka-ui'
import UiIcon from './Icon.vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{ open: boolean; title: string; description?: string; size?: 'md' | 'lg' | 'xl' | 'screen'; nested?: boolean; persistent?: boolean }>()
const emit = defineEmits<{
  'update:open': [boolean]
  'openAutoFocus': [Event]
  'escapeKeyDown': [KeyboardEvent]
}>()
const { t } = useT()
const { target: portalTarget } = useAdminPortal()
provide(viewOnlyKey, ref(false))

const CLICK_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'file'])

function onInteractOutside(e: CustomEvent<{ originalEvent: Event }>) {
  const target = e.detail.originalEvent.target
  if (props.persistent || (target instanceof Element && target.closest('.ui-toasts'))) e.preventDefault()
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
  }
  finally {
    form.removeEventListener('submit', keepPage)
  }
}
</script>

<template>

  <DialogRoot :open="props.open" @update:open="emit('update:open', $event)">
    <DialogPortal :to="portalTarget">
      <DialogOverlay class="ui-dialog__overlay" :class="{ 'ui-dialog__overlay--nested': nested }" />
      <DialogContent
        class="ui-dialog__content"
        :class="[`ui-dialog__content--${size ?? 'md'}`, { 'ui-dialog__content--nested': nested }]"
        v-bind="description ? {} : { 'aria-describedby': undefined }"
        @keydown="onKeydown"
        @open-auto-focus="emit('openAutoFocus', $event)"
        @escape-key-down="emit('escapeKeyDown', $event)"
        @interact-outside="onInteractOutside"
      >
        <header class="ui-dialog__header">
          <DialogTitle class="ui-dialog__title">{{ title }}</DialogTitle>
          <DialogClose data-test="dialog-close" class="ui-dialog__close" :aria-label="t('common.close')"><UiIcon name="x" :size="16" /></DialogClose>
        </header>
        <DialogDescription v-if="description" class="ui-dialog__desc">{{ description }}</DialogDescription>
        <div class="ui-dialog__body"><slot /></div>
        <footer v-if="$slots.footer" class="ui-dialog__footer"><slot name="footer" /></footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style lang="scss" scoped>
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
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-lg);
  box-shadow: var(--k-shadow-popover);
  padding: var(--k-space-10);

  &:focus,
  &:focus-visible { outline: none; }
}
.ui-dialog__content--md { width: min(32rem, calc(100vw - 2rem)); }
.ui-dialog__content--lg { width: min(64rem, calc(100vw - 2rem)); }
.ui-dialog__content--xl { width: min(80rem, calc(100vw - 2rem)); }
.ui-dialog__content--screen {
  inset: var(--k-space-16);
  transform: none;
  width: auto;
  max-width: 1600px;
  max-height: none;
  margin-inline: auto;
}
.ui-dialog__header,
.ui-dialog__desc,
.ui-dialog__footer {
  flex: 0 0 auto;
}
.ui-dialog__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
.ui-dialog__content--screen > .ui-dialog__body {
  display: flex;
  flex-direction: column;
}
@media (max-width: 48rem) {
  .ui-dialog__content--screen { inset: var(--k-space-8); }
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
.ui-dialog__title {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--k-text-lg);
  line-height: var(--k-leading-lg);
  font-weight: var(--k-weight-bold);
  margin: 0;
}
.ui-dialog__desc {
  margin: 0 0 var(--k-space-8);
  color: var(--k-text-secondary);
}
.ui-dialog__close {
  background: none;
  border: 0;
  font-size: var(--k-text-xl);
  line-height: 1;
  cursor: pointer;
  color: var(--k-text-secondary);
  border-radius: var(--k-radius-sm);

  &:hover { background: var(--k-bg-subtle); color: var(--k-text); }
  &:focus-visible { outline: var(--k-focus-width) solid var(--k-focus-ring); outline-offset: calc(-1 * var(--k-focus-width)); }
}
.ui-dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--k-space-6);
  margin-top: var(--k-space-10);
}
</style>
