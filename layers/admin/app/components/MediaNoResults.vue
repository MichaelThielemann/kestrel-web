<script setup lang="ts">
import { computed } from 'vue'
import type { MediaTypeFilter } from '../utils/library'
import type { MediaUsageFilter } from '../utils/media-use'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  usageFilter?: MediaUsageFilter
  usageUnknown?: boolean
  typeFilter: MediaTypeFilter
  query: string
  resettable: boolean
}>()
const emit = defineEmits<{ reset: [] }>()
const { t } = useT()

const reason = computed(() => {
  if (props.usageFilter === 'used') return t('media.usage.filterEmptyUsed')
  if (props.usageFilter === 'unused') return t('media.usage.filterEmptyUnused')
  if (props.typeFilter === 'image')
    return props.query ? t('media.typeSearchEmpty.image', { query: props.query }) : t('media.typeEmpty.image')
  if (props.typeFilter === 'video')
    return props.query ? t('media.typeSearchEmpty.video', { query: props.query }) : t('media.typeEmpty.video')
  if (props.typeFilter === 'other')
    return props.query ? t('media.typeSearchEmpty.other', { query: props.query }) : t('media.typeEmpty.other')
  return props.query ? t('media.searchEmpty', { query: props.query }) : null
})
const state = computed(() => {
  if (props.usageUnknown) return { icon: 'search' as const, title: t('media.usage.filterUnknown') }
  if (reason.value === null) return { icon: 'folder' as const, title: t('media.folderEmpty') }
  return { icon: 'search' as const, title: t('media.noMatch.title'), description: reason.value }
})
</script>

<template>
  <KestrelUiEmptyState class="media-library__empty" v-bind="state">
    <template v-if="resettable" #action>
      <KestrelUiButton size="sm" variant="secondary" icon="x" data-test="media-filter-reset" @click="emit('reset')">{{
        t('media.filterReset')
      }}</KestrelUiButton>
    </template>
  </KestrelUiEmptyState>
</template>
