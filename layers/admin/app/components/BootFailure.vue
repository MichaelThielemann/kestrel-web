<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ error: string | null }>()

const { t } = useT()
</script>

<template>
  <div class="admin-portal">
    <div class="boot-failure">
      <div class="boot-failure__panel" role="alert">
        <KestrelUiBrand />
        <h1 class="boot-failure__title">
          <KestrelUiIcon name="triangle-alert" class="boot-failure__icon" :size="20" />
          <span>{{ t('bootFailure.title') }}</span>
        </h1>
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
    padding: var(--k-space-24) var(--k-space-16);
    background: var(--k-bg-canvas);

    &__panel {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-12);
      width: 100%;
      max-width: 512px;
      padding: var(--k-space-24);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-lg);
      background: var(--k-bg-surface);
    }

    &__title {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__icon {
      color: var(--k-danger);
    }

    &__message {
      color: var(--k-text);
      white-space: pre-wrap;
    }

    &__hint {
      color: var(--k-text-secondary);
    }
  }
}
</style>
