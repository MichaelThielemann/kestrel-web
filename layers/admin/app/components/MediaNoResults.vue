<script setup lang="ts">
import { computed } from 'vue'
import type { MediaTypeFilter } from '../utils/library'
import type { MediaUsageFilter } from '../composables/useMediaUsage'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ usageFilter?: MediaUsageFilter; usageUnknown?: boolean; typeFilter: MediaTypeFilter; searching: boolean; resettable: boolean }>()
const emit = defineEmits<{ reset: [] }>()
const { t } = useT()

const message = computed(() => {
  if (props.usageUnknown) return t('media.usage.filterUnknown')
  if (props.usageFilter === 'used') return t('media.usage.filterEmptyUsed')
  if (props.usageFilter === 'unused') return t('media.usage.filterEmptyUnused')
  if (props.typeFilter === 'image') return props.searching ? t('media.typeSearchEmpty.image') : t('media.typeEmpty.image')
  if (props.typeFilter === 'video') return props.searching ? t('media.typeSearchEmpty.video') : t('media.typeEmpty.video')
  if (props.typeFilter === 'other') return props.searching ? t('media.typeSearchEmpty.other') : t('media.typeEmpty.other')
  return props.searching ? t('media.searchEmpty') : t('media.folderEmpty')
})
</script>

<template>
  <div class="media-library__empty">
    <p>{{ message }}</p>
    <KestrelUiButton v-if="resettable" size="sm" variant="secondary" icon="x" data-test="media-filter-reset" @click="emit('reset')">{{ t('media.filterReset') }}</KestrelUiButton>
  </div>
</template>

<style lang="scss" scoped>
.media-library__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--k-space-8);
  padding: calc(var(--k-space-16) * 2) 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  text-align: center;
}
p { margin: 0; }
</style>
