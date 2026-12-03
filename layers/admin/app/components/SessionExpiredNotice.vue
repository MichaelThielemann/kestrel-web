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
    gap: var(--space-2);
    margin: 0;
    color: var(--color-danger);
    font-size: var(--text-sm);

    &--boxed {
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--color-danger);
      border-radius: var(--radius-sm);
    }

    .ui-icon {
      flex-shrink: 0;
      margin-top: 2px;
    }

    &__body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-1);
    }

    a {
      color: inherit;
      font-weight: var(--weight-medium);
      text-decoration: underline;

      &:focus-visible {
        outline: 2px solid var(--color-focus);
        outline-offset: 2px;
      }
    }
  }
}
</style>
