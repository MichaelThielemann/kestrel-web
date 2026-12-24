<script setup lang="ts">
import type { MediaTrashItem } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ item: MediaTrashItem; now: number; inUse: boolean; label: string; date: string; inline?: boolean }>()
const { t } = useT()
</script>

<template>
  <span v-if="inUse && item.deleteStarted">{{ t('media.trash.deleteBegun') }}</span>
  <span v-else-if="inUse" class="media-trash-expiry--kept">{{ t('media.trash.keptInUse') }}</span>
  <span v-else-if="item.deleteStarted || item.expiresAt <= now">{{ t('media.trash.expiresNext') }}</span>
  <template v-else-if="inline">
    <time :datetime="new Date(item.expiresAt).toISOString()">{{ label }}</time>
    <span class="media-trash-expiry--date"> ({{ date }})</span>
  </template>
  <KestrelUiTooltip v-else touch>
    <time :datetime="new Date(item.expiresAt).toISOString()" class="media-trash-expiry--tip" tabindex="0">{{ label }}</time>
    <template #content>{{ date }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss" scoped>
.media-trash-expiry--kept,
.media-trash-expiry--date { color: var(--k-text-secondary); }
.media-trash-expiry--tip {
  text-decoration: underline dotted;
  text-underline-offset: var(--k-space-4);
}
</style>
