<script setup lang="ts">
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ heading: string; generic?: boolean; untitled?: boolean; listPath: string; plural: string; note?: string; borrowedFrom?: string; focusable?: boolean; fit?: boolean }>()

const { t } = useT()
const titleEl = ref<HTMLElement | null>(null)
const clipped = useTruncated(titleEl, () => props.heading)

defineExpose({ element: titleEl })
</script>

<template>
  <div class="record-title" :class="{ 'record-title--fit': fit }">
    <NuxtLink :to="listPath" class="record-title__back">
      <KestrelUiIcon name="arrow-left" :size="16" />
      <span class="record-title__back-text">{{ t('editor.back', { collection: plural }) }}</span>
    </NuxtLink>
    <span class="record-title__sep" aria-hidden="true">/</span>
    <div class="record-title__text">
      <KestrelUiTooltip side="bottom" :disabled="!clipped">
        <h1
          ref="titleEl"
          class="record-title__heading"
          :class="{ 'record-title__heading--generic': generic, 'record-title__heading--untitled': untitled }"
          :tabindex="clipped ? 0 : focusable ? -1 : undefined"
        >{{ heading }}</h1>
        <template #content>{{ heading }}</template>
      </KestrelUiTooltip>
      <KestrelTitleLocale v-if="borrowedFrom" :locale="borrowedFrom" translated />
      <p v-if="note" class="record-title__note"><KestrelUiClipped class="record-title__note-text" :text="note" /></p>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-title {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);
    min-width: 6rem;
    flex: 0 1 auto;

    &__text {
      display: contents;
    }

    &__back {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
      flex: 0 0 auto;
      min-width: var(--k-h-target-min);
      min-height: var(--k-h-target-min);
      border-radius: var(--k-radius-sm);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      color: var(--k-text-secondary);
      text-decoration: none;

      @include mixins.hover {
        color: var(--k-text);
      }
    }

    &__sep {
      color: var(--k-text-muted);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__heading {
      @include mixins.focus-ring;
      margin: 0;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);

      &--generic {
        color: var(--k-text-secondary);
      }
      &--untitled {
        color: var(--k-text-muted);
      }
    }

    &__note {
      margin: 0;
      flex: 0 1 auto;
      min-width: 0;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);
    }

    &__note-text {
      display: block;
    }

    &--fit {
      flex: 1 1 auto;
      min-width: min-content;

      .record-title__text {
        display: flex;
        flex: 1 1 0;
        align-items: center;
        min-width: 12ch;
        contain: inline-size;
      }

      .record-title__note {
        container-type: inline-size;
        flex: 1 1 0;
      }

      .record-title__note-text {
        padding-inline-start: var(--k-space-6);

        @container (max-width: 12ch) {
          @include mixins.sr-only;
        }
      }
    }

    @media (max-width: 40rem) {
      &__back-text,
      &__sep {
        @include mixins.sr-only;
      }
    }
  }

  .admin-bar__head:has(> .admin-bar__context) .record-title__heading {
    align-self: baseline;
    line-height: var(--k-h-target-min);
  }

  .admin-bar[data-short-back] {
    .record-title__back-text,
    .record-title__sep {
      @include mixins.sr-only;
    }
  }
}
</style>
