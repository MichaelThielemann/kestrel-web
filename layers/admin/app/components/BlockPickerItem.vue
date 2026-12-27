<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { computed, ref } from 'vue'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { BlockPickerView } from '../utils/block-picker-view'
import BlockPickerDetails from './BlockPickerDetails.vue'
import { useT } from '#kestrel-admin/composables/useT'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'

const props = defineProps<{
  type: SerializedBlock
  lang: string
  view: BlockPickerView
  iconSize: number
  disabled?: boolean
  favorite: boolean
}>()

const emit = defineEmits<{ pick: [string]; 'toggle-favorite': [string] }>()

const { t } = useT()
const isPhone = useIsPhone()

const label = computed(() => resolveLocalized(props.type.label, props.lang) ?? humanizeFieldName(props.type.name))
const description = computed(() => resolveLocalized(props.type.description, props.lang))

const detailsOpen = ref(false)
</script>

<template>
  <li class="block-picker-item">
    <KestrelUiButton
      variant="bare"
      class="block-picker-item__pick"
      :disabled="disabled"
      :aria-label="t('blocks.addOfType', { type: label })"
      @click="emit('pick', type.name)"
    >
      <img v-if="type.image" :src="type.image" alt="" loading="lazy" class="block-picker-item__img" />
      <span v-else class="block-picker-item__media"
        ><KestrelUiIcon :name="type.icon ?? 'layout-grid'" :size="iconSize" class="block-picker-item__icon"
      /></span>
      <span class="block-picker-item__text">
        <span class="block-picker-item__label">{{ label }}</span>
        <span v-if="view === 'list' && description" class="block-picker-item__meta">{{ description }}</span>
      </span>
    </KestrelUiButton>

    <KestrelUiButton
      variant="icon"
      class="block-picker-item__favorite"
      :aria-pressed="favorite"
      :aria-label="t(favorite ? 'blocks.pickerRemoveFavorite' : 'blocks.pickerAddFavorite')"
      @click.stop="emit('toggle-favorite', type.name)"
    >
      <KestrelUiIcon name="star" :size="16" />
    </KestrelUiButton>

    <KestrelUiPopover v-model:open="detailsOpen" :side="isPhone ? 'bottom' : 'right'" align="start">
      <template #trigger>
        <KestrelUiButton
          variant="icon"
          class="block-picker-item__info"
          :aria-label="t('blocks.pickerDetailsFor', { type: label })"
          @click.stop
        >
          <KestrelUiIcon name="info" :size="16" />
        </KestrelUiButton>
      </template>
      <BlockPickerDetails :type="type" :lang="lang" />
    </KestrelUiPopover>
  </li>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-picker-item {
    position: relative;
    display: flex;
    align-items: stretch;
  }
  .block-picker-item__pick {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--k-space-6);
    padding: var(--k-space-6);
    border: 1px solid transparent;
    border-radius: var(--k-radius-sm);
    background: transparent;
    color: var(--k-text);
    font: inherit;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    text-align: center;
    cursor: pointer;

    &:hover:not(:disabled) {
      background: var(--k-bg-subtle);
      border-color: var(--k-border);
    }
    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
    &:disabled {
      opacity: 0.5;
      cursor: default;
    }
  }
  .block-picker-item__favorite,
  .block-picker-item__info {
    position: absolute;
    top: var(--k-space-4);
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
    border: none;
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
    color: var(--k-text-muted);
    cursor: pointer;

    &:hover {
      color: var(--k-text);
    }
    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: 1px;
    }
  }
  .block-picker-item__favorite {
    right: 2rem;

    &[aria-pressed='true'] {
      color: var(--k-warning-text);
    }
    &[aria-pressed='true'] .ui-icon {
      fill: currentColor;
    }
  }
  .block-picker-item__info {
    right: var(--k-space-4);
  }
  @media (hover: hover) {
    .block-picker__grid--grid .block-picker-item__favorite,
    .block-picker__grid--grid .block-picker-item__info,
    .block-picker__grid--large .block-picker-item__favorite,
    .block-picker__grid--large .block-picker-item__info {
      opacity: 0;
    }
    .block-picker__grid--grid .block-picker-item:hover .block-picker-item__favorite,
    .block-picker__grid--grid .block-picker-item:hover .block-picker-item__info,
    .block-picker__grid--grid .block-picker-item__favorite:focus-visible,
    .block-picker__grid--grid .block-picker-item__info:focus-visible,
    .block-picker__grid--large .block-picker-item:hover .block-picker-item__favorite,
    .block-picker__grid--large .block-picker-item:hover .block-picker-item__info,
    .block-picker__grid--large .block-picker-item__favorite:focus-visible,
    .block-picker__grid--large .block-picker-item__info:focus-visible {
      opacity: 1;
    }
  }
  @media (hover: none) {
    .block-picker__grid--grid .block-picker-item__pick,
    .block-picker__grid--large .block-picker-item__pick {
      padding-block-start: calc(var(--k-h-target-min) + var(--k-space-8));
    }
  }
  .block-picker__grid--list .block-picker-item__pick {
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: var(--k-space-8);
    padding: var(--k-space-4) calc(var(--k-space-16) * 4) var(--k-space-4) var(--k-space-6);
    min-height: 2.5rem;
    text-align: left;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }
  .block-picker__grid--list .block-picker-item__favorite,
  .block-picker__grid--list .block-picker-item__info {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
  }
  .block-picker-item__media {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }
  .block-picker__grid--grid .block-picker-item__media {
    width: 100%;
    aspect-ratio: 16 / 10;
  }
  .block-picker__grid--large .block-picker-item__pick {
    justify-content: flex-end;
  }
  .block-picker__grid--large .block-picker-item__media {
    flex-grow: 1;
  }
  .block-picker-item__icon {
    flex-shrink: 0;
    color: var(--k-text-secondary);
  }
  .block-picker-item__img {
    width: 100%;
    aspect-ratio: 16 / 10;
    object-fit: cover;
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-sm);
  }
  .block-picker__grid--large .block-picker-item__img {
    aspect-ratio: auto;
    height: auto;
    object-fit: contain;
  }
  .block-picker__grid--list .block-picker-item__img {
    flex-shrink: 0;
    width: 4rem;
    aspect-ratio: auto;
    height: 2.5rem;
    object-fit: cover;
  }
  .block-picker-item__text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .block-picker__grid--list .block-picker-item__text {
    align-items: flex-start;
    text-align: left;
  }
  .block-picker-item__label {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .block-picker-item__meta {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
