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
  rootTotal?: number | null
  quietCount?: boolean
  loading?: boolean
  searching?: boolean
  namesOnly?: boolean
  hideActions?: boolean
  sort?: string
  usageFilter?: MediaUsageFilter | null
  usagePageOnly?: boolean
  usageShown?: number
  usageListed?: number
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
  if (n === undefined) return props.loading ? t('mediaToolbar.loading') : ''
  if (props.usageShown !== undefined && props.usageFilter && props.usageFilter !== 'all') {
    const listed = props.usagePageOnly ? props.usageListed ?? n : n
    const key = props.usagePageOnly ? 'mediaToolbar.resultCountFilteredPage' : 'mediaToolbar.resultCountFiltered'
    return t(listed === 1 ? key : `${key}Plural`, { shown: props.usageShown, n: listed })
  }
  if (props.rootTotal != null && props.rootTotal >= n && (props.typeFilter ?? 'all') === 'all' && !props.searching) return t(n === 1 ? 'mediaToolbar.resultCountRoot' : 'mediaToolbar.resultCountRootPlural', { n, total: props.rootTotal })
  return t(COUNT_KEYS[n === 1 ? 'one' : 'many'][props.searching ? 'search' : 'all'], { n })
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
    <div class="media-toolbar__row">
      <div class="media-toolbar__filter" role="group" :aria-label="t('mediaToolbar.filterAriaLabel')">
        <KestrelUiButtonGroup v-model="typeFilterModel" :disabled="disabled" :options="TYPE_FILTER_OPTIONS" :aria-label="t('mediaToolbar.filterAriaLabel')" />
      </div>

      <div class="media-toolbar__search">
        <KestrelUiTextInput
          :model-value="search"
          type="search"
          icon="search"
          slim
          :disabled="disabled && !search"
          :placeholder="t('mediaToolbar.searchPlaceholder')"
          :aria-label="t('mediaToolbar.searchAriaLabel')"
          @update:model-value="(v) => emit('update:search', v ?? '')"
        />
      </div>

      <div class="media-toolbar__actions">
        <div class="media-toolbar__views">
          <span v-if="usageFilter != null" class="media-toolbar__usage">
            <KestrelUiSelect v-model="usageModel" slim :options="USAGE_OPTIONS" :disabled="disabled || usageUnavailable" :aria-label="t('media.usage.filterLabel')" :aria-describedby="usageUnavailable ? 'media-usage-failed' : usageFilter !== 'all' ? 'media-toolbar-count' : undefined" data-test="media-usage-filter" />
          </span>
          <span v-if="sort" class="media-toolbar__sort"><KestrelUiSelect v-model="sortModel" slim :disabled="disabled" :options="SORT_OPTIONS" :aria-label="t('mediaToolbar.sortLabel')" data-test="media-sort" /></span>
          <KestrelUiButtonGroup v-model="viewModel" :disabled="disabled" :options="VIEW_OPTIONS" :aria-label="t('mediaToolbar.viewAriaLabel')" />
        </div>
        <KestrelUiSeparator v-if="!hideActions && (canUpload || canCreateFolder)">
          <template v-if="canUpload">
            <KestrelUiFileInput ref="fileInput" multiple :accept="fileAccept" @select="(files) => emit('upload', files)" />
            <KestrelUiButton icon="upload" :disabled="disabled" @click="fileInput?.open()">{{ t('mediaToolbar.upload') }}</KestrelUiButton>
          </template>
          <KestrelUiButton v-if="canCreateFolder" icon="folder-plus" :disabled="disabled" @click="emit('new-folder')">{{ t('mediaToolbar.newFolder') }}</KestrelUiButton>
        </KestrelUiSeparator>
      </div>
    </div>
    <span id="media-toolbar-count" class="media-toolbar__count" :role="loading ? 'status' : undefined" :aria-busy="loading ? true : undefined" :aria-live="quietCount ? 'off' : 'polite'" data-test="media-count">{{ resultLabel || '\u00a0' }}</span>
    <span v-if="namesOnly" class="media-toolbar__count" data-test="names-only">{{ t('mediaToolbar.namesOnly') }}</span>
  </div>
</template>

<style lang="scss" scoped>
.media-toolbar {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);

  &__row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--k-space-8);
    row-gap: var(--k-space-6);
    align-items: center;
  }

  &__filter {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  &__search {
    flex: 1 1 10rem;
    min-width: 8rem;
    max-width: 20rem;
  }

  &__count {
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text-secondary);
    min-block-size: var(--k-leading-md);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    --ui-bar-gap: var(--k-space-6);
    gap: var(--ui-bar-gap);
    margin-inline-start: auto;
  }

  &__views {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-bar-gap);
    min-inline-size: 0;
  }

  &__usage {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
  }

  &__usage :deep(.ui-select),
  &__sort :deep(.ui-select) {
    width: auto;
  }
}
</style>
