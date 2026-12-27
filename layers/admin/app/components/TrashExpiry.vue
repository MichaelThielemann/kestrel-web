<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  expiresAt: number
  now: number
  begun?: boolean
  inUse: boolean
  label: string
  date: string
  inline?: boolean
}>()
const { t } = useT()
</script>

<template>
  <span v-if="inUse && begun">{{ t('media.trash.deleteBegun') }}</span>
  <span v-else-if="begun || expiresAt <= now">{{ t('trash.expiresNext') }}</span>
  <template v-else-if="inline">
    <time :datetime="new Date(expiresAt).toISOString()">{{ label }}</time>
    {{ ' ' }}<span class="trash-expiry--date">({{ date }})</span>
  </template>
  <KestrelUiTooltip v-else touch>
    <time :datetime="new Date(expiresAt).toISOString()" class="trash-expiry--tip" tabindex="0">{{ label }}</time>
    <template #content>{{ date }}</template>
  </KestrelUiTooltip>
  <span v-if="inUse && !begun" class="trash-expiry--used">{{ t('media.trash.inUse') }}</span>
</template>

<style lang="scss" scoped>
time,
.trash-expiry--date {
  white-space: nowrap;
}
.trash-expiry--used {
  display: block;
}
.trash-expiry--tip {
  text-decoration: underline dotted;
  text-underline-offset: var(--k-space-4);
}
</style>
