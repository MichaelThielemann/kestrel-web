<script setup lang="ts">
import { countMessage } from '../utils/media-removal'
import { titleText } from '#kestrel-core/app/utils/title-text'
import type { SerializedCollection } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { stringOrEmpty } from '../utils/list-cell'
import { titleKeyOf } from '../utils/record-title'
import { listColumns } from '../utils/list-columns'
import { statusChoices as choicesOf } from '../utils/workflow-status'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollectionTrashCount } from '#kestrel-admin/composables/useCollectionTrash'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useDuplicateRecord } from '#kestrel-admin/composables/useDuplicateRecord'
import { useListBatchActions } from '#kestrel-admin/composables/useListBatchActions'
import { useListFocusReturn } from '#kestrel-admin/composables/useListFocusReturn'
import { useSelectionEscape } from '#kestrel-admin/composables/useSelectionEscape'
import { useListSchedules } from '#kestrel-admin/composables/useListSchedules'
import { useListRows } from '#kestrel-admin/composables/useListRows'
import { useListSearch } from '#kestrel-admin/composables/useListSearch'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useListUrlState } from '#kestrel-admin/composables/useListUrlState'
import { useSettledText } from '#kestrel-admin/composables/useSettledText'
import { useStaleTranslations } from '#kestrel-admin/composables/useStaleTranslations'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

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
const hasTrash = computed(() => capabilities.hasVerb(collection.value, 'trash'))
const trashCount = useCollectionTrashCount(collection)
const trashLink = computed(() => `/admin/${collection.value}?${props.locale ? `locale=${props.locale}&` : ''}trash=1`)

const columns = listColumns(props.schema)
const hasTree = computed(() => capabilities.hasVerb(collection.value, 'tree'))
const view = ref<string>(hasTree.value ? 'tree' : 'list')
const viewOptions = computed(() => [
  { value: 'tree', label: t('tree.viewTree') },
  { value: 'list', label: t('tree.viewList') },
])
const pluralLabel = computed(() => resolveLocalized(props.schema.label?.plural, lang.value) ?? props.schema.name)
const workflow = computed(() => props.schema.workflow)
const statusChoices = computed(() => choicesOf(props.schema, t))

const { sort, page, perPage, maxLimit, setSort, setPage, clampPage, setPerPage } = useListUrlState(props.schema)

const copiesOnly = ref(false)
const { rows, total, fallbackTitles, error, totalPages, fetchRows } = useListRows({
  collection,
  copiesOnly,
  sort,
  page,
  perPage,
  locale: () => props.locale,
  clampPage: (p: number) => { void clampPage(p) },

  onLoaded: () => clearSelection(),
})

const rowIds = computed(() => rows.value.map((row) => String(row.id)))
const { staleIds } = useStaleTranslations(() => collection.value, () => props.locale, rowIds)

const search = ref('')
function setView(next: string | string[] | null | undefined) {
  if (typeof next === 'string') view.value = next
}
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
  titleKey: () => titleKeyOf(props.schema.fields),
})
const searchAcross = computed(() => searchScope.value === 'loading' || (searchScope.value === 'all' && total.value > perPage.value))
const searchFailed = computed(() => searchScope.value === 'page' && !error.value)

const { selected, allSelected, headerIndeterminate, toggleRow, toggleAll, clear: clearSelection } =
  useListSelection(filteredRows)

const treeRef = ref<{ load: () => Promise<void>; rowIds: () => string[]; rowElement: (id: string) => HTMLElement | undefined } | null>(null)
async function refresh() {
  invalidateSearch()
  await fetchRows()
  await treeRef.value?.load()
  await trashCount.refresh()
}
const liveLabel = computed(() => {
  const live = workflow.value?.live
  const choice = statusChoices.value.find((c) => c.value === live)
  return choice ? (resolveLocalized(choice.label, lang.value) ?? String(live)) : t('tree.live')
})

const localeOptions = computed(() => locales.value.map((loc) => ({ label: loc.toUpperCase(), value: loc })))
function setLocale(loc: string | string[] | null | undefined) {
  if (typeof loc === 'string' && loc !== props.locale) void navigateTo(`/admin/${collection.value}?locale=${loc}`)
}

function rowOf(id: string) {
  return filteredRows.value.find((r) => String(r.id) === id) ?? rows.value.find((r) => String(r.id) === id)
}
function rowName(id: string): string | undefined {
  const row = rowOf(id)
  return titleText(row?.title) || titleText(fallbackTitles.value[id]) || (row ? stringOrEmpty(row.slug) : '') || treeNames.value[id] || undefined
}
function rowState(id: string): string | undefined {
  const field = workflow.value?.field
  const value = field === undefined ? undefined : rowOf(id)?.[field]
  return typeof value === 'string' ? value : undefined
}
function rowUpdatedAt(id: string): number | null {
  const row = rowOf(id)
  return row && typeof row.updatedAt === 'number' ? row.updatedAt : null
}
const {
  busy: opsBusy, error: opsError, errorTone: opsErrorTone, deleteOpen, deleteReport, deleteName, checking, deleteConflicts, deleteOutcome, askDelete, confirmDelete,
  steps: bulkSteps, step: bulkStep, notes: bulkNotes, offline: bulkOffline, publishLive, askStep, setStatus, publishOpen, publishIds, publishLocale, publishFailures, publishDone, publishUpdatedAt, publishName, confirmPublish,
} = useListBatchActions(collection, refresh, workflow, rowName, rowUpdatedAt, (id) => void navigateTo(`/admin/${collection.value}/${id}${localeQuery.value}`), rowState)
const { markers: scheduleMarkers } = useListSchedules(() => collection.value, () => filteredRows.value.map((row) => String(row.id)), () => props.locale)
const treeNames = ref<Record<string, string>>({})
const publishEntries = computed(() => publishIds.value.map((id) => {
  const gone = publishFailures.value.some((failure) => failure.id === id && failure.gone)
  return { id, name: publishName(id) ?? rowName(id) ?? t('common.untitled'), updatedAt: publishUpdatedAt(id), ...(gone ? {} : { to: `/admin/${collection.value}/${id}${localeQuery.value}` }) }
}))
function askTreeDelete(ids: string[], name: string) {
  if (ids[0] !== undefined) treeNames.value = { [ids[0]]: name }
  deleteRow(ids)
}

const { duplicating, duplicatingId, canDuplicate, duplicate } = useDuplicateRecord(() => collection.value, { locale: () => props.locale, onGone: refresh })
const rowsBusy = computed(() => opsBusy.value || duplicating.value)

const resultsLabel = computed(() => t(`list.result_${pluralRule(lang.value, total.value)}`, { total: total.value }))
const searchLabel = computed(() => {
  if (searchScope.value === 'loading') return t('list.searchLoading', searchProgress.value)
  const n = filteredRows.value.length
  return t(`list.searchResult_${pluralRule(lang.value, n)}`, { total: n })
})
const searchStatus = useSettledText(() => (searchAcross.value && !showTree.value ? searchLabel.value : resultsLabel.value))
const srStatus = computed(() => {
  if (duplicating.value) return t('duplicate.running')
  if (checking.value) return t('list.checkingDelete')
  return selected.size ? countMessage(t, 'selection.count', selected.size) : searchStatus.value
})

const root = ref<HTMLElement | null>(null)
const asking = ref(false)
const checkingId = ref<string>()
const focus = useListFocusReturn({
  root,
  ids: () => (showTree.value ? treeRef.value?.rowIds() ?? [] : filteredRows.value.map((row) => String(row.id))),
  row: (id) => (showTree.value ? treeRef.value?.rowElement(id) : undefined),
  selected,
  holding: () => asking.value || opsBusy.value || deleteOpen.value || publishOpen.value,
  heading: () => root.value?.querySelector<HTMLElement>('.admin-bar__title') ?? null,
})
function deleteRows(ids: string[]) { asking.value = true; focus.acted(ids); void askDelete(ids, props.locale).finally(() => { asking.value = false }) }
function deleteRow(ids: string[]) {
  if (opsBusy.value) return
  checkingId.value = ids[0]
  focus.acted(ids)
  asking.value = true
  void askDelete(ids, props.locale).finally(() => { asking.value = false; checkingId.value = undefined })
}
function setRowsStatus(live: boolean) { focus.acted([...selected]); void setStatus([...selected], live, props.locale) }
function stepRows(name: string) { focus.acted([...selected]); void askStep([...selected], name, props.locale) }
function clearRows() { clearSelection(); focus.cleared() }
useSelectionEscape(root, () => selected.size > 0 && !deleteOpen.value && !publishOpen.value, clearRows)

watch([sort, page, perPage], fetchRows)

await fetchRows()
</script>

<template>
  <div ref="root" class="list">
    <KestrelAdminBar :title="title ?? pluralLabel">
      <KestrelUiButton v-if="canCreate" :to="`/admin/${collection}/new${localeQuery}`" variant="primary" size="md" icon="plus" class="list__new">{{ newLabel }}</KestrelUiButton>
    </KestrelAdminBar>

    <div class="list__body">
      <div class="list__bar">
        <KestrelUiButtonGroup v-if="locale" :model-value="locale" :options="localeOptions" :aria-label="t('a11y.contentLocale')" class="list__locales" @update:model-value="setLocale" />

        <KestrelUiButtonGroup v-if="hasTree" :model-value="view" :options="viewOptions" :aria-label="t('tree.viewLabel')" @update:model-value="setView" />

        <label class="list__search">
          <span class="list__vh">{{ t('list.search') }}</span>
          <KestrelUiTextInput v-model="search" type="search" icon="search" :placeholder="t('list.searchPlaceholder')" />
        </label>

        <KestrelListCopyFilter v-model="copiesOnly" :collection="collection" />

        <KestrelUiButton v-if="hasTrash" :to="trashLink" variant="ghost" size="sm" icon="trash" class="list__trash">{{ trashCount.count.value === null ? t('trash.title') : t('trash.entry', { n: trashCount.count.value }) }}</KestrelUiButton>
      </div>

      <KestrelUiAlert v-if="error" variant="error" band class="list__error">
        <KestrelUiMessageLines :text="error" />
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" class="list__retry" @click="fetchRows">{{ t('common.retry') }}</KestrelUiButton>
      </KestrelUiAlert>

      <KestrelCollectionTree
        v-if="showTree"
        ref="treeRef"
        :collection="collection"
        :locale="locale ?? primary"
        :locale-query="localeQuery"
        :label="pluralLabel"
        :live-label="liveLabel"
        :workflow="workflow"
        :status-choices="statusChoices"
        :busy="rowsBusy"
        :search="search"
        :can-duplicate="canDuplicate"
        :duplicating-id="duplicatingId"
          :checking-id="checkingId"
        :new-label="newLabel"
        @delete="askTreeDelete"
        @duplicate="duplicate"
      />

      <KestrelUiAlert v-if="!showTree && searchFailed" variant="warning" band class="list__error">
        {{ t('list.searchPageOnly') }}
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" class="list__retry" @click="retrySearch">{{ t('common.retry') }}</KestrelUiButton>
      </KestrelUiAlert>

      <KestrelUiTableScroll v-if="!showTree" :label="pluralLabel">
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
          :schedules="scheduleMarkers"
          :can-duplicate="canDuplicate"
          :duplicating-id="duplicatingId"
          :checking-id="checkingId"
          :stale-ids="staleIds"
          @sort="setSort"
          @toggle-row="toggleRow"
          @toggle-all="toggleAll"
          @delete="deleteRow"
          @duplicate="duplicate"
        />

        <KestrelUiLoadingText v-if="searchAcross && filteredRows.length && searchScope === 'loading'" silent class="list__searching-more" aria-hidden="true">{{ searchLabel }}</KestrelUiLoadingText>
        <p v-else-if="searchAcross && filteredRows.length" class="list__search-status" aria-hidden="true">{{ searchLabel }}</p>
        <KestrelUiLoadingText v-else-if="!filteredRows.length && !error && searchScope === 'loading'" silent class="list__searching">{{ searchLabel }}</KestrelUiLoadingText>
        <KestrelUiEmptyState
          v-else-if="!filteredRows.length && !error && searchScope !== 'none'"
          icon="search"
          :title="t('list.noSearchMatch.title')"
          :description="searchScope === 'all' ? t('list.noSearchMatch.anyPage', { query: search.trim() }) : t('list.noSearchMatch.desc', { query: search })"
        />
        <KestrelUiEmptyState
          v-else-if="!rows.length && !error"
          illustration
          :title="t(copiesOnly ? 'workingCopy.filterEmpty.title' : 'list.empty.title')"
          :description="copiesOnly ? t('workingCopy.filterEmpty.desc') : t('list.empty.desc', { name: pluralLabel })"
        >
          <template #action>
            <KestrelUiButton v-if="canCreate && !copiesOnly" :to="`/admin/${collection}/new${localeQuery}`" variant="secondary" icon="plus" class="list__new">{{ newLabel }}</KestrelUiButton>
          </template>
        </KestrelUiEmptyState>
      </KestrelUiTableScroll>

      <KestrelCollectionListBulkBar
        v-if="selected.size"
        :count="selected.size"
        :has-workflow="!!workflow"
        :can-update="canBulkUpdate"
        :can-delete="canBulkDelete"
        :busy="opsBusy"
        :checking="checking && checkingId === undefined"
        :steps="bulkSteps"
        @set-status="setRowsStatus"
        @step="stepRows"
        @delete="deleteRows([...selected])"
        @clear="clearRows"
      />
      <p class="list__sr-status" role="status" aria-live="polite">{{ srStatus }}</p>
      <KestrelCollectionListPager
        v-if="!showTree && !searchAcross && total > 0 && (filteredRows.length > 0 || searchFailed)"
        :page="page"
        :total-pages="totalPages"
        :total="total"
        :per-page="perPage"
        :max-limit="maxLimit"
        :hits="search.trim() ? filteredRows.length : undefined"
        :hits-on-page="searchScope === 'page'"
        @update:page="setPage"
        @update:per-page="setPerPage"
      />
      <KestrelCollectionDeleteDialog
        :open="deleteOpen"
        :report="deleteReport"
        :name="deleteName"
        :busy="opsBusy"
        :error="opsError"
        :error-tone="opsErrorTone"
        :collection="collection"
        :conflicts="deleteConflicts"
        :outcome="deleteOutcome"
        @update:open="deleteOpen = $event"
        @confirm="confirmDelete"
      />
      <KestrelCollectionPublishDialog
        :open="publishOpen"
        :entries="publishEntries"
        :locale="publishLocale"
        :busy="opsBusy"
        :failures="publishFailures"
        :done="publishDone"
        :step="bulkStep ? { action: bulkStep.label, toLive: bulkStep.toLive, offLive: bulkStep.offLive, verb: bulkStep.verb, comment: bulkStep.transition.comment } : undefined"
        :live="publishLive"
        :notes="bulkNotes"
        :offline="bulkOffline"
        @update:open="publishOpen = $event"
        @confirm="confirmPublish"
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
    @include mixins.sr-only;
  }

  .list {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;

    &__body {
      @include mixins.list-body;
    }

    &__error,
    &__pager {
      flex: 0 0 auto;
    }

    &__bar {
      @include mixins.list-bar;
    }
    &__trash { margin-inline-start: auto; }
    &__search {
      display: inline-flex;
      align-items: center;
      flex: 0 1 16rem;
      min-width: 10rem;
    }

    &__search-status {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__search-status,
    &__searching-more {
      padding: var(--k-space-6) var(--k-space-10);
    }
    &__searching {
      justify-content: center;
      padding: calc(var(--k-space-16) * 2) var(--k-space-10);
    }
  }
}
</style>
