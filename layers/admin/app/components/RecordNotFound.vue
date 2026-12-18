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
    <KestrelUiEmptyState
      class="record-missing__body"
      icon="search"
      :title="unknownCollection ? t('editor.notFoundCollection') : t('editor.notFoundBody')"
    >
      <template #action>
        <KestrelUiButton :to="backPath" variant="secondary" icon="arrow-left">{{ unknownCollection ? t('editor.notFoundBackDashboard') : t('editor.notFoundBack', { list: backLabel }) }}</KestrelUiButton>
      </template>
    </KestrelUiEmptyState>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .record-missing {
    display: flex;
    flex-direction: column;

    &__body {
      padding-block: var(--k-space-24);
    }
  }
}
</style>
