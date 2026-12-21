<script setup lang="ts">
import type { SourceOnlyBlock } from '../utils/block-source'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  locale: string
  blocks: SourceOnlyBlock[]
  canCopy: boolean
}>()
const emit = defineEmits<{ copy: [] }>()
const { t } = useT()
</script>

<template>
  <details class="blocks-source">
    <summary class="blocks-source__toggle">
      <span class="blocks-source__chevron-box" aria-hidden="true"><KestrelUiIcon name="chevron-right" :size="14" class="blocks-source__chevron" /></span>
      <span class="blocks-source__label">{{ t('translationSource.blocksSummary', { locale: locale.toUpperCase() }) }}</span>
      <KestrelUiBadge variant="muted">{{ blocks.length }}</KestrelUiBadge>
    </summary>
    <div class="blocks-source__body">
      <ol class="blocks-source__list" :lang="locale">
        <li v-for="block in blocks" :key="block.id" class="blocks-source__item">
          <KestrelUiTooltip side="bottom" :disabled="!block.text" touch>
            <span class="blocks-source__row" :tabindex="block.text ? 0 : undefined">
              <KestrelUiIcon :name="block.icon" :size="16" class="blocks-source__icon" />
              <span class="blocks-source__name">{{ block.name }}</span>
              <span v-if="block.excerpt" class="blocks-source__excerpt">{{ block.excerpt }}</span>
            </span>
            <template #content><span class="blocks-source__full">{{ block.text }}</span></template>
          </KestrelUiTooltip>
        </li>
      </ol>
      <KestrelUiButton v-if="canCopy" type="button" variant="secondary" size="sm" icon="copy" wrap @click="emit('copy')">{{ t('translationSource.copyBlocks') }}</KestrelUiButton>
    </div>
  </details>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .blocks-source {
  min-inline-size: 0;

  &__toggle {
    @include mixins.focus-ring;
    display: flex;
    align-items: center;
    gap: var(--k-space-2);
    min-block-size: var(--k-h-target-min);
    padding-inline-start: var(--k-line);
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

  &__chevron-box {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    inline-size: 20px;
  }

  &__label {
    padding-inline: var(--k-space-6) var(--k-space-2);
  }

  &__chevron {
    flex: 0 0 auto;
    transition: transform var(--k-duration) var(--k-ease);

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  &[open] {
    .blocks-source__chevron {
      transform: rotate(90deg);
    }
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    margin: 0 var(--k-space-4) var(--k-space-4);
    padding: var(--k-space-6);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-subtle);

    > .ui-button {
      align-self: flex-start;
    }
  }

  &__list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__item {
    min-inline-size: 0;
  }

  &__row {
    @include mixins.focus-ring;
    display: flex;
    align-items: center;
    gap: var(--k-space-6);
    min-block-size: var(--k-h-row);
    min-inline-size: 0;
    padding-inline: var(--k-space-2);
    border-radius: var(--k-radius-md);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }

  &__icon {
    flex: 0 0 auto;
    color: var(--k-text-secondary);
  }

  &__name {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--k-weight-medium);
    color: var(--k-text);
  }

  &__excerpt {
    flex: 1 1 0;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--k-text-secondary);
  }

  &__full {
    display: block;
    max-inline-size: 28rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}
</style>
