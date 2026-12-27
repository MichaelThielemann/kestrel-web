<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { IconName } from '#kestrel-admin/utils/icons'
import type { MediaTypeFilter } from '../utils/library'
import type { MediaUsageFilter } from '../utils/media-use'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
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
  split?: boolean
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
  { label: t('mediaToolbar.viewTable'), value: 'table', icon: 'list' },
])

const TYPE_FILTER_OPTIONS = computed<{ label: string; value: MediaTypeFilter }[]>(() =>
  props.accept === 'image'
    ? [{ label: t('mediaToolbar.filterImages'), value: 'image' }]
    : [
        { label: t('mediaToolbar.filterAll'), value: 'all' },
        { label: t('mediaToolbar.filterImages'), value: 'image' },
        { label: t('mediaToolbar.filterVideos'), value: 'video' },
        { label: t('mediaToolbar.filterOther'), value: 'other' },
      ],
)

const activeFilters = computed(
  () =>
    (TYPE_FILTER_OPTIONS.value.length > 1 && (props.typeFilter ?? 'all') !== 'all' ? 1 : 0) +
    (props.usageFilter != null && props.usageFilter !== 'all' ? 1 : 0),
)
const hasFilters = computed(() => TYPE_FILTER_OPTIONS.value.length > 1 || props.usageFilter != null)
const filtersOpen = ref(false)
function onClearFilters() {
  if (TYPE_FILTER_OPTIONS.value.length > 1) emit('update:typeFilter', 'all')
  if (props.usageFilter != null) emit('update:usageFilter', 'all')
  filtersOpen.value = false
}

const root = ref<HTMLElement | null>(null)
const folded = ref(false)
const narrow = ref(false)
let observer: ResizeObserver | null = null
function measure() {
  const width = root.value?.getBoundingClientRect().width
  if (!width) return
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  folded.value = width < rem * (props.split ? 56 : 75)
  narrow.value = width < rem * 30
}
onMounted(() => {
  measure()
  if (!root.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(measure)
  observer.observe(root.value)
})
onUnmounted(() => {
  observer?.disconnect()
  observer = null
})

const filterProps = computed(() => ({
  disabled: props.disabled,
  typeOptions: TYPE_FILTER_OPTIONS.value,
  typeFilter: props.typeFilter,
  sort: props.sort,
  usageFilter: props.usageFilter,
  usageUnavailable: props.usageUnavailable,
  'onUpdate:typeFilter': (value: MediaTypeFilter) => emit('update:typeFilter', value),
  'onUpdate:sort': (value: string) => emit('update:sort', value),
  'onUpdate:usageFilter': (value: MediaUsageFilter) => emit('update:usageFilter', value),
}))

const COUNT_KEYS = {
  one: { all: 'mediaToolbar.resultCount', search: 'mediaToolbar.resultCountSearch' },
  many: { all: 'mediaToolbar.resultCountPlural', search: 'mediaToolbar.resultCountSearchPlural' },
} as const

const TYPE_COUNT_KEYS = {
  image: { one: 'mediaToolbar.imageCount', many: 'mediaToolbar.imageCountPlural' },
  video: { one: 'mediaToolbar.videoCount', many: 'mediaToolbar.videoCountPlural' },
  other: { one: 'mediaToolbar.otherCount', many: 'mediaToolbar.otherCountPlural' },
} as const

const resultLabel = computed(() => {
  const n = props.resultCount
  if (n === undefined) return props.loading ? t('mediaToolbar.loading') : ''
  if (props.usageShown !== undefined && props.usageFilter && props.usageFilter !== 'all') {
    const listed = props.usagePageOnly ? (props.usageListed ?? n) : n
    const key = props.usagePageOnly ? 'mediaToolbar.resultCountFilteredPage' : 'mediaToolbar.resultCountFiltered'
    return t(listed === 1 ? key : `${key}Plural`, { shown: props.usageShown, n: listed })
  }
  if (props.rootTotal != null && props.rootTotal >= n && (props.typeFilter ?? 'all') === 'all' && !props.searching)
    return t(n === 1 ? 'mediaToolbar.resultCountRoot' : 'mediaToolbar.resultCountRootPlural', {
      n,
      total: props.rootTotal,
    })
  const form = n === 1 ? 'one' : 'many'
  const type = props.typeFilter ?? 'all'
  if (type === 'all') return t(COUNT_KEYS[form][props.searching ? 'search' : 'all'], { n })
  const count = t(TYPE_COUNT_KEYS[type][form], { n })
  return props.searching ? t('mediaToolbar.countInAllFolders', { count }) : count
})

const summaryText = computed(() =>
  [resultLabel.value, props.namesOnly ? t('mediaToolbar.namesOnly') : ''].filter(Boolean).join(' · '),
)
const summary = ref<HTMLElement | null>(null)
const summaryClipped = useTruncated(summary, () => summaryText.value)

function isView(value: string): value is View {
  return value === 'grid' || value === 'table'
}

const viewModel = computed<string | string[] | null>({
  get: () => props.view,
  set: (v) => {
    if (typeof v === 'string' && isView(v)) emit('update:view', v)
  },
})

const fileAccept = computed(() => mediaAcceptPatterns(props.accept)?.join(',') ?? undefined)

const fileInput = ref<{ open: () => void } | null>(null)
</script>

<template>
  <div ref="root" class="media-toolbar" :class="{ 'media-toolbar--split': split }">
    <div class="media-toolbar__row">
      <div class="media-toolbar__lead">
        <div class="media-toolbar__context">
          <slot name="path" />
          <KestrelUiTooltip :disabled="!summaryClipped" touch>
            <span ref="summary" class="media-toolbar__summary" :tabindex="summaryClipped ? 0 : undefined">
              <span
                id="media-toolbar-count"
                class="media-toolbar__count"
                :role="loading ? 'status' : undefined"
                :aria-busy="loading ? true : undefined"
                :aria-live="quietCount ? 'off' : 'polite'"
                data-test="media-count"
                >{{ resultLabel || '\u00a0' }}</span
              >
              <span v-if="namesOnly" class="media-toolbar__count media-toolbar__count--note" data-test="names-only">{{
                t('mediaToolbar.namesOnly')
              }}</span>
            </span>
            <template #content>{{ summaryText }}</template>
          </KestrelUiTooltip>
        </div>
      </div>

      <KestrelMediaFilterControls
        v-if="!folded && TYPE_FILTER_OPTIONS.length > 1"
        :show="['type']"
        v-bind="filterProps"
      />

      <div class="media-toolbar__search">
        <KestrelUiTextInput
          :model-value="search"
          type="search"
          icon="search"
          :disabled="disabled && !search"
          :placeholder="t('mediaToolbar.searchPlaceholder')"
          :aria-label="t('mediaToolbar.searchAriaLabel')"
          @update:model-value="(v) => emit('update:search', v ?? '')"
        />
      </div>

      <div class="media-toolbar__actions">
        <div class="media-toolbar__views">
          <KestrelMediaFilterControls v-if="!folded" :show="['usage', 'sort']" v-bind="filterProps" />
          <template v-else>
            <KestrelMediaFilterControls :show="['sort']" :compact="narrow" v-bind="filterProps" />
            <KestrelUiPopover
              v-if="hasFilters"
              v-model:open="filtersOpen"
              :label="t('list.filter')"
              :tooltip="t('list.filter')"
            >
              <template #trigger>
                <KestrelUiButton
                  size="sm"
                  icon="filter"
                  :disabled="disabled"
                  class="media-toolbar__filters"
                  data-test="media-filters"
                >
                  <span class="ui-button__hideable media-toolbar__filters-label">{{ t('list.filter') }}</span>
                  <KestrelUiBadge
                    v-if="activeFilters"
                    variant="counter"
                    tone="accent"
                    size="sm"
                    class="media-toolbar__filters-count"
                    >{{ activeFilters }}</KestrelUiBadge
                  >
                </KestrelUiButton>
              </template>
              <KestrelMediaFilterControls :show="['type', 'usage']" labelled v-bind="filterProps" />
              <KestrelUiButton
                v-if="activeFilters"
                size="sm"
                variant="ghost"
                icon="x"
                data-test="media-filters-clear"
                @click="onClearFilters"
                >{{ t('list.filterClearAll') }}</KestrelUiButton
              >
            </KestrelUiPopover>
          </template>
          <KestrelUiButtonGroup
            v-model="viewModel"
            icon-only
            :disabled="disabled"
            :options="VIEW_OPTIONS"
            :aria-label="t('mediaToolbar.viewAriaLabel')"
          />
        </div>
        <KestrelUiSeparator v-if="!hideActions && (canUpload || canCreateFolder)">
          <template v-if="canUpload">
            <KestrelUiFileInput
              ref="fileInput"
              multiple
              :accept="fileAccept"
              @select="(files) => emit('upload', files)"
            />
            <KestrelUiButton icon="upload" :disabled="disabled" @click="fileInput?.open()"
              ><span class="ui-button__hideable media-toolbar__action-label">{{
                t('mediaToolbar.upload')
              }}</span></KestrelUiButton
            >
          </template>
          <KestrelUiButton v-if="canCreateFolder" icon="folder-plus" :disabled="disabled" @click="emit('new-folder')"
            ><span class="ui-button__hideable media-toolbar__action-label">{{
              t('mediaToolbar.newFolder')
            }}</span></KestrelUiButton
          >
        </KestrelUiSeparator>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-toolbar {
  container-type: inline-size;
  min-inline-size: 0;

  &__row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--k-space-8);
    align-items: center;
    min-block-size: var(--k-h-control);
  }

  &__lead {
    display: grid;
    flex: 999 1 14rem;
    min-inline-size: 0;

    > * {
      min-inline-size: 0;
    }
  }

  &--split &__lead {
    flex-basis: 100%;
  }

  &__context {
    display: flex;
    align-items: center;
    column-gap: var(--k-space-8);

    > :deep(*) {
      min-inline-size: 0;
    }
  }

  &__search {
    flex: 1 1 10.625rem;
    min-width: 8rem;
    max-width: 10.625rem;

    :deep(.ui-input) {
      text-overflow: ellipsis;
    }
  }

  &__summary {
    @include mixins.focus-ring;
    flex: 1 1 0;
    min-inline-size: 4rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__count {
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-muted);

    &--note {
      margin-inline-start: var(--k-space-8);
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    --ui-bar-gap: var(--k-space-8);
    gap: var(--ui-bar-gap);
    margin-inline-start: auto;
  }

  &__views {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-bar-gap);
    min-inline-size: 0;

    :deep(.media-toolbar__filters) {
      position: relative;
    }

    :deep(.media-toolbar__filters .media-toolbar__filters-count) {
      position: absolute;
      inset-block-start: calc(-1 * var(--k-space-6));
      inset-inline-end: calc(-1 * var(--k-space-6));
    }
  }
}

@container (max-width: 44rem) {
  .media-toolbar__lead {
    flex-basis: 100%;
  }

  .media-toolbar__search {
    max-width: none;
  }
}

@container (max-width: 48rem) {
  .media-toolbar__filters-label {
    @include mixins.sr-only;
  }
}

@media (max-width: 40rem) {
  .media-toolbar__action-label {
    @include mixins.sr-only;
  }
}
</style>
