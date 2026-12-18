<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ error: string | null }>()

const { t } = useT()
</script>

<template>
  <div class="admin-portal">
    <div class="boot-failure">
      <div class="boot-failure__panel" role="alert">
        <h1 class="boot-failure__title">{{ t('bootFailure.title') }}</h1>
        <p class="boot-failure__message">{{ error }}</p>
        <p class="boot-failure__hint">{{ t('bootFailure.hint') }}</p>
      </div>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .boot-failure {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100svh;
    padding: var(--k-space-16);
    background: var(--k-bg-canvas);

    &__panel {
      max-width: 32rem;
      padding: var(--k-space-16);
      border: 1px solid var(--k-border);
      border-inline-start-width: 4px;
      border-inline-start-color: var(--k-danger);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);
    }

    &__title {
      margin-bottom: var(--k-space-8);
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__message {
      margin-bottom: var(--k-space-8);
      color: var(--k-text);
      white-space: pre-wrap;
    }

    &__hint {
      color: var(--k-text-secondary);
    }
  }
}
</style>
