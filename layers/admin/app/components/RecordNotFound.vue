<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  backPath: string
  backLabel?: string
  unknownCollection?: boolean
  unavailable?: boolean
}>()

const { t } = useT()
const barTitle = computed(() => {
  if (props.unavailable) return props.backLabel ?? ''
  return props.unknownCollection ? t('editor.notFoundCollectionTitle') : t('editor.notFound')
})
const message = computed(() => {
  if (props.unavailable) return t('capability.unavailable')
  return props.unknownCollection ? t('editor.notFoundCollection') : t('editor.notFoundBody')
})
</script>

<template>
  <div class="record-missing">
    <KestrelAdminBar :title="barTitle" />
    <KestrelUiEmptyState class="record-missing__body" :icon="unavailable ? 'lock' : 'search'" :title="message">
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
      margin: var(--k-space-16);
      padding-block: var(--k-space-24);
    }
  }
}
</style>
