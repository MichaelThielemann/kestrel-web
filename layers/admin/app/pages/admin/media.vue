<script setup lang="ts">
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })
const { t } = useT()
const capabilities = useCapabilities()
const route = useRoute()
const available = computed(() => capabilities.has('listMedia'))
const showTrash = computed(() => route.query.trash === '1' && capabilities.has('listMediaTrash'))
</script>

<template>
  <section class="media-page">
    <h1 class="media-page__title">{{ t('media.title') }}</h1>
    <p v-if="!available" class="media-page__missing">{{ t('capability.unavailable') }}</p>
    <KestrelMediaTrash v-else-if="showTrash" />
    <KestrelMediaLibrary v-else />
  </section>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .media-page {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    min-height: 0;
    overflow: hidden;
    @include mixins.focus-room;

    &__title {
      flex: 0 0 auto;
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);
    }

    &__missing {
      color: var(--k-text-secondary);
    }
  }
}
</style>
