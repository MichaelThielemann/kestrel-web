<script setup lang="ts">
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })
const { t } = useT()
const capabilities = useCapabilities()
const route = useRoute()
const available = computed(() => capabilities.has('listMedia'))
const showTrash = computed(() => route.query.trash === '1' && capabilities.has('listMediaTrash'))
useAdminTitle(() => (showTrash.value ? `${t('media.trash.title')} · ${t('media.title')}` : t('media.title')))
</script>

<template>
  <section class="media-page">
    <template v-if="!available">
      <KestrelAdminBar :title="t('media.title')" />
      <p class="media-page__missing">{{ t('capability.unavailable') }}</p>
    </template>
    <KestrelMediaTrash v-else-if="showTrash" />
    <KestrelMediaLibrary v-else :title="t('media.title')" />
  </section>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .media-page {
    @include mixins.page-frame;

    > .media-library,
    > .media-trash {
      padding: 0 var(--k-space-12) var(--k-space-12);

      > .admin-bar {
        margin-inline: calc(-1 * var(--k-space-12));
      }
    }

    > .media-library .media-library__items {
      margin-inline: calc(-1 * (var(--k-focus-width) + var(--k-space-4) + 2 * var(--k-line-strong)));
    }

    &__missing {
      padding: var(--k-space-12);
      color: var(--k-text-secondary);
    }
  }
}
</style>
