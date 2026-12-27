<script setup lang="ts">
import type { MediaTrashItem } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ item: MediaTrashItem; now: number; inUse: boolean; label: string; date: string; inline?: boolean }>()
const { t } = useT()
</script>

<template>
  <span v-if="inUse && item.deleteStarted">{{ t('media.trash.deleteBegun') }}</span>
  <span v-else-if="item.deleteStarted || item.expiresAt <= now">{{ t('media.trash.expiresNext') }}</span>
  <template v-else-if="inline">
    <time :datetime="new Date(item.expiresAt).toISOString()">{{ label }}</time>
    {{ ' ' }}<span class="media-trash-expiry--date">({{ date }})</span>
  </template>
  <KestrelUiTooltip v-else touch>
    <time :datetime="new Date(item.expiresAt).toISOString()" class="media-trash-expiry--tip" tabindex="0">{{ label }}</time>
    <template #content>{{ date }}</template>
  </KestrelUiTooltip>
  <span v-if="inUse && !item.deleteStarted" class="media-trash-expiry--used">{{ t('media.trash.inUse') }}</span>
</template>

<style lang="scss" scoped>
time,
.media-trash-expiry--date {
  white-space: nowrap;
}
.media-trash-expiry--used {
  display: block;
}
.media-trash-expiry--tip {
  text-decoration: underline dotted;
  text-underline-offset: var(--k-space-4);
}
</style>
