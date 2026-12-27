<script setup lang="ts">
import { ref, computed, nextTick, onMounted, watch } from 'vue'
import type { RefreshPort } from '#kestrel-admin/actions/types'
import type { MediaTarget } from '../utils/media-capabilities'
import { itemKey, type LibraryItem } from '../utils/library'
import { isPickGated } from '../utils/media-insert'
import { acceptLabel, acceptTypeFilter } from '../utils/media-accept'
import { matchesMediaAccept, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { focusLost, gridCells, gridColumns } from '../composables/useMediaKeyboard'
import { onMediaChanged } from '../composables/useMediaChanges'
import { useMediaViewSwitch } from '../composables/useMediaViewSwitch'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useMediaDetail } from '#kestrel-admin/composables/useMediaDetail'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'
import { useFocusAfterQuestion } from '#kestrel-admin/composables/useFocusAfterQuestion'
import { useJobReload } from '#kestrel-admin/composables/useJobReload'
import { useMediaBulkActions } from '#kestrel-admin/composables/useMediaBulkActions'
import { useMediaCapabilities } from '#kestrel-admin/composables/useMediaCapabilities'
import { useMediaClicks } from '#kestrel-admin/composables/useMediaClicks'
import { useMediaFileLink } from '#kestrel-admin/composables/useMediaFileLink'
import { useMediaFocusReturn } from '#kestrel-admin/composables/useMediaFocusReturn'
import { useMediaIntake } from '#kestrel-admin/composables/useMediaIntake'
import { useMediaKeyboard } from '#kestrel-admin/composables/useMediaKeyboard'
import { useMediaPathPlacement } from '#kestrel-admin/composables/useMediaPathPlacement'
import { useMediaLibrary } from '#kestrel-admin/composables/useMediaLibrary'
import { useMediaLibraryDrag } from '#kestrel-admin/composables/useMediaLibraryDrag'
import { useMediaLibraryMenus } from '#kestrel-admin/composables/useMediaLibraryMenus'
import { useMediaLibrarySelection } from '#kestrel-admin/composables/useMediaLibrarySelection'
import { useMediaLibraryUploads } from '#kestrel-admin/composables/useMediaLibraryUploads'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { uploadQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { useMediaOps } from '#kestrel-admin/composables/useMediaOps'
import { useMediaPick } from '#kestrel-admin/composables/useMediaPick'
import { useMediaRename } from '#kestrel-admin/composables/useMediaRename'
import { useMediaTextSave } from '#kestrel-admin/composables/useMediaTextSave'
import { useMediaTrashCount } from '#kestrel-admin/composables/useMediaTrash'
import { useMediaUsage } from '#kestrel-admin/composables/useMediaUsage'
import { useMediaViewerState } from '#kestrel-admin/composables/useMediaViewerState'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  pick?: boolean
  multiple?: boolean
  accept?: MediaAccept
  initialFolder?: string
  initialSelected?: string[]
  title?: string
}>()
const emit = defineEmits<{ confirm: [string[]]; cancel: [] }>()

const lib = useMediaLibrary({
  urlSync: !props.pick,
  accept: props.accept,
  initialFolder: props.pick ? props.initialFolder : undefined,
})
const {
  folder,
  view,
  search,
  searchActive,
  searchListed,
  searchNamesOnly,
  sort,
  items: listedItems,
  files,
  parentPath,
  loading,
  error,
  allFolderPaths,
  counts: folderCounts,
  page,
  perPage,
  maxLimit,
  total,
  totalPages,
} = lib

const { t } = useT()
const usage = useMediaUsage(files)
const usageOf = computed(() => (usage.available.value ? usage.countOf : undefined))
const items = computed(() => listedItems.value.filter(usage.keeps))
const usagePending = computed(() => usage.state.value === 'loading')
const usageShown = computed(() =>
  usageOf.value && usage.filter.value !== 'all' ? items.value.filter((item) => item.type === 'file').length : undefined,
)
const deps = useActionDeps()
const mediaCaps = useMediaCapabilities()
const trashCount = useMediaTrashCount()

const mediaRefresh: RefreshPort = async () => {
  await Promise.all([lib.fetchLibrary(), mode === 'library' ? trashCount.refresh() : undefined])
}
const { busy: opsBusy, error: opError, errorTone: opErrorTone, port: opsPort } = useMediaOps()

const mediaLibraryRef = ref<HTMLElement | null>(null)
const usageHidesAll = computed(
  () =>
    usage.filter.value !== 'all' &&
    !usagePending.value &&
    files.value.length > 0 &&
    !items.value.some((item) => item.type === 'file'),
)
const defaultType = acceptTypeFilter(lib.acceptPatterns)
const typeChosen = computed(() => lib.typeFilter.value !== defaultType)
const typeEmpty = computed(
  () =>
    typeChosen.value &&
    !files.value.length &&
    !loading.value &&
    !error.value &&
    !(view.value === 'grid' && gridTileUploads.value.length),
)
function onResetFilters() {
  lib.setTypeFilter(defaultType)
  usage.setFilter('all')
  focusReturn.later(() => focusReturn.refocus())
}
const itemsRef = ref<HTMLElement | null>(null)
const listedIds = computed<ReadonlySet<string>>(() => new Set(files.value.map((f) => f.id)))
const mediaUploads = useMediaLibraryUploads({
  folder,
  view,
  files,
  listedIds,
  fetchLibrary: lib.fetchLibrary,
  t,
  root: mediaLibraryRef,
})
const {
  gridTileUploads,
  onDismissUpload: dismissUpload,
  previewFor,
  variantResults,
  stalledIds,
  limitError,
  track,
} = mediaUploads
useUnsavedGuard(
  () => mediaUploads.sending.value,
  () => uploadQuestion(t),
  { updateDrops: leavesContent },
)

const mode = !props.pick ? 'library' : props.multiple ? 'pick-multi' : 'pick-single'
const acceptPatterns = mode === 'library' ? null : lib.acceptPatterns
const acceptText = computed(() => (acceptPatterns ? acceptLabel(t, acceptPatterns) : ''))
const typeRefusedLabel = computed(() =>
  acceptPatterns ? t('media.pick.typeRefused', { types: acceptText.value }) : '',
)
const storedIds: ReadonlySet<string> = new Set(props.initialSelected ?? [])
const chosen = useMediaLibrarySelection({
  mode,
  items,
  initial: props.initialSelected,
  lib,
  usage,
  trash: () => mediaCaps.trash.value,
  isBlocked: (item) =>
    mode !== 'library' &&
    item.type === 'file' &&
    (!matchesMediaAccept(item.file.contentType, acceptPatterns) ||
      isPickGated(item.file.id, variantResults.value.get(item.file.id) ?? item.file, storedIds)),
})
const { selection, label: chosenLabel, notice: selectNotice } = chosen
const canDelete = (targets: readonly MediaTarget[]) =>
  mediaCaps.canDeleteTargets(targets) && chosen.fits('delete', targets)
const canMove = (targets: readonly MediaTarget[]) => mediaCaps.canMoveTargets(targets) && chosen.fits('move', targets)
const canHoldSelection = (item: LibraryItem) => mode === 'library' || item.type === 'file'
const columnShowsSelection = computed(
  () =>
    mode === 'library' &&
    detailWide.value &&
    selection.count.value === 1 &&
    detail.selected.value !== null &&
    !chosen.listsMore.value,
)
const showBar = computed(() => mode !== 'pick-single' && selection.count.value > 0 && !columnShowsSelection.value)

const pickState = useMediaPick({
  pick: props.pick === true,
  initialSelected: props.initialSelected ?? [],
  files,
  selection,
  fresh: variantResults,
  track,
  busy: () => opsBusy.value,
  onConfirm: (ids) => emit('confirm', ids),
})
const { selectedFileIds, hasBlockedSelection, confirming, refusal, failed: pickFailed } = pickState

function focusLibrary() {
  void nextTick(() => mediaLibraryRef.value?.focus())
}
const retrying = ref(false)
async function onRetryLoad() {
  retrying.value = true
  focusLibrary()
  try {
    await mediaRefresh()
  } finally {
    retrying.value = false
  }
}
const entered = ref(false)
watch(error, (failed) => {
  if (failed && (lib.loaded.value || entered.value))
    void nextTick(() => {
      if (focusLost()) mediaLibraryRef.value?.focus()
    })
})
function onDismissUpload(id: string) {
  dismissUpload(id)
  focusLibrary()
}
function onCloseUploads() {
  mediaUploads.clearFinished()
  focusLibrary()
}

const mediaTexts = useMediaTextSave({ deps, ops: opsPort, refresh: mediaRefresh })
const { question: textQuestion } = mediaTexts
const textQuestionShown = computed(() => (currentQuestion() === null ? textQuestion.value : null))
const {
  viewerOpen,
  viewerFile,
  viewerBusy,
  viewerError,
  viewerErrorTone,
  viewerGone,
  openViewer,
  closeViewer,
  onSaveViewer,
  onFramed,
  onReplaced,
  onGone,
} = useMediaViewerState({
  deps,
  ops: opsPort,
  refresh: mediaRefresh,
  texts: mediaTexts,
  opError,
  opErrorTone,
  saveFailed: () => t('mediaViewer.saveFailed'),
})

if (!props.pick) useMediaFileLink(openViewer)

const removal = useMediaBulkActions({
  deps: () => deps,
  ops: opsPort,
  refresh: mediaRefresh,
  files,
  folderCounts,
  inlineUndo: mode !== 'library',
  canDeleteTargets: canDelete,
  elsewhere: () => selection.filesElsewhere.value,
  onStarted: (ids) => {
    if (mode === 'library') selection.clear()
    else pickState.forget(ids)
  },
  onRemoved: (ids) => {
    pickState.forget(ids)
    detail.forget(ids)
  },
  onSettled: () => focusReturn.settle(),
  onRestored: (ids) => {
    focusReturn.restored(ids, true)
    detail.restored(ids)
  },
  onDeletedFromViewer: () => {
    closeViewer()
    focusReturn.toRoot()
  },
})
const askRemove = removal.askRemove
const removalHoldsUnsaved = computed(() => {
  const id = detail.file.value?.id
  return (
    detail.dirty.value && id !== undefined && (removal.state.value?.entries.some((entry) => entry.id === id) ?? false)
  )
})
const detail = useMediaDetail({
  enabled: mode === 'library',
  selection: { selectedItems: computed(() => (selection.elsewhere.value === 0 ? selection.selectedItems.value : [])) },
  files,
  deps,
  ops: opsPort,
  refresh: mediaRefresh,
  texts: mediaTexts,
  opError,
  opErrorTone,
  saveFailed: () => t('mediaViewer.saveFailed'),
})
useFocusAfterQuestion(
  () => textQuestionShown.value !== null,
  () => viewerBusy.value || detail.saving.value,
  { overDialog: true, fallback: goneFileField },
)
function goneFileField() {
  const view = viewerGone.value ? '.media-viewer' : detail.gone.value ? '.media-detail' : null
  const root = view === null ? null : document.querySelector(view)
  return root?.querySelector<HTMLElement>('[data-unsaved]') ?? root?.querySelector<HTMLElement>('[readonly]') ?? null
}
const detailWide = useMediaQuery('(min-width: 64rem)')
const headShowsTotal = computed(() => mode === 'library' && !!props.title && detailWide.value)
const detailOpen = ref(false)
watch(detailWide, (wide) => {
  detailOpen.value = !wide && detail.dirty.value && textQuestion.value === null
})
watch(textQuestion, (shown) => {
  if (!shown && !detailWide.value && detail.dirty.value) detailOpen.value = true
})
watch(
  () => removal.state.value !== null,
  (open) => {
    if (open) usage.refresh()
  },
)

const rovingKeys = computed(() => [...(parentPath.value != null ? ['up'] : []), ...items.value.map(itemKey)])
const itemByKey = computed(() => new Map(items.value.map((item) => [itemKey(item), item])))
const keyboard = useMediaKeyboard({
  root: itemsRef,
  keys: rovingKeys,
  selection,
  itemFor: (key) => itemByKey.value.get(key),
  columns: () => (view.value === 'grid' ? gridColumns(itemsRef.value?.querySelector('.media-grid')) : 1),
  cells: () => (view.value === 'grid' ? gridCells(itemsRef.value?.querySelector('.media-grid')) : rovingKeys.value),
  onDelete: (targets) => {
    void askRemove(targets)
  },
  onEscape: chosen.onEscape,
})
const focusReturn = useMediaFocusReturn({ root: mediaLibraryRef, keys: rovingKeys, keyboard })
onMediaChanged(async ({ restored }) => {
  await mediaRefresh()
  focusReturn.restored(restored)
})

const { onSelect, onOpenItem, onBackgroundClick } = useMediaClicks({
  mode,
  selection,
  showsDetail: () => detailWide.value,
  onChoose: pickState.resetNotice,
  open: openViewer,
})
function onBarClear() {
  selection.clearListed()
  void nextTick(() => {
    if (focusLost()) focusReturn.refocus()
  })
}
function onRetrySelecting() {
  void chosen.selectAll()
  focusReturn.settle()
}
const barProps = computed(() => ({
  label: chosenLabel.value,
  ...chosen.page.value,
  busy: opsBusy.value,
  files: selection.chosenFiles.value.size,
  scope: chosen.scope.value,
  usageFilter: usage.filter.value,
  trash: mediaCaps.trash.value,
  canMove: mode === 'library' && mediaCaps.canMoveTargets(selection.selectedItems.value),
  onMove: () => {
    moveTo.ask(selection.selectedItems.value)
  },
  canDelete: mediaCaps.canDeleteTargets(selection.selectedTargets()),
  canDetails: !detailWide.value && detail.selected.value !== null,
  onDetails: () => {
    detailOpen.value = true
  },
  onSelectAll: chosen.selectAll,
  onSelectPage: selection.selectAll,
  onClear: onBarClear,
  onKeydown: keyboard.onBarKeydown,
  onDelete: () => {
    void askRemove(selection.selectedTargets())
  },
}))

const intake = useMediaIntake({
  deps,
  ops: opsPort,
  refresh: mediaRefresh,
  folder,
  error,
  canUpload: () => mediaCaps.canUpload.value,
  canCreateFolder: () => mediaCaps.canCreateFolder.value,
  folderExists: (path) => folderCounts.value.has(path),
  ensureUploadLimit: mediaUploads.ensureUploadLimit,
  enqueueUploads: mediaUploads.enqueueUploads,
  accepts: acceptPatterns ? (file) => matchesMediaAccept(file.type, acceptPatterns) : undefined,
})
const { uploadOpen, newFolderOpen, pendingUploads, renamedFolders, existingFolders, folderFailure, uploadRefusal } =
  intake
watch([folder, lib.typeFilter], () => {
  intake.dismissRefusal()
  intake.dismissFolderFailure()
})
function onDismissRefusal() {
  intake.dismissRefusal()
  focusLibrary()
}
function onDismissFolderFailure() {
  intake.dismissFolderFailure()
  focusLibrary()
}

const {
  dragActive,
  dropFolder,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onItemDragStart,
  onItemDragEnd,
  moving,
  moveTo,
} = useMediaLibraryDrag({
  deps,
  ops: opsPort,
  refresh: mediaRefresh,
  selection,
  files: () => files.value,
  folders: () => allFolderPaths.value,
  currentFolder: () => folder.value,
  canMoveTargets: canMove,
  onDrop: (result) => {
    void intake.onDropResult(result)
  },
})

function onViewerDelete() {
  if (viewerFile.value) void askRemove([{ type: 'file', id: viewerFile.value.id }], 'viewer')
}

const { renameOpen, renameTarget, renameName, renameParent, openRename, closeRename, onConfirmRename } = useMediaRename(
  {
    deps,
    ops: opsPort,
    refresh: mediaRefresh,
    canRename: (item) => mediaCaps.canRenameTarget(item),
    editedFile: detail.editedName,
  },
)

const holding = () =>
  selection.count.value > 0 ||
  moveTo.question.value !== null ||
  [loading, opsBusy, viewerOpen, renameOpen, removal.open, detail.dirty].some((held) => held.value)
useJobReload({
  collection: () => 'media',
  holding,
  reload: async () => {
    await mediaRefresh()
    return true
  },
})

const { contextMenu, onContextMenu, onMenuSelect, tileMenu, onTileMenu } = useMediaLibraryMenus({
  mode,
  items: () => items.value,
  selection,
  caps: { ...mediaCaps, canMoveTargets: canMove, canDeleteTargets: canDelete },
  onMove: (targets) => {
    moveTo.ask(targets)
  },
  onDelete: (targets) => {
    void askRemove(targets)
  },
  onRename: openRename,
})

onMounted(() => {
  if (mode === 'library') void trashCount.refresh()
})
if (mode === 'library') useMediaViewSwitch(mediaLibraryRef, () => mediaLibraryRef.value)

const libraryEmpty = computed(
  () =>
    mode === 'library' &&
    lib.loaded.value &&
    !loading.value &&
    !error.value &&
    !searchActive.value &&
    folder.value === '' &&
    lib.typeFilter.value === 'all' &&
    listedItems.value.length === 0 &&
    !(view.value === 'grid' && gridTileUploads.value.length > 0),
)
const showList = computed(
  () =>
    items.value.length > 0 || parentPath.value != null || (view.value === 'grid' && gridTileUploads.value.length > 0),
)
const {
  besideFolders: pathBesideFolders,
  pathProps,
  trashEntry,
} = useMediaPathPlacement({
  folder,
  folders: allFolderPaths,
  foldersAvailable: lib.foldersAvailable,
  navigate: (path) => void lib.navigate(path),
  error: () => !!error.value,
  trashCount: () => (mode === 'library' && !props.title ? trashCount.count.value : null),
})

defineExpose({ clearSelection: selection.clearListed, sending: () => mediaUploads.sending.value })
</script>

<template>
  <section
    ref="mediaLibraryRef"
    class="media-library"
    tabindex="-1"
    @focusin="entered = true"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <KestrelMediaHead
      v-if="mode === 'library' && title"
      :title="title"
      :can-upload="mediaCaps.canUpload.value"
      :can-create-folder="mediaCaps.canCreateFolder.value"
      :disabled="!!error"
      :accept="lib.accept"
      :trash-count="error ? null : trashCount.count.value"
      :trash-to="trashCount.available.value ? trashEntry : undefined"
      :total="error || !headShowsTotal ? null : lib.rootTotal.value"
      @upload="intake.onUpload"
      @new-folder="intake.openNewFolder"
    />
    <div class="media-library__body">
      <KestrelMediaFolderTree
        v-if="lib.foldersAvailable.value"
        :counts="folderCounts"
        :folder="folder"
        :root-total="lib.rootTotal.value"
        :drop-target-path="dropFolder"
        :can-create-folder="mediaCaps.canCreateFolder.value"
        :disabled="!!error"
        @navigate="lib.navigate"
        @new-folder="intake.openNewFolder"
      >
        <template v-if="pathBesideFolders" #beside><KestrelMediaLibraryPath v-bind="pathProps" /></template>
      </KestrelMediaFolderTree>
      <div
        class="media-library__main"
        :class="{ 'media-library__main--tree': lib.foldersAvailable.value }"
        @click.self="onBackgroundClick"
      >
        <div class="media-library__tools">
          <KestrelMediaToolbar
            :split="mode !== 'library'"
            :view="view"
            :search="search"
            :disabled="!!error"
            :can-upload="mediaCaps.canUpload.value"
            :can-create-folder="mediaCaps.canCreateFolder.value"
            :type-filter="lib.typeFilter.value"
            :accept="lib.accept"
            :loading="loading && !error"
            :result-count="loading || error || libraryEmpty ? undefined : total + mediaUploads.unlistedDone.value"
            :root-total="folder === '' && !searchActive && !headShowsTotal ? lib.rootTotal.value : null"
            :searching="searchActive && searchListed"
            :names-only="searchActive && searchListed && searchNamesOnly"
            :quiet-count="mediaUploads.active.value"
            :hide-actions="mode === 'library' && !!title"
            :sort="sort"
            :usage-filter="usageOf ? usage.filter.value : null"
            :usage-page-only="totalPages > 1"
            :usage-shown="usageShown"
            :usage-listed="files.length"
            :usage-unavailable="usage.state.value === 'failed'"
            @update:view="lib.setView"
            @update:search="lib.setSearch"
            @update:type-filter="lib.setTypeFilter"
            @update:sort="lib.chooseSort"
            @update:usage-filter="usage.setFilter"
            @upload="intake.onUpload"
            @new-folder="intake.openNewFolder"
          >
            <template #path><KestrelMediaLibraryPath v-if="!pathBesideFolders" v-bind="pathProps" /></template>
          </KestrelMediaToolbar>
        </div>
        <KestrelUiLiveStatus :message="chosen.status.value" />
        <KestrelSelectionNotice
          v-if="selectNotice"
          :notice="selectNotice"
          data-test="media-select-notice"
          @retry="onRetrySelecting"
        />
        <KestrelMediaUploadRefused
          v-if="uploadRefusal"
          :key="uploadRefusal.id"
          :refusal="uploadRefusal"
          :types="acceptText"
          @dismiss="onDismissRefusal"
        />
        <KestrelUiAlert
          v-if="folderFailure && !uploadOpen"
          :variant="folderFailure.tone ?? 'error'"
          data-test="media-folder-failure"
        >
          <div class="media-library__dismissible">
            <KestrelUiMessageLines :text="folderFailure.text" /><KestrelUiDismissButton
              @dismiss="onDismissFolderFailure"
            />
          </div>
        </KestrelUiAlert>
        <KestrelMediaUndoNotice
          v-if="mode !== 'library'"
          :notice="removal.undoNotice.value"
          @dismiss="removal.dismissUndo"
        />
        <KestrelPauseAlert
          id="media-usage-failed"
          files
          :pause="usage.pause.value"
          :text="usageOf && usage.state.value === 'failed' ? usage.failure.value : null"
          data-test="media-usage-failed"
          @again="usage.refresh"
        >
          <template #actions
            ><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="usage.refresh">{{
              t('media.usage.retry')
            }}</KestrelUiButton></template
          >
        </KestrelPauseAlert>
        <KestrelUiMenu :items="contextMenu" @select="onMenuSelect">
          <div
            ref="itemsRef"
            class="media-library__items"
            :class="{ 'media-library__items--flush': view === 'table' }"
            @click.self="onBackgroundClick"
            @contextmenu.capture="onContextMenu"
            @keydown="keyboard.onKeydown"
            @focusin="keyboard.onFocusin"
          >
            <KestrelUiAlert v-if="error" variant="error">
              <KestrelUiMessageLines :text="error" />
              <template v-if="lib.loadFailed.value" #actions
                ><KestrelUiButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon="rotate-cw"
                  :loading="retrying"
                  data-test="media-retry"
                  @click="onRetryLoad"
                  >{{ t('common.retry') }}</KestrelUiButton
                ></template
              >
            </KestrelUiAlert>
            <template v-else>
              <KestrelMediaNoResults
                v-if="usageHidesAll"
                :usage-filter="usage.filter.value"
                :usage-unknown="usage.state.value === 'failed'"
                :type-filter="lib.typeFilter.value"
                :query="search.trim()"
                resettable
                data-test="media-usage-empty"
                @reset="onResetFilters"
              />
              <KestrelMediaNoResults
                v-else-if="typeEmpty"
                :type-filter="lib.typeFilter.value"
                :query="search.trim()"
                resettable
                @reset="onResetFilters"
              />
              <KestrelMediaGrid
                v-if="showList && view === 'grid'"
                :items="items"
                :is-selected="selection.isSelected"
                :drop-target-path="dropFolder"
                :parent-path="parentPath"
                :show-folder="searchActive"
                :search-term="searchActive && searchListed ? search : ''"
                :up-label="t('media.parentFolder')"
                :pick="pick"
                :uploads="gridTileUploads"
                :upload-preview="previewFor"
                :can-retry-upload="mediaUploads.canRetry"
                :variant-override="variantResults"
                :stalled-ids="stalledIds"
                :stored-ids="storedIds"
                :accept-patterns="acceptPatterns"
                :type-refused-label="typeRefusedLabel"
                :roving-key="keyboard.activeKey.value"
                :checkboxes="mode !== 'pick-single'"
                :selecting="mode === 'library' && selection.count.value > 0"
                :is-selectable="canHoldSelection"
                :tile-menu="tileMenu"
                :usage-of="usageOf"
                :usage-pending="usagePending"
                @navigate="lib.navigate"
                @select="onSelect"
                @open="onOpenItem"
                @dragstart="onItemDragStart"
                @dragend="onItemDragEnd"
                @dismiss-upload="onDismissUpload"
                @retry-upload="mediaUploads.retry"
                @tile-menu="onTileMenu"
              />
              <KestrelMediaTable
                v-else-if="showList"
                :items="items"
                :is-selected="selection.isSelected"
                :drop-target-path="dropFolder"
                :sort="sort"
                :parent-path="parentPath"
                :show-folder="searchActive"
                :up-label="t('media.parentFolder')"
                :pick="pick"
                :variant-override="variantResults"
                :stalled-ids="stalledIds"
                :stored-ids="storedIds"
                :accept-patterns="acceptPatterns"
                :type-refused-label="typeRefusedLabel"
                :roving-key="keyboard.activeKey.value"
                :checkboxes="mode !== 'pick-single'"
                :selecting="mode === 'library' && selection.count.value > 0"
                :is-selectable="canHoldSelection"
                :all-selected="selection.allSelected.value"
                :some-selected="selection.someSelected.value"
                :tile-menu="tileMenu"
                :usage-of="usageOf"
                :usage-pending="usagePending"
                @tile-menu="onTileMenu"
                @navigate="lib.navigate"
                @select="onSelect"
                @select-all="(on) => (on ? selection.selectAll() : selection.deselectAll())"
                @open="onOpenItem"
                @sort="lib.setSort"
                @dragstart="onItemDragStart"
                @dragend="onItemDragEnd"
              />
              <KestrelUiLoadingText
                v-if="loading && !files.length"
                class="media-library__empty"
                :class="{ 'media-library__empty--after': showList }"
                >{{ t('media.loading') }}</KestrelUiLoadingText
              >
              <KestrelUiLoadingText
                v-else-if="!items.length && listedItems.length && usagePending"
                class="media-library__empty"
                >{{ t('media.usage.loading') }}</KestrelUiLoadingText
              >
              <KestrelMediaEmpty
                v-else-if="libraryEmpty"
                :can-upload="mediaCaps.canUpload.value"
                :can-create-folder="mediaCaps.canCreateFolder.value"
                :accept="lib.accept"
                @upload="intake.onUpload"
                @new-folder="intake.openNewFolder"
              />
              <KestrelMediaNoResults
                v-else-if="
                  !items.length && !usageHidesAll && !typeEmpty && !(view === 'grid' && gridTileUploads.length)
                "
                :type-filter="lib.typeFilter.value"
                :query="search.trim()"
                :resettable="false"
              />
            </template>
          </div>
        </KestrelUiMenu>
        <KestrelMediaSelectionBar v-if="showBar" v-bind="barProps" />
        <KestrelCollectionListPager
          v-if="total > 0"
          :page="page"
          :total-pages="totalPages"
          :total="total"
          :per-page="perPage"
          :max-limit="maxLimit"
          @update:page="lib.setPage"
          @update:per-page="lib.setPerPage"
        />
        <p
          v-if="!mediaUploads.queue.value.length"
          class="media-library__follow-up"
          :class="{ 'media-library__follow-up--empty': !mediaUploads.followUp.value }"
          role="status"
        >
          {{ mediaUploads.followUp.value }}
        </p>
        <KestrelMediaUploadPanel
          v-else
          :items="mediaUploads.queue.value"
          :summary="mediaUploads.summary.value"
          :can-retry="mediaUploads.canRetry"
          :preview-for="previewFor"
          :variant-results="variantResults"
          :stalled-ids="stalledIds"
          :announcement="mediaUploads.announcement.value"
          @retry="mediaUploads.retry"
          @retry-failed="mediaUploads.retryFailed"
          @cancel="mediaUploads.cancel"
          @close="onCloseUploads"
        />
        <KestrelUiAlert v-if="limitError" variant="error"><KestrelUiMessageLines :text="limitError" /></KestrelUiAlert>
        <KestrelMediaPickBar
          v-if="pick"
          :count="selectedFileIds.length"
          :blocked="hasBlockedSelection"
          :busy="opsBusy"
          :confirming="confirming"
          :refusal="refusal"
          :failed="pickFailed"
          @confirm="pickState.confirm"
          @cancel="emit('cancel')"
        />
        <KestrelMediaUploadDialog
          :open="uploadOpen"
          :uploads="pendingUploads"
          :renamed-folders="renamedFolders"
          :existing-folders="existingFolders"
          :error="folderFailure?.text"
          :tone="folderFailure?.tone"
          :folder="folder"
          :max-bytes="mediaUploads.maxUploadBytes.value"
          :max-pixels="mediaUploads.maxPixels.value"
          :refusal="uploadRefusal"
          :types="acceptText"
          @confirm="intake.onConfirmUpload"
          @update:open="intake.onUploadOpen"
        />
        <KestrelMediaNewFolderDialog
          v-model:open="newFolderOpen"
          :parent="folder"
          :busy="opsBusy"
          :error="opError"
          :tone="opErrorTone"
          @create="intake.onCreateFolder"
          @edit-name="intake.clearFolderError"
        />
        <KestrelMediaViewer
          :open="viewerOpen"
          :file="viewerFile"
          :can-save="mediaCaps.canEditFile.value"
          :can-delete="mediaCaps.canDeleteFile.value"
          :busy="viewerBusy"
          :error="viewerError"
          :error-tone="viewerErrorTone"
          :file-gone="viewerGone"
          @update:open="
            (v) => {
              viewerOpen = v
            }
          "
          @save="onSaveViewer"
          @delete="onViewerDelete"
          @framed="onFramed"
          @replaced="onReplaced"
          @gone="onGone"
        />
        <KestrelUiAlert
          v-if="opError && !removal.open.value && !renameOpen && !viewerOpen && !newFolderOpen && !detail.error.value"
          :variant="opErrorTone ?? 'error'"
          ><KestrelUiMessageLines :text="opError"
        /></KestrelUiAlert>
        <KestrelMediaDeleteDialog
          :unsaved="removalHoldsUnsaved"
          :state="removal.state.value"
          :busy="opsBusy"
          :error="opError"
          :start-failure="removal.startFailure.value"
          :undo="removal.heldUndo.value"
          @confirm="removal.confirm"
          @cancel="removal.cancel"
          @undo="removal.undoHeld"
          @retry="removal.recheck"
          @again="removal.again"
        />
        <KestrelMediaMoveToDialog
          v-model:target="moveTo.target.value"
          :question="moveTo.question.value"
          :busy="opsBusy"
          :start-failure="moveTo.startFailure.value"
          @confirm="moveTo.confirm"
          @close="moveTo.close"
          @opener-gone="
            (e) => {
              e.preventDefault()
              focusReturn.settle()
            }
          "
        />
        <KestrelMediaMoveDialog
          :outcome="moving.outcome.value"
          :busy="opsBusy"
          @retry="moving.retry"
          @close="moving.close"
          @opener-gone="
            (e) => {
              e.preventDefault()
              focusReturn.settle()
            }
          "
        />
        <KestrelMediaRenameDialog
          :open="renameOpen"
          :name="renameName"
          :kind="renameTarget?.type"
          :parent="renameParent"
          :busy="opsBusy"
          :error="opError"
          :tone="opErrorTone"
          @rename="onConfirmRename"
          @edit-name="opsPort.setError?.(null)"
          @update:open="
            (v) => {
              if (!v) closeRename()
            }
          "
        />
      </div>
      <KestrelMediaDetailColumn
        v-if="mode === 'library'"
        v-model:open="detailOpen"
        :usage-said="!!usageOf && !!usage.pause.value"
        :file="detail.file.value"
        :wide="detailWide"
        :dirty="detail.dirty.value"
        :can-save="mediaCaps.canEditFile.value"
        :can-move="mediaCaps.canMoveFile.value"
        :can-delete="mediaCaps.canDeleteFile.value"
        :busy="detail.saving.value || opsBusy"
        :error="detail.error.value"
        :error-tone="detail.errorTone.value"
        :diverged="detail.diverged.value"
        :gone="detail.gone.value"
        :failed="!!error"
        :chosen="selection.count.value > 1 || selection.elsewhere.value > 0 ? chosenLabel : undefined"
        :draft="detail.draft.value"
        @save="detail.save"
        @discard="detail.discard"
        @move="detail.file.value && moveTo.ask([{ type: 'file', file: detail.file.value }])"
        @delete="detail.file.value && askRemove([{ type: 'file', id: detail.file.value.id }])"
        @open-viewer="detail.file.value && openViewer(detail.file.value)"
        @update:draft="detail.draft.value = $event"
      />
    </div>
    <KestrelMediaTextConflict v-if="textQuestionShown" :key="textQuestionShown.id" :question="textQuestionShown" />
    <KestrelMediaDropzone v-if="dragActive && dropFolder === null && !error && mediaCaps.canUpload.value" />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .media-library__main {
  @include mixins.list-body;
}
</style>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-library {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  background: var(--k-bg-surface);
}
.media-library__body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.media-library__main {
  min-width: 0;
}
.media-library__main > :not(.media-library__items) {
  flex: 0 0 auto;
}
.media-library__main > :not(.media-library__tools, .media-library__items, .list__pager, [role='toolbar']) {
  margin: var(--k-space-8) var(--k-space-8) 0;
}
.media-library__tools {
  @include mixins.list-bar;
  display: grid;

  > * {
    min-inline-size: 0;
  }
}
@media (max-width: 40rem) {
  .media-library__body {
    flex-direction: column;
  }
  .media-library__body > :deep(.media-folders) {
    padding: var(--k-space-8) var(--k-space-8) 0;
  }
  .media-library__body > :deep(.media-folders .media-pathbar__segments) {
    display: none;
  }
}
.media-library__items {
  container: media-items / inline-size;
  --media-library-pad: var(--k-space-8);
  --ui-table-sticky-top: calc(-1 * var(--media-library-pad));
  flex: 1 1 auto;
  min-height: min(10rem, 25svh);
  overflow: auto;
  padding: var(--media-library-pad);
}
.media-library__items--flush {
  --media-library-pad: 0px;
}
.media-library__items:not(.media-library__items--flush) ~ .list__pager {
  padding-inline: var(--k-space-8);
}
.media-library__items:not(.media-library__items--flush) > .ui-empty.media-library__empty {
  margin-block-start: 0;
  margin-inline: 0;
}
.media-library__items:has(~ [role='toolbar']) {
  min-height: 6rem;
}
.media-library__follow-up {
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text-secondary);
}
.media-library__main > .media-library__follow-up:not(.media-library__follow-up--empty) {
  margin-block-end: var(--k-space-8);
}
.media-library__main > .media-library__follow-up--empty {
  margin-block-start: 0;
}
.media-library__dismissible {
  @include mixins.first-line-row(minmax(0, 1fr) auto, ':first-child');
}
p.media-library__empty--after {
  padding-block: var(--k-space-16);
}
p.media-library__empty {
  padding: calc(var(--k-space-16) * 2) 0;
  text-align: center;
  justify-content: center;
}
</style>
