<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  name: string
  locale: string
  text: string
  canCopy: boolean
  empty?: boolean
  same?: boolean
}>()
const emit = defineEmits<{ copy: [] }>()
const { t } = useT()
</script>

<template>
  <details class="field-source">
    <summary class="field-source__toggle">
      <KestrelUiIcon name="chevron-right" :size="14" class="field-source__chevron" />
      {{ t('translationSource.summary', { locale: locale.toUpperCase() }) }}
    </summary>
    <div class="field-source__body">
      <p v-if="empty" class="field-source__empty">{{ t('translationSource.empty', { locale: locale.toUpperCase() }) }}</p>
      <template v-else>
        <p class="field-source__text" :lang="locale" tabindex="0" role="region" :aria-label="t('translationSource.region', { field: name, locale: locale.toUpperCase() })">{{ text }}</p>
        <KestrelUiDisabledHint v-if="canCopy" :reason="same ? t('translationSource.same') : undefined" class="field-source__copy">
          <KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="copy"
            wrap
            :disabled="same"
            @click="emit('copy')"
          >{{ t('translationSource.copy', { field: name.replaceAll('-', '\u2011') }) }}</KestrelUiButton>
        </KestrelUiDisabledHint>
      </template>
    </div>
  </details>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} .field-source {
  margin-block-start: var(--k-space-4);
  min-inline-size: 0;

  &__toggle {
    @include mixins.focus-ring;
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    min-block-size: var(--k-h-target-min);
    list-style: none;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }

    @include mixins.hover {
      color: var(--k-text);
    }
  }

  &__chevron {
    flex: 0 0 auto;
    transition: transform var(--k-duration) var(--k-ease);

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  &[open] {
    .field-source__chevron {
      transform: rotate(90deg);
    }
  }

  &__body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--k-space-6);
    padding: var(--k-space-6) var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-subtle);
  }

  &__copy {
    align-self: flex-start;
  }

  &__empty {
    margin: 0;
    color: var(--k-text-secondary);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }

  &__text {
    @include mixins.focus-ring;
    margin: 0;
    max-block-size: 16rem;
    overflow-y: auto;
    inline-size: 100%;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }
}
</style>
