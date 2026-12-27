<script setup lang="ts">
import type { SourceOnlyBlock } from '../utils/block-source'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  locale: string
  blocks: SourceOnlyBlock[]
  canCopy: boolean
  locked?: boolean
}>()
const emit = defineEmits<{ copy: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiDisclosure class="blocks-source">
    <template #summary>
      {{ t('translationSource.blocksSummary', { locale: locale.toUpperCase() }) }}
      <span class="blocks-source__count">({{ blocks.length }})</span>
    </template>
    <ol class="blocks-source__list" :lang="locale">
      <li v-for="block in blocks" :key="block.id" class="blocks-source__item">
        <KestrelUiTooltip side="bottom" :disabled="!block.text" touch>
          <span class="blocks-source__row" :tabindex="block.text ? 0 : undefined">
            <KestrelUiIcon :name="block.icon" :size="16" class="blocks-source__icon" />
            <span class="blocks-source__name">{{ block.name }}</span>
            <span v-if="block.excerpt" class="blocks-source__excerpt">{{ block.excerpt }}</span>
          </span>
          <template #content
            ><span class="blocks-source__full">{{ block.text }}</span></template
          >
        </KestrelUiTooltip>
      </li>
    </ol>
    <KestrelUiButton
      v-if="canCopy"
      type="button"
      variant="secondary"
      size="sm"
      icon="copy"
      class="blocks-source__copy"
      :disabled="locked"
      :aria-label="t('translationSource.copyBlocksLabel', { locale: locale.toUpperCase() })"
      @click="emit('copy')"
      >{{ t('translationSource.copyBlocks') }}</KestrelUiButton
    >
  </KestrelUiDisclosure>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .blocks-source {
  margin-inline: var(--k-space-8) var(--k-space-2);

  &__count {
    font-weight: var(--k-weight-regular);
    color: var(--k-text-muted);
  }

  &__copy {
    align-self: flex-start;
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
    gap: var(--k-space-4);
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
