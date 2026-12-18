<script setup lang="ts">
import type { MediaTrashItem } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ item: MediaTrashItem; now: number; inUse: boolean; label: string; title: string }>()
const { t } = useT()
</script>

<template>
  <span v-if="inUse" class="media-trash-expiry--kept">{{ t('media.trash.keptInUse') }}</span>
  <span v-else-if="item.expiresAt <= now">{{ t('media.trash.expiresNext') }}</span>
  <time v-else :datetime="new Date(item.expiresAt).toISOString()" :title="title">{{ label }}</time>
</template>

<style lang="scss" scoped>
.media-trash-expiry--kept { color: var(--k-text-secondary); }
</style>
