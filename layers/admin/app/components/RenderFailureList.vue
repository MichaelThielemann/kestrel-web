<script setup lang="ts">
import { noticeIcon } from '../utils/notice-icon'
import type { RenderFailureView } from '../utils/render-failure'

defineProps<{ failure: RenderFailureView }>()
const emit = defineEmits<{ jump: [id: string] }>()
</script>

<template>
  <div class="render-failure">
    <KestrelUiRowList v-if="failure.rows.length" class="render-failure__list">
      <li v-for="row in failure.rows" :key="row.key" class="render-failure__row" :class="{ 'render-failure__row--jump': row.id }">
        <KestrelUiIcon :name="noticeIcon.error" :size="14" class="render-failure__icon" />
        <div class="render-failure__text">
          <KestrelUiButton v-if="row.id" variant="bare" class="render-failure__jump" @click="emit('jump', row.id)">{{ row.name }}</KestrelUiButton>
          <strong v-else-if="row.name" class="render-failure__name">{{ row.name }}</strong>
          <span class="render-failure__cause">{{ row.cause }}</span>
          <KestrelUiFixLine v-if="row.fix" :fix="row.fix" />
        </div>
      </li>
    </KestrelUiRowList>
    <p v-if="failure.more" class="render-failure__more">{{ failure.more }}</p>
    <p v-if="failure.where" class="render-failure__where">{{ failure.where }}</p>
    <KestrelUiFixLine v-if="failure.fix" :fix="failure.fix" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .render-failure {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);

    &__list {
      max-block-size: min(21.5rem, 45vh);
      margin: 0 calc(-1 * var(--k-space-4));
      padding-inline: var(--k-space-4);
      overflow-y: auto;
      @include mixins.scroll-shadow;
    }

    &__row {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      padding-block: var(--k-space-6);
    }

    &__icon {
      flex: none;
      margin-block-start: var(--k-space-2);
      color: var(--k-danger-text);
    }

    &__row--jump > .render-failure__icon {
      margin-block-start: calc((var(--k-h-target-min) - 14px) / 2);
    }

    &__text {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-inline-size: 0;
    }

    &__name,
    &__jump {
      font-weight: var(--k-weight-medium);
    }

    &__jump {
      min-block-size: var(--k-h-target-min);
      color: var(--k-text);
      text-align: start;
      text-decoration: underline;
      border-radius: var(--k-radius-sm);

      @include mixins.hover {
        text-decoration-thickness: 2px;
      }

      &:focus-visible {
        outline-offset: 0;
      }
    }

    &__more,
    &__where {
      margin: 0;
    }

    &__more {
      font-weight: var(--k-weight-medium);
    }

    &__cause {
      color: var(--k-danger-text);
    }
  }
}
</style>
