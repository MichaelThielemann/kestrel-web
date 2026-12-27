<script setup lang="ts">
import { computed } from 'vue'
import { useQuietDisclosure } from '#kestrel-admin/composables/useQuietDisclosure'
import { noticeIcon, type NoticeTone } from '../../utils/notice-icon'

const props = withDefaults(
  defineProps<{
    variant?: NoticeTone
    live?: 'auto' | 'off'
    band?: boolean
    dismissible?: boolean
  }>(),
  { variant: 'info', live: 'auto', band: false, dismissible: false },
)
const emit = defineEmits<{ dismiss: [] }>()

const { quiet, onUse, onLeave } = useQuietDisclosure()

const role = computed(() => {
  if (props.live === 'off') return 'note'
  return props.variant === 'error' || props.variant === 'warning' ? 'alert' : 'status'
})
</script>

<template>
  <div
    class="ui-alert"
    :class="[`ui-alert--${variant}`, { 'ui-alert--band': band }]"
    :role="role"
    :aria-live="quiet ? 'off' : undefined"
    @focusin="onUse"
    @click.capture="onUse"
    @focusout="onLeave"
  >
    <KestrelUiIcon :name="noticeIcon[variant]" :size="16" class="ui-alert__icon" />
    <div class="ui-alert__content">
      <p v-if="$slots.title?.()?.[0]" class="ui-alert__title"><slot name="title" /></p>
      <div class="ui-alert__body"><slot /></div>
      <div v-if="$slots.actions" class="ui-alert__actions"><slot name="actions" /></div>
    </div>
    <KestrelUiDismissButton v-if="dismissible" class="ui-alert__dismiss" @dismiss="emit('dismiss')" />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-alert {
    --_tone: var(--k-info);
    --_tint: var(--k-info-tint);
    --_text: var(--k-info-text);
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-8);
    padding: var(--k-space-8) var(--k-space-10);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--_tint);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__icon {
      margin-top: var(--k-space-2);
      color: var(--_tone);
    }

    &__content {
      flex: 1 1 auto;
      min-width: 0;
    }

    &__dismiss {
      flex: 0 0 auto;
      margin-block: calc(var(--k-space-4) * -1);
      margin-inline-end: calc(var(--k-space-4) * -1);
    }

    &__title {
      margin-bottom: var(--k-space-4);
      color: var(--_text);
      font-weight: var(--k-weight-semibold);
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-6);
      margin-block-start: var(--k-space-6);
    }

    &--band {
      padding-inline: var(--k-space-12);
      border-width: 0;
      border-block-end: var(--k-line) solid var(--k-border);
      border-radius: 0;
    }

    &--success {
      --_tone: var(--k-success);
      --_tint: var(--k-success-tint);
      --_text: var(--k-success-text);
    }
    &--warning {
      --_tone: var(--k-warning-icon);
      --_tint: var(--k-warning-tint);
      --_text: var(--k-warning-text);
    }
    &--error {
      --_tone: var(--k-danger);
      --_tint: var(--k-danger-tint);
      --_text: var(--k-danger-text);
    }
  }
}
</style>
