<script setup lang="ts">
import { useAdminSearch, useSearchKey } from '#kestrel-admin/composables/useAdminSearch'
import { useT } from '#kestrel-admin/composables/useT'
import AdminRailTip from './AdminRailTip.vue'

defineProps<{ rail?: boolean }>()
const { t } = useT()
const { open, show } = useAdminSearch()
const { keys, shortcut } = useSearchKey()
</script>

<template>
  <AdminRailTip v-if="rail" :label="`${t('search.label')} ${keys}`">
    <KestrelUiButton
      variant="bare"
      class="rail__item admin-search-trigger"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-keyshortcuts="shortcut"
      data-test="admin-search-trigger"
      @click="show"
    >
      <KestrelUiIcon name="search" class="rail__icon" :size="20" />
      <span class="rail__label">{{ t('search.label') }}</span>{{ ' ' }}
      <span class="rail__label admin-search-trigger__keys"
        ><KestrelUiKbd>{{ keys }}</KestrelUiKbd></span
      >
    </KestrelUiButton>
    <template #label
      >{{ t('search.label') }} <KestrelUiKbd>{{ keys }}</KestrelUiKbd></template
    >
  </AdminRailTip>
  <KestrelUiTooltip v-else side="bottom">
    <KestrelUiButton
      variant="icon"
      size="md"
      icon="search"
      class="admin-search-trigger"
      :aria-label="`${t('search.label')} ${keys}`"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-keyshortcuts="shortcut"
      data-test="admin-search-trigger"
      @click="show"
    />
    <template #content
      >{{ t('search.label') }} <KestrelUiKbd>{{ keys }}</KestrelUiKbd></template
    >
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-search-trigger {
    flex: none;

    &__keys {
      display: flex;
      flex: none;
      align-items: center;
      overflow: visible;
      color: var(--k-text-muted);
    }
  }

  .rail__item.admin-search-trigger {
    flex: 0 0 auto;

    .rail__label {
      flex-shrink: 0;
    }

    .admin-search-trigger__keys {
      flex-grow: 0;
    }
  }
}
</style>
