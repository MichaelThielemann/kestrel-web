<script setup lang="ts">
import type { EntryFailure } from '../utils/bulk-result'
import type { ShownFacts } from '../utils/selection-facts'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { listedEntry } from '../utils/listed-entry'
import { titleKeyOf } from '../utils/record-title'
import { normalizeSearch } from '../utils/list-search'
import { listColumns, type ListedCollection } from '../utils/list-columns'
import { statusChoices as choicesOf } from '../utils/workflow-status'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollectionTrashCount } from '#kestrel-admin/composables/useCollectionTrash'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useDuplicateRecord } from '#kestrel-admin/composables/useDuplicateRecord'
import { useJobReload } from '#kestrel-admin/composables/useJobReload'
import { useListBatchActions } from '#kestrel-admin/composables/useListBatchActions'
import { useListFocusReturn } from '#kestrel-admin/composables/useListFocusReturn'
import { useSelectionEscape } from '#kestrel-admin/composables/useSelectionEscape'
import { useListSchedules } from '#kestrel-admin/composables/useListSchedules'
import { useListRows } from '#kestrel-admin/composables/useListRows'
import { useListSearch } from '#kestrel-admin/composables/useListSearch'
import { useListSelectAll } from '#kestrel-admin/composables/useListSelectAll'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useListStatus } from '#kestrel-admin/composables/useListStatus'
import { useListUrlState } from '#kestrel-admin/composables/useListUrlState'
import { useListView } from '#kestrel-admin/composables/useListView'
import { useStaleTranslations } from '#kestrel-admin/composables/useStaleTranslations'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{ schema: ListedCollection; locale?: string; title?: string }>()

const { t, lang } = useT()
const { primary } = useContentLocales()
const capabilities = useCapabilities()

const collection = computed(() => props.schema.name)
const canCreate = computed(() => capabilities.hasVerb(collection.value, 'create'))
const canBulkUpdate = computed(() => capabilities.hasVerb(collection.value, 'update'))
const canBulkDelete = computed(() => capabilities.hasVerb(collection.value, 'delete'))
const label = computed(() => resolveLocalized(props.schema.label?.singular, lang.value) ?? props.schema.name)

const newLabel = computed(
  () => resolveLocalized(props.schema.label?.new, lang.value) ?? t('common.new', { label: label.value }),
)
const localeQuery = computed(() => (props.locale ? `?locale=${props.locale}` : ''))
const hasTrash = computed(() => capabilities.hasVerb(collection.value, 'trash'))
const trashCount = useCollectionTrashCount(collection)

const columns = listColumns(props.schema)
const titleKey = () => titleKeyOf(props.schema.fields)
const hasTree = computed(() => capabilities.hasVerb(collection.value, 'tree'))
const { view, copiesOnly } = useListView(hasTree)
const pluralLabel = computed(() => resolveLocalized(props.schema.label?.plural, lang.value) ?? props.schema.name)
const workflow = computed(() => props.schema.workflow)
const statusChoices = computed(() => choicesOf(props.schema, t))

const {
  sort,
  page,
  perPage: chosenPerPage,
  maxLimit: chosenMaxLimit,
  setSort,
  setPage,
  clampPage,
  setPerPage,
} = useListUrlState(props.schema)

const { rows, total, entries, verb, perPage, fallbackTitles, error, totalPages, fetchRows, reloadQuietly, quiet } =
  useListRows({
    collection,
    copiesOnly,
    sort,
    page,
    perPage: chosenPerPage,
    locale: () => props.locale,
    titleKey,
    clampPage: (p: number) => {
      void clampPage(p)
    },
  })
const maxLimit = computed(() =>
  verb() === 'listAll' ? chosenMaxLimit.value : capabilities.verbMaxLimit(collection.value, verb()),
)

const rowIds = computed(() => rows.value.map((row) => String(row.id)))
const { staleIds } = useStaleTranslations(
  () => collection.value,
  () => props.locale,
  rowIds,
  () => quiet.value,
)

const search = ref('')
const showTree = computed(() => hasTree.value && view.value === 'tree' && selected.size === 0)
const {
  results: filteredRows,
  scope: searchScope,
  progress: searchProgress,
  titles: searchTitles,
  failure: searchFailure,
  retry: retrySearch,
  invalidate: invalidateSearch,
  rereadQuietly: rereadSearch,
} = useListSearch({
  collection,
  sort,
  perPage,
  locale: () => props.locale,
  search,
  enabled: () => !showTree.value,
  rows,
  total,
  fallbackTitles,
  titleKey,
  verb,
})
const searchAcross = computed(
  () => searchScope.value === 'loading' || (searchScope.value === 'all' && total.value > perPage.value),
)
const searchFailed = computed(() => searchScope.value === 'page' && !error.value)

const describe = (row: Record<string, unknown>, otherName: unknown = searchTitles.value[String(row.id)]) =>
  listedEntry(row, { titleKey: titleKey(), stateField: workflow.value?.field, otherName })
const selection = useListSelection(filteredRows, describe)
const { selected, allSelected, headerIndeterminate, toggleRow, toggleAll, entryOf, clear: clearSelection } = selection
const {
  scope: selectionScope,
  notice: selectNotice,
  said: selectSaid,
  reading: selectReading,
  run: selectAll,
  stop: stopSelecting,
} = useListSelectAll({
  collection: () => collection.value,
  locale: () => props.locale,
  verb,
  titleKey,
  describe,
  selection,
  total: () => total.value,
  shown: () => rows.value.length,
  paged: () => !showTree.value && searchScope.value === 'none',
  maxLimit: () => maxLimit.value,
})

type Marks = { countOpen: (ids: readonly string[]) => ShownFacts['open'] }
const tableRef = ref<Marks | null>(null)
const treeRef = ref<
  | (Marks & {
      load: (background?: boolean) => Promise<void>
      rowIds: () => string[]
      rowElement: (id: string) => HTMLElement | undefined
    })
  | null
>(null)
async function refresh() {
  invalidateSearch()
  await fetchRows()
  if (!error.value) clearSelection()
  await treeRef.value?.load()
  await trashCount.refresh()
}
const liveLabel = computed(() => {
  const live = workflow.value?.live
  const choice = statusChoices.value.find((c) => c.value === live)
  return choice ? (resolveLocalized(choice.label, lang.value) ?? String(live)) : t('tree.live')
})

const rowName = (id: string) => entryOf(id)?.name ?? (treeNames.value[id] || undefined)
const {
  busy: opsBusy,
  error: opsError,
  errorTone: opsErrorTone,
  locked,
  lockedReason,
  startError,
  leftOut,
  deleteOpen,
  deleteReport,
  deleteChanged,
  deleteName,
  deleteNameOf,
  checking,
  deleteConflicts,
  deleteFailures,
  deleteDone,
  askDelete,
  recheckDelete,
  confirmDelete,
  deleteFacts,
  publishFacts,
  steps: bulkSteps,
  step: bulkStep,
  notes: bulkNotes,
  offline: bulkOffline,
  publishLive,
  askStep,
  setStatus,
  publishOpen,
  publishIds,
  publishLocale,
  publishFailures,
  publishDone,
  publishUpdatedAt,
  publishName,
  confirmPublish,
} = useListBatchActions(
  collection,
  refresh,
  workflow,
  {
    nameOf: rowName,
    updatedAtOf: (id) => entryOf(id)?.updatedAt ?? null,
    stateOf: (id) => entryOf(id)?.state,
    copyOf: (id) => entryOf(id)?.workingCopy,
    total: () => entries.value,
    shownFacts: (ids) => ({
      elsewhere: ids.filter((id) => !selection.shows(id)).length,
      open: (showTree.value ? treeRef : tableRef).value?.countOpen(ids),
    }),
  },
  {
    open: (id) => void navigateTo(`/admin/${collection.value}/${id}${localeQuery.value}`),
    onStarted: () => clearSelection(),
  },
)
const { markers: scheduleMarkers } = useListSchedules(
  () => collection.value,
  () => filteredRows.value.map((row) => String(row.id)),
  () => props.locale,
)
const treeNames = ref<Record<string, string>>({})
const linkTo = (id: string, failures: readonly EntryFailure[]) =>
  failures.some((failure) => failure.id === id && failure.gone)
    ? {}
    : { to: `/admin/${collection.value}/${id}${localeQuery.value}` }
const publishEntries = computed(() =>
  publishIds.value.map((id) => ({
    id,
    name: publishName(id) ?? rowName(id) ?? t('common.untitled'),
    updatedAt: publishUpdatedAt(id),
    ...linkTo(id, publishFailures.value),
  })),
)
const deleteResult = computed(() =>
  deleteFailures.value.map((failure) => ({
    ...failure,
    name: deleteNameOf(failure.id) ?? t('common.untitled'),
    ...linkTo(failure.id, deleteFailures.value),
  })),
)
const leftOutEntries = computed(() => leftOut.value.map((entry) => ({ ...entry, ...linkTo(entry.id, []) })))
function askTreeDelete(ids: string[], name: string) {
  if (ids[0] !== undefined) treeNames.value = { [ids[0]]: name }
  deleteRow(ids)
}

const { duplicating, duplicatingId, canDuplicate, duplicate } = useDuplicateRecord(() => collection.value, {
  locale: () => props.locale,
  onGone: refresh,
})
const rowsBusy = computed(() => opsBusy.value || duplicating.value)

const resultsLabel = computed(() => t(`list.result_${pluralRule(lang.value, total.value)}`, { total: total.value }))
const searchLabel = computed(() => {
  if (searchScope.value === 'loading') return t('list.searchLoading', searchProgress.value)
  const n = filteredRows.value.length
  const form = pluralRule(lang.value, n)
  return t(
    searchAcross.value
      ? `list.searchResult_${form}`
      : searchFailed.value
        ? `list.searchHitsOnPage_${form}`
        : `list.searchHits_${form}`,
    { total: n },
  )
})
const srStatus = useListStatus({
  selected,
  clear: clearSelection,
  shows: [() => normalizeSearch(search.value), copiesOnly, () => props.locale, collection],
  listed: () => (showTree.value || searchScope.value === 'none' ? resultsLabel.value : searchLabel.value),
  busy: () =>
    duplicating.value ? t('duplicate.running') : checking.value ? t('list.checkingDelete') : selectSaid.value,
})

const root = ref<HTMLElement | null>(null)
const asking = ref(false)
const checkingId = ref<string>()
function rowIdsShown(): readonly string[] {
  return showTree.value ? (treeRef.value?.rowIds() ?? []) : filteredRows.value.map((row) => String(row.id))
}
const focus = useListFocusReturn({
  root,
  ids: rowIdsShown,
  row: (id) => (showTree.value ? treeRef.value?.rowElement(id) : undefined),
  selected,
  holding: () => asking.value || opsBusy.value || deleteOpen.value || publishOpen.value,
  heading: () => root.value?.querySelector<HTMLElement>('.admin-bar__title') ?? null,
})
function deleteRows(ids: string[]) {
  asking.value = true
  focus.acted(ids)
  void askDelete(ids, props.locale).finally(() => {
    asking.value = false
  })
}
function deleteRow(ids: string[]) {
  if (opsBusy.value) return
  checkingId.value = ids[0]
  focus.acted(ids)
  asking.value = true
  void askDelete(ids, props.locale).finally(() => {
    asking.value = false
    checkingId.value = undefined
  })
}
function setRowsStatus(live: boolean) {
  focus.acted([...selected])
  void setStatus([...selected], live, props.locale)
}
function stepRows(name: string) {
  focus.acted([...selected])
  void askStep([...selected], name, props.locale)
}
function clearRows() {
  clearSelection()
  focus.cleared()
}
function retrySelecting() {
  void selectAll()
  focus.settle()
}
useSelectionEscape(
  root,
  () => selected.size > 0 && !deleteOpen.value && !publishOpen.value,
  () => (selectReading.value ? stopSelecting() : clearRows()),
)

const held = () => selected.size > 0 || asking.value || rowsBusy.value || deleteOpen.value || publishOpen.value
useJobReload({
  collection: () => collection.value,
  holding: held,
  reload: (ended) =>
    focus.reloading(async () => {
      const free = () => !held()
      const used = await Promise.all([
        reloadQuietly(free),
        !ended || rereadSearch(free),
        treeRef.value?.load(true),
        trashCount.refresh(true),
      ])
      return used[0] && used[1]
    }),
})

watch([sort, page, chosenPerPage], fetchRows)

await fetchRows()
</script>

<template>
  <div ref="root" class="list">
    <KestrelAdminBar :title="title ?? pluralLabel">
      <KestrelUiButton
        v-if="canCreate"
        :to="`/admin/${collection}/new${localeQuery}`"
        variant="primary"
        size="md"
        icon="plus"
        class="list__new"
        >{{ newLabel }}</KestrelUiButton
      >
    </KestrelAdminBar>

    <div class="list__body">
      <KestrelCollectionListBar
        v-model:view="view"
        v-model:search="search"
        v-model:copies-only="copiesOnly"
        :collection="collection"
        :locale="locale"
        :has-tree="hasTree"
        :has-trash="hasTrash"
        :trash-count="trashCount.count.value"
      />

      <KestrelUiAlert v-if="error" variant="error" band class="list__error">
        <KestrelUiMessageLines :text="error" />
        <template #actions
          ><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="fetchRows">{{
            t('common.retry')
          }}</KestrelUiButton></template
        >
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
        :delete-blocked="lockedReason"
        @delete="askTreeDelete"
        @duplicate="duplicate"
      />

      <KestrelUiAlert v-if="!showTree && searchFailed" variant="warning" band class="list__error">
        <KestrelUiMessageLines :text="searchFailure" />
        <template #actions
          ><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="retrySearch">{{
            t('common.retry')
          }}</KestrelUiButton></template
        >
      </KestrelUiAlert>

      <KestrelSelectionNotice
        v-if="selectNotice"
        :notice="selectNotice"
        band
        class="list__error"
        @retry="retrySelecting"
      />

      <KestrelUiTableScroll v-if="!showTree" :label="pluralLabel">
        <KestrelCollectionListTable
          v-if="filteredRows.length > 0"
          ref="tableRef"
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
          :delete-blocked="lockedReason"
          @sort="setSort"
          @toggle-row="toggleRow"
          @toggle-all="toggleAll"
          @delete="deleteRow"
          @duplicate="duplicate"
        />

        <KestrelUiLoadingText
          v-if="searchAcross && filteredRows.length && searchScope === 'loading'"
          silent
          class="list__searching-more"
          aria-hidden="true"
          >{{ searchLabel }}</KestrelUiLoadingText
        >
        <p v-else-if="searchAcross && filteredRows.length" class="list__search-status" aria-hidden="true">
          {{ searchLabel }}
        </p>
        <KestrelUiLoadingText
          v-else-if="!filteredRows.length && !error && searchScope === 'loading'"
          silent
          class="list__searching"
          >{{ searchLabel }}</KestrelUiLoadingText
        >
        <KestrelUiEmptyState
          v-else-if="!filteredRows.length && !error && searchScope !== 'none'"
          icon="search"
          :title="t('list.noSearchMatch.title')"
          :description="
            searchScope === 'all'
              ? t('list.noSearchMatch.anyPage', { query: search.trim() })
              : t('list.noSearchMatch.desc', { query: search })
          "
        />
        <KestrelUiEmptyState
          v-else-if="!rows.length && !error"
          illustration
          :title="t(copiesOnly ? 'workingCopy.filterEmpty.title' : 'list.empty.title')"
          :description="
            copiesOnly
              ? t('workingCopy.filterEmpty.desc')
              : canCreate
                ? t('list.empty.desc', { name: pluralLabel })
                : undefined
          "
        >
          <template #action>
            <KestrelUiButton
              v-if="canCreate && !copiesOnly"
              :to="`/admin/${collection}/new${localeQuery}`"
              variant="secondary"
              icon="plus"
              class="list__new"
              >{{ newLabel }}</KestrelUiButton
            >
          </template>
        </KestrelUiEmptyState>
      </KestrelUiTableScroll>

      <KestrelCollectionListBulkBar
        v-if="selected.size"
        :count="selected.size"
        :scope="selectionScope"
        :has-workflow="!!workflow"
        :can-update="canBulkUpdate"
        :can-delete="canBulkDelete"
        :busy="opsBusy"
        :checking="checking && checkingId === undefined"
        :steps="bulkSteps"
        :locked="locked"
        @set-status="setRowsStatus"
        @step="stepRows"
        @delete="deleteRows([...selected])"
        @clear="clearRows"
        @select-all="selectAll"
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
        :changed="deleteChanged"
        :name="deleteName"
        :name-of="deleteNameOf"
        :facts="deleteFacts"
        :left-out="leftOutEntries"
        :busy="opsBusy"
        :error="opsError"
        :error-tone="opsErrorTone"
        :collection="collection"
        :conflicts="deleteConflicts"
        :failures="deleteResult"
        :done="deleteDone"
        :start-failure="startError"
        @update:open="deleteOpen = $event"
        @confirm="confirmDelete"
        @retry-pause="recheckDelete"
      />
      <KestrelCollectionPublishDialog
        :open="publishOpen"
        :entries="publishEntries"
        :locale="publishLocale"
        :busy="opsBusy"
        :failures="publishFailures"
        :done="publishDone"
        :step="
          bulkStep
            ? {
                action: bulkStep.label,
                name: bulkStep.transition.name,
                toLive: bulkStep.toLive,
                offLive: bulkStep.offLive,
                verb: bulkStep.verb,
                comment: bulkStep.transition.comment,
              }
            : undefined
        "
        :live="publishLive"
        :notes="bulkNotes"
        :facts="publishFacts"
        :left-out="leftOutEntries"
        :offline="bulkOffline"
        :start-failure="startError"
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
  .list__sr-status {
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
