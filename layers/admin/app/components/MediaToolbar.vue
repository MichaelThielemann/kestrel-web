<script setup lang="ts">
import { computed, ref } from 'vue'
import type { IconName } from '#kestrel-admin/utils/icons'
import { parseMediaTypeFilter, type MediaTypeFilter } from '../utils/library'
import { parseMediaUsageFilter, type MediaUsageFilter } from '../composables/useMediaUsage'
import { useT } from '#kestrel-admin/composables/useT'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'

type View = 'grid' | 'table'

const props = defineProps<{
  view: View
  search: string
  disabled?: boolean
  canUpload: boolean
  canCreateFolder: boolean
  typeFilter?: MediaTypeFilter
  accept?: MediaAccept
  resultCount?: number
  quietCount?: boolean
  searching?: boolean
  hideActions?: boolean
  sort?: string
  usageFilter?: MediaUsageFilter | null
  usagePageOnly?: boolean
  usageShown?: number
  usageChecking?: boolean
  usageUnavailable?: boolean
}>()
const emit = defineEmits<{
  'update:view': [View]
  'update:search': [string]
  'update:typeFilter': [MediaTypeFilter]
  'update:sort': [string]
  'update:usageFilter': [MediaUsageFilter]
  upload: [File[]]
  'new-folder': []
}>()

const { t } = useT()

const VIEW_OPTIONS = computed<{ label: string; value: string; icon: IconName }[]>(() => [
  { label: t('mediaToolbar.viewGrid'), value: 'grid', icon: 'layout-grid' },
  { label: t('mediaToolbar.viewTable'), value: 'table', icon: 'table' },
])

const TYPE_FILTER_OPTIONS = computed<{ label: string; value: MediaTypeFilter }[]>(() => (
  props.accept === 'image'
    ? [{ label: t('mediaToolbar.filterImages'), value: 'image' }]
    : [
        { label: t('mediaToolbar.filterAll'), value: 'all' },
        { label: t('mediaToolbar.filterImages'), value: 'image' },
        { label: t('mediaToolbar.filterVideos'), value: 'video' },
        { label: t('mediaToolbar.filterOther'), value: 'other' },
      ]
))

const typeFilterModel = computed<string | string[] | null>({
  get: () => props.typeFilter ?? 'all',
  set: (v) => { if (typeof v === 'string') emit('update:typeFilter', parseMediaTypeFilter(v)) },
})

const SORT_OPTIONS = computed(() => [
  { label: t('mediaToolbar.sortNewest'), value: '-createdAt' },
  { label: t('mediaToolbar.sortOldest'), value: 'createdAt' },
  { label: t('mediaToolbar.sortNameAsc'), value: 'filename' },
  { label: t('mediaToolbar.sortNameDesc'), value: '-filename' },
  { label: t('mediaToolbar.sortLargest'), value: '-size' },
  { label: t('mediaToolbar.sortSmallest'), value: 'size' },
])
const sortModel = computed<string | null>({
  get: () => props.sort ?? null,
  set: (v) => { if (v) emit('update:sort', v) },
})

const USAGE_OPTIONS = computed(() => [
  { label: t('media.usage.filterAll'), value: 'all' },
  { label: t('media.usage.filterUsed'), value: 'used' },
  { label: t('media.usage.filterUnused'), value: 'unused' },
])
const usageModel = computed<string | null>({
  get: () => props.usageFilter ?? 'all',
  set: (v) => emit('update:usageFilter', parseMediaUsageFilter(v)),
})

const COUNT_KEYS = {
  one: { all: 'mediaToolbar.resultCount', search: 'mediaToolbar.resultCountSearch' },
  many: { all: 'mediaToolbar.resultCountPlural', search: 'mediaToolbar.resultCountSearchPlural' },
} as const

const resultLabel = computed(() => {
  const n = props.resultCount
  if (n === undefined) return ''
  const count = props.usageShown !== undefined && props.usageFilter && props.usageFilter !== 'all'
    ? t(n === 1 ? 'mediaToolbar.resultCountFiltered' : 'mediaToolbar.resultCountFilteredPlural', { shown: props.usageShown, n })
    : t(COUNT_KEYS[n === 1 ? 'one' : 'many'][props.searching ? 'search' : 'all'], { n })
  return props.usageChecking ? `${count} · ${t('media.usage.loading')}` : count
})

function isView(value: string): value is View {
  return value === 'grid' || value === 'table'
}

const viewModel = computed<string | string[] | null>({
  get: () => props.view,
  set: (v) => { if (typeof v === 'string' && isView(v)) emit('update:view', v) },
})

const fileAccept = computed(() => mediaAcceptPatterns(props.accept)?.join(',') ?? undefined)

const fileInput = ref<{ open: () => void } | null>(null)
</script>

<template>
  <div class="media-toolbar">
    <div class="media-toolbar__search">
      <KestrelUiTextInput
        :model-value="search"
        type="search"
        :placeholder="t('mediaToolbar.searchPlaceholder')"
        :aria-label="t('mediaToolbar.searchAriaLabel')"
        @update:model-value="(v) => emit('update:search', v ?? '')"
      />
    </div>

    <div class="media-toolbar__filter" role="group" :aria-label="t('mediaToolbar.filterAriaLabel')">
      <KestrelUiButtonGroup v-model="typeFilterModel" :options="TYPE_FILTER_OPTIONS" :aria-label="t('mediaToolbar.filterAriaLabel')" />
      <span class="media-toolbar__count" :aria-live="quietCount ? 'off' : 'polite'" data-test="media-count">{{ resultLabel || '\u00a0' }}</span>
    </div>

    <div class="media-toolbar__actions">
      <span v-if="usageFilter != null" class="media-toolbar__usage">
        <KestrelUiSelect v-model="usageModel" slim :options="USAGE_OPTIONS" :disabled="usageUnavailable" :aria-label="t('media.usage.filterLabel')" :aria-describedby="usageUnavailable ? 'media-usage-failed' : usagePageOnly && usageFilter !== 'all' ? 'media-toolbar-usage-scope' : undefined" data-test="media-usage-filter" />
        <span v-if="usagePageOnly && usageFilter !== 'all'" id="media-toolbar-usage-scope" class="media-toolbar__hint">{{ t('media.usage.filterPageOnly') }}</span>
      </span>
      <span v-if="sort" class="media-toolbar__sort"><KestrelUiSelect v-model="sortModel" slim :options="SORT_OPTIONS" :aria-label="t('mediaToolbar.sortLabel')" data-test="media-sort" /></span>
      <KestrelUiButtonGroup v-model="viewModel" :options="VIEW_OPTIONS" :aria-label="t('mediaToolbar.viewAriaLabel')" />
      <template v-if="!hideActions && (canUpload || canCreateFolder)">
        <span class="media-toolbar__divider" aria-hidden="true"></span>
        <template v-if="canUpload">
          <KestrelUiFileInput ref="fileInput" multiple :accept="fileAccept" @select="(files) => emit('upload', files)" />
          <KestrelUiButton :disabled="disabled" @click="fileInput?.open()"><KestrelUiIcon name="upload" :size="16" /> {{ t('mediaToolbar.upload') }}</KestrelUiButton>
        </template>
        <KestrelUiButton v-if="canCreateFolder" :disabled="disabled" @click="emit('new-folder')"><KestrelUiIcon name="folder-plus" :size="16" /> {{ t('mediaToolbar.newFolder') }}</KestrelUiButton>
      </template>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.media-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-8);
  row-gap: var(--k-space-6);
  align-items: center;

  &__search {
    flex: 0 1 16rem;
    min-width: 8rem;
  }

  &__filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
    margin-inline-end: auto;

    > :deep(.ui-btngroup) {
      flex-shrink: 0;
    }
  }

  &__count {
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text-secondary);
    white-space: nowrap;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
  }

  &__usage {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
  }

  &__hint {
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);
  }

  &__usage :deep(.ui-select),
  &__sort :deep(.ui-select) {
    width: auto;
  }

  @media (max-width: 40rem) {
    &__count { flex-basis: 100%; }
  }

  &__divider {
    align-self: stretch;
    width: 1px;
    min-height: 1.5rem;
    background: var(--k-border);
    margin: 0 var(--k-space-4);
  }
}
</style>
