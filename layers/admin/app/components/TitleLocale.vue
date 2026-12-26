<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ locale?: string; translated: boolean }>()
const { t } = useT()
</script>

<template>
  <KestrelUiTooltip v-if="locale" touch>
    <KestrelUiBadge variant="outline" class="title-locale" tabindex="0">{{ locale.toUpperCase() }}</KestrelUiBadge>
    <template #content>{{ t(translated ? 'list.emptyTitle' : 'list.missingTranslation') }}</template>
  </KestrelUiTooltip>
  <span v-else-if="!translated" class="title-locale__missing">{{ t('list.noTranslation') }}</span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .title-locale {
    flex: 0 0 auto;
    margin-inline-start: var(--k-space-6);

    &__missing {
      display: block;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }
  }
}
</style>
