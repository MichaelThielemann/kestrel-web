<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  backPath: string
  backLabel?: string
  unknownCollection?: boolean
}>()

const { t } = useT()
</script>

<template>
  <div class="record-missing">
    <KestrelAdminBar :title="unknownCollection ? t('editor.notFoundCollectionTitle') : t('editor.notFound')" />
    <div class="record-missing__body">
      <p>{{ unknownCollection ? t('editor.notFoundCollection') : t('editor.notFoundBody') }}</p>
      <NuxtLink :to="backPath" class="record-missing__back">
        <KestrelUiIcon name="arrow-left" :size="14" />{{ unknownCollection ? t('editor.notFoundBackDashboard') : t('editor.notFoundBack', { list: backLabel }) }}
      </NuxtLink>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-missing {
    display: flex;
    flex-direction: column;

    &__body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-8);
      padding: var(--k-space-16) var(--k-space-12);
      color: var(--k-text-secondary);
    }

    &__back {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-6);
      min-block-size: var(--k-h-target-min);
      color: var(--k-accent);
      font-weight: var(--k-weight-semibold);
      text-decoration: underline;
      text-underline-offset: 2px;
      border-radius: var(--k-radius-sm);

      @include mixins.hover {
        color: var(--k-accent-hover);
      }

      @include mixins.focus-ring;
    }
  }
}
</style>
