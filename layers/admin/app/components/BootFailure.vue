<script setup lang="ts">
import { useQuietDisclosure } from '#kestrel-admin/composables/useQuietDisclosure'
import { useT } from '#kestrel-admin/composables/useT'
import { fixOf, withFix, type DisplayText } from '../utils/display-text'

defineProps<{ error: DisplayText | null }>()

const { t } = useT()
const { quiet, onUse, onLeave } = useQuietDisclosure()
</script>

<template>
  <div class="admin-portal">
    <div class="boot-failure">
      <div
        class="boot-failure__panel"
        role="alert"
        :aria-live="quiet ? 'off' : undefined"
        @focusin="onUse"
        @click.capture="onUse"
        @focusout="onLeave"
      >
        <KestrelUiBrand />
        <h1 class="boot-failure__title">
          <KestrelUiIcon name="circle-x" class="boot-failure__icon" :size="20" />
          <span>{{ t('bootFailure.title') }}</span>
        </h1>
        <div v-if="error" class="boot-failure__message">
          <KestrelUiMessageLines :text="fixOf(error) === undefined ? withFix(error, t('bootFailure.hint')) : error" />
        </div>
        <KestrelUiFixLine v-else :fix="t('bootFailure.hint')" />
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
  }
}
</style>
