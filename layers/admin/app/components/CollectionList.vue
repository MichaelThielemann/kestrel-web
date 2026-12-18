<script setup lang="ts">
import type { SerializedCollection } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { stringOrEmpty } from '../utils/list-cell'
import { listColumns } from '../utils/list-columns'
import { statusChoices as choicesOf } from '../utils/workflow-status'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useDuplicateRecord } from '#kestrel-admin/composables/useDuplicateRecord'
import { useListBatchActions } from '#kestrel-admin/composables/useListBatchActions'
import { useListRows } from '#kestrel-admin/composables/useListRows'
import { useListSearch } from '#kestrel-admin/composables/useListSearch'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useListUrlState } from '#kestrel-admin/composables/useListUrlState'
import { useSettledText } from '#kestrel-admin/composables/useSettledText'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ schema: SerializedCollection; locale?: string; title?: string }>()

const { t, lang } = useT()
const { locales, primary } = useContentLocales()
const capabilities = useCapabilities()

const collection = computed(() => props.schema.name)
const canCreate = computed(() => capabilities.hasVerb(collection.value, 'create'))
const canBulkUpdate = computed(() => capabilities.hasVerb(collection.value, 'update'))
const canBulkDelete = computed(() => capabilities.hasVerb(collection.value, 'delete'))
const label = computed(() => resolveLocalized(props.schema.label?.singular, lang.value) ?? props.schema.name)

const newLabel = computed(() => resolveLocalized(props.schema.label?.new, lang.value) ?? t('common.new', { label: label.value }))
const localeQuery = computed(() => (props.locale ? `?locale=${props.locale}` : ''))

const columns = listColumns(props.schema)
const hasTree = computed(() => capabilities.hasVerb(collection.value, 'tree'))
const view = ref<string | null>(hasTree.value ? 'tree' : 'list')
const viewOptions = computed(() => [
  { value: 'tree', label: t('tree.viewTree') },
  { value: 'list', label: t('tree.viewList') },
])
const pluralLabel = computed(() => resolveLocalized(props.schema.label?.plural, lang.value) ?? props.schema.name)
const workflow = computed(() => props.schema.workflow)
const statusChoices = computed(() => choicesOf(props.schema, t))

const { sort, page, perPage, setSort, setPage, clampPage, setPerPage } = useListUrlState(props.schema)

const { rows, total, fallbackTitles, error, totalPages, fetchRows } = useListRows({
  collection,
  sort,
  page,
  perPage,
  locale: () => props.locale,
  clampPage: (p: number) => { void clampPage(p) },

  onLoaded: () => clearSelection(),
})

const search = ref('')
const showTree = computed(() => hasTree.value && view.value === 'tree' && selected.size === 0)
const { results: filteredRows, scope: searchScope, progress: searchProgress, titles: searchTitles, retry: retrySearch, invalidate: invalidateSearch } = useListSearch({
  collection,
  sort,
  perPage,
  locale: () => props.locale,
  search,
  enabled: () => !showTree.value,
  rows,
  total,
  fallbackTitles,
})
const searchAcross = computed(() => searchScope.value === 'loading' || (searchScope.value === 'all' && total.value > perPage.value))
const searchFailed = computed(() => searchScope.value === 'page' && !error.value)

const { selected, allSelected, headerIndeterminate, toggleRow, toggleAll, clear: clearSelection } =
  useListSelection(filteredRows)

const treeRef = ref<{ load: () => Promise<void> } | null>(null)
async function refresh() {
  invalidateSearch()
  await fetchRows()
  await treeRef.value?.load()
}
const liveLabel = computed(() => {
  const live = workflow.value?.live
  const choice = statusChoices.value.find((c) => c.value === live)
  return choice ? (resolveLocalized(choice.label, lang.value) ?? String(live)) : t('tree.live')
})

const { busy: opsBusy, error: opsError, errorTone: opsErrorTone, deleteOpen, deleteReport, deleteConflicts, deleteOutcome, askDelete, confirmDelete, setStatus } =
  useListBatchActions(collection, refresh, workflow, (id) => {
    const row = rows.value.find((r) => String(r.id) === id)
    return (row ? stringOrEmpty(row.title) : '') || fallbackTitles.value[id] || (row ? stringOrEmpty(row.slug) : '') || undefined
  })

const { duplicating, duplicatingId, canDuplicate, duplicate } = useDuplicateRecord(() => collection.value, { locale: () => props.locale, onGone: refresh })
const rowsBusy = computed(() => opsBusy.value || duplicating.value)

const resultsLabel = computed(() => t(total.value === 1 ? 'list.result' : 'list.results', { total: total.value }))
const searchLabel = computed(() => {
  if (searchScope.value === 'loading') return t('list.searchLoading', searchProgress.value)
  const n = filteredRows.value.length
  return t(n === 1 ? 'list.searchResult' : 'list.searchResults', { total: n })
})
const searchStatus = useSettledText(() => (searchAcross.value && !showTree.value ? searchLabel.value : resultsLabel.value))
const srStatus = computed(() => {
  if (duplicating.value) return t('duplicate.running')
  return selected.size ? t('list.selected', { n: selected.size }) : searchStatus.value
})

watch([sort, page, perPage], fetchRows)

await fetchRows()
</script>

<template>
  <div class="list">
    <KestrelAdminBar :title="title ?? pluralLabel">
      <KestrelUiButton v-if="canCreate" :to="`/admin/${collection}/new${localeQuery}`" variant="primary" size="sm" icon="plus" class="list__new">{{ newLabel }}</KestrelUiButton>
    </KestrelAdminBar>

    <div class="list__body">
      <div class="list__bar">
        <div v-if="locale" class="list__locales" role="group" :aria-label="t('a11y.contentLocale')">
          <NuxtLink
            v-for="loc in locales"
            :key="loc"
            :to="`/admin/${collection}?locale=${loc}`"
            class="list__locale"
            :aria-current="loc === locale ? 'true' : undefined"
          >{{ loc.toUpperCase() }}</NuxtLink>
        </div>

        <KestrelUiButtonGroup v-if="hasTree" v-model="view" :options="viewOptions" :aria-label="t('tree.viewLabel')" />

        <label class="list__search">
          <span class="list__vh">{{ t('list.search') }}</span>
          <KestrelUiTextInput v-model="search" type="search" icon="search" :placeholder="t('list.searchPlaceholder')" />
        </label>

        <KestrelCollectionListBulkBar
          v-if="selected.size"
          :count="selected.size"
          :has-workflow="!!workflow"
          :can-update="canBulkUpdate"
          :can-delete="canBulkDelete"
          :busy="opsBusy"
          @set-status="(live) => setStatus([...selected], live, locale)"
          @delete="askDelete([...selected])"
          @clear="clearSelection"
        />
      </div>

      <KestrelUiAlert v-if="error" variant="error" class="list__error">
        {{ error }}
        <KestrelUiButton type="button" variant="secondary" size="sm" class="list__retry" @click="fetchRows">{{ t('common.retry') }}</KestrelUiButton>
      </KestrelUiAlert>

      <KestrelCollectionTree
        v-if="showTree"
        ref="treeRef"
        :collection="collection"
        :locale="locale ?? primary"
        :locale-query="localeQuery"
        :label="pluralLabel"
        :live-label="liveLabel"
        :busy="rowsBusy"
        :search="search"
        :can-duplicate="canDuplicate"
        :duplicating-id="duplicatingId"
        @delete="askDelete"
        @duplicate="duplicate"
      />

      <KestrelUiAlert v-if="!showTree && searchFailed" variant="warning" class="list__error">
        {{ t('list.searchPageOnly') }}
        <KestrelUiButton type="button" variant="secondary" size="sm" class="list__retry" @click="retrySearch">{{ t('common.retry') }}</KestrelUiButton>
      </KestrelUiAlert>

      <KestrelUiTableScroll v-if="!showTree" class="u-scroll" :label="pluralLabel">
        <KestrelCollectionListTable
          v-if="filteredRows.length > 0"
          :rows="filteredRows"
          :columns="columns"
          :collection="collection"
          :locale-query="localeQuery"
          :locale="locale"
          :primary-locale="primary"
          :fallback-titles="searchTitles"
          :sort="sort"
          :busy="rowsBusy"
          :selected="selected"
          :all-selected="allSelected"
          :header-indeterminate="headerIndeterminate"
          :status-choices="statusChoices"
          :workflow="workflow"
          :can-duplicate="canDuplicate"
          :duplicating-id="duplicatingId"
          @sort="setSort"
          @toggle-row="toggleRow"
          @toggle-all="toggleAll"
          @delete="askDelete"
          @duplicate="duplicate"
        />

        <p v-if="searchAcross && filteredRows.length" class="list__search-status" aria-hidden="true">
          <KestrelUiSpinner v-if="searchScope === 'loading'" :size="16" />{{ searchLabel }}
        </p>
        <p v-else-if="!filteredRows.length && !error && searchScope === 'loading'" class="list__searching">
          <KestrelUiSpinner :size="16" />{{ searchLabel }}
        </p>
        <KestrelUiEmptyState
          v-else-if="!filteredRows.length && !error && searchScope !== 'none'"
          icon="search"
          :title="t('list.noSearchMatch.title')"
          :description="searchScope === 'all' ? t('list.noSearchMatch.anyPage', { query: search.trim() }) : t('list.noSearchMatch.desc', { query: search })"
        />
        <KestrelUiEmptyState
          v-else-if="!rows.length && !error"
          icon="file-text"
          :title="t('list.empty.title')"
          :description="t('list.empty.desc', { name: pluralLabel })"
        >
          <template #action>
            <KestrelUiButton v-if="canCreate" :to="`/admin/${collection}/new${localeQuery}`" variant="primary" icon="plus" class="list__new">{{ newLabel }}</KestrelUiButton>
          </template>
        </KestrelUiEmptyState>
      </KestrelUiTableScroll>

      <p class="list__sr-status" role="status" aria-live="polite">{{ srStatus }}</p>

      <KestrelCollectionListPager
        v-if="!showTree && !searchAcross"
        :page="page"
        :total-pages="totalPages"
        :total="total"
        :per-page="perPage"
        @update:page="setPage"
        @update:per-page="setPerPage"
      />

      <KestrelCollectionDeleteDialog
        :open="deleteOpen"
        :report="deleteReport"
        :busy="opsBusy"
        :error="opsError"
        :error-tone="opsErrorTone"
        :collection="collection"
        :conflicts="deleteConflicts"
        :outcome="deleteOutcome"
        @update:open="deleteOpen = $event"
        @confirm="confirmDelete"
      />
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .list__retry {
    margin-inline-start: var(--k-space-8);
  }

  .list__sr-status,
  .list__vh {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .list {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;

    &__body {
      @include mixins.page-body;
    }

    &__bar,
    &__bulkbar,
    &__error,
    &__pager {
      flex: 0 0 auto;
    }

    &__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-8);
    }
    &__locales {
      display: flex;
      gap: var(--k-space-4);
    }
    &__locale {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--k-h-control-sm);
      padding: 0 var(--k-space-8);
      border: var(--k-line) solid var(--k-border-strong);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      color: var(--k-text-secondary);
      text-decoration: none;

      @include mixins.hover {
        color: var(--k-text);
        border-color: var(--k-text-muted);
      }

      &[aria-current='true'] {
        border-color: var(--k-accent);
        box-shadow: inset 0 0 0 var(--k-line) var(--k-accent);
        background: var(--k-accent-tint);
        color: var(--k-text);
        font-weight: var(--k-weight-semibold);
      }
    }

    &__search {
      display: inline-flex;
      align-items: center;
      flex: 0 1 16rem;
      min-width: 10rem;
    }

    &__searching,
    &__search-status {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__search-status {
      padding-block: var(--k-space-6);
    }
    &__searching {
      justify-content: center;
      padding: calc(var(--k-space-16) * 2) var(--k-space-10);
    }
  }
}
</style>
