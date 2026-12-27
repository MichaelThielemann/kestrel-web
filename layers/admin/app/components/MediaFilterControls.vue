<script setup lang="ts">
import { computed } from 'vue'
import { parseMediaTypeFilter, type MediaTypeFilter } from '../utils/library'
import { parseMediaUsageFilter, type MediaUsageFilter } from '../utils/media-use'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  show: readonly ('type' | 'usage' | 'sort')[]
  labelled?: boolean
  compact?: boolean
  disabled?: boolean
  typeOptions: { label: string; value: MediaTypeFilter }[]
  typeFilter?: MediaTypeFilter
  sort?: string
  usageFilter?: MediaUsageFilter | null
  usageUnavailable?: boolean
}>()
const emit = defineEmits<{
  'update:typeFilter': [MediaTypeFilter]
  'update:sort': [string]
  'update:usageFilter': [MediaUsageFilter]
}>()

const { t } = useT()
const { seesMediaField } = useSeenFields()

const typeFilterModel = computed<string | string[] | null>({
  get: () => props.typeFilter ?? 'all',
  set: (v) => {
    if (typeof v === 'string') emit('update:typeFilter', parseMediaTypeFilter(v))
  },
})

const SORT_OPTIONS = computed(() =>
  [
    { label: t('mediaToolbar.sortNewest'), value: '-createdAt' },
    { label: t('mediaToolbar.sortOldest'), value: 'createdAt' },
    { label: t('mediaToolbar.sortNameAsc'), value: 'filename' },
    { label: t('mediaToolbar.sortNameDesc'), value: '-filename' },
    { label: t('mediaToolbar.sortLargest'), value: '-size' },
    { label: t('mediaToolbar.sortSmallest'), value: 'size' },
  ].filter(({ value }) => seesMediaField(value.replace(/^-/, ''))),
)
const sortItems = computed(() =>
  SORT_OPTIONS.value.map((option) => ({ ...option, checked: option.value === props.sort })),
)
const sortName = computed(
  () =>
    `${t('mediaToolbar.sortLabel')}: ${SORT_OPTIONS.value.find((option) => option.value === props.sort)?.label ?? ''}`,
)
const sortModel = computed<string | null>({
  get: () => props.sort ?? null,
  set: (v) => {
    if (v) emit('update:sort', v)
  },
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

const usageDescribedBy = computed(() => {
  if (props.usageUnavailable) return 'media-usage-failed'
  return props.usageFilter !== 'all' ? 'media-toolbar-count' : undefined
})
</script>

<template>
  <div
    v-if="show.includes('type') && typeOptions.length > 1"
    class="media-toolbar__filter"
    role="group"
    :aria-label="t('mediaToolbar.filterAriaLabel')"
  >
    <span v-if="labelled" class="media-filter__label" aria-hidden="true">{{ t('media.colType') }}</span>
    <KestrelUiButtonGroup
      v-model="typeFilterModel"
      :disabled="disabled"
      :options="typeOptions"
      :aria-label="t('mediaToolbar.filterAriaLabel')"
    />
  </div>
  <span v-if="show.includes('usage') && usageFilter != null" class="media-toolbar__usage">
    <span v-if="labelled" class="media-filter__label" aria-hidden="true">{{ t('media.usage.filterLabel') }}</span>
    <KestrelUiSelect
      v-model="usageModel"
      slim
      :options="USAGE_OPTIONS"
      :disabled="disabled || usageUnavailable"
      :aria-label="t('media.usage.filterLabel')"
      :aria-describedby="usageDescribedBy"
      data-test="media-usage-filter"
    />
  </span>
  <KestrelUiActionMenu
    v-if="show.includes('sort') && sort && compact"
    :items="sortItems"
    selection="single"
    :label="sortName"
    :tooltip="sortName"
    @select="(value: string) => emit('update:sort', value)"
  >
    <template #trigger>
      <KestrelUiButton
        size="sm"
        icon="arrow-up-down"
        :disabled="disabled"
        :aria-label="sortName"
        data-test="media-sort"
      />
    </template>
  </KestrelUiActionMenu>
  <span v-else-if="show.includes('sort') && sort" class="media-toolbar__sort">
    <span v-if="labelled" class="media-filter__label" aria-hidden="true">{{ t('mediaToolbar.sortLabel') }}</span>
    <KestrelUiSelect
      v-model="sortModel"
      slim
      :disabled="disabled"
      :options="SORT_OPTIONS"
      :aria-label="t('mediaToolbar.sortLabel')"
      data-test="media-sort"
    />
  </span>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-toolbar__filter {
  flex: 0 1 auto;
  min-inline-size: 0;
  max-inline-size: 100%;
}
.media-toolbar__usage,
.media-toolbar__sort {
  @include mixins.control-line;
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-4);
}
.media-toolbar__usage :deep(.ui-select),
.media-toolbar__sort :deep(.ui-select) {
  inline-size: auto;
}
.media-filter__label {
  display: block;
  margin-block-end: var(--k-space-4);
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-semibold);
}
.media-toolbar__usage > .media-filter__label,
.media-toolbar__sort > .media-filter__label {
  margin-block-end: 0;
}
</style>
