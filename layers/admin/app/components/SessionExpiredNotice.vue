<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  text: string
  boxed?: boolean
}>()

const { t } = useT()
</script>

<template>
  <p class="session-notice" :class="{ 'session-notice--boxed': boxed }" role="alert">
    <KestrelUiIcon name="triangle-alert" :size="16" />
    <span class="session-notice__body">
      <span>{{ text }}</span>
      <a href="/admin/login" target="_blank" rel="noopener">{{ t('session.signInNewTab') }}</a>
    </span>
  </p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .session-notice {
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-6);
    margin: 0;
    color: var(--k-danger-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &--boxed {
      padding: var(--k-space-8) var(--k-space-10);
      border: 1px solid var(--k-danger);
      border-radius: var(--k-radius-sm);
    }

    .ui-icon {
      flex-shrink: 0;
      margin-top: 2px;
    }

    &__body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-4);
    }

    a {
      color: inherit;
      font-weight: var(--k-weight-medium);
      text-decoration: underline;

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }
  }
}
</style>
