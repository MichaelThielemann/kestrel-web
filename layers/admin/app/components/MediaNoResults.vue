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
  <KestrelUiEmptyState class="media-library__empty" :title="message">
    <template v-if="resettable" #action>
      <KestrelUiButton size="sm" variant="secondary" icon="x" data-test="media-filter-reset" @click="emit('reset')">{{ t('media.filterReset') }}</KestrelUiButton>
    </template>
  </KestrelUiEmptyState>
</template>
