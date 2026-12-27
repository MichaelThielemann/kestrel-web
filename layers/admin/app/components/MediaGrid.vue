<script setup lang="ts">
import { useTooSmallId } from '../composables/useTooSmallId'
import { nameParts } from '../utils/name-parts'
import type { UploadItem } from '../composables/useMediaUpload'
import type { VariantWatchEntry } from '../composables/useVariantWatch'
import { itemKey, rovingTabindex, type LibraryItem } from '../utils/library'
import { isPickGated } from '../utils/media-insert'
import { matchesMediaAccept } from '#kestrel-core/app/utils/media-accept'
import { variantChip } from '../utils/variant-state'
import type { MenuItem } from '../utils/ops'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  items: LibraryItem[]
  isSelected: (item: LibraryItem) => boolean
  dropTargetPath?: string | null
  parentPath?: string | null
  showFolder?: boolean
  searchTerm?: string
  upLabel?: string
  uploads?: readonly UploadItem[]
  uploadPreview?: (id: string) => string | undefined
  canRetryUpload?: (item: UploadItem) => boolean
  variantOverride?: ReadonlyMap<string, VariantWatchEntry>
  stalledIds?: ReadonlySet<string>
  storedIds?: ReadonlySet<string>
  acceptPatterns?: readonly string[] | null
  typeRefusedLabel?: string
  pick?: boolean
  rovingKey?: string | null
  checkboxes?: boolean
  selecting?: boolean
  isSelectable?: (item: LibraryItem) => boolean
  tileMenu?: MenuItem[] | null
  usageOf?: (id: string) => number | null
  usagePending?: boolean
}>()
const emit = defineEmits<{
  navigate: [string]
  select: [LibraryItem, { toggle: boolean; range: boolean }]
  open: [LibraryItem, pointer?: boolean]
  dragstart: [LibraryItem, DragEvent]
  dragend: []
  dismissUpload: [string]
  retryUpload: [string]
  tileMenu: [LibraryItem, string]
}>()
const { t } = useT()
const { has: hasFeature } = useFeatures()
const mods = (e: MouseEvent) => ({ toggle: e.ctrlKey || e.metaKey, range: e.shiftKey })
const tabindexFor = (key: string) => rovingTabindex(key, props.rovingKey)
const smallId = useTooSmallId()
const hasCheckbox = (item: LibraryItem) => props.checkboxes === true && (props.isSelectable?.(item) ?? true)

function onFolder(item: LibraryItem, path: string, e: MouseEvent) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || props.selecting) emit('select', item, mods(e))
  else emit('navigate', path)
}
function gatedFile(item: LibraryItem): boolean {
  return (
    props.pick === true &&
    item.type === 'file' &&
    isPickGated(item.file.id, props.variantOverride?.get(item.file.id) ?? item.file, props.storedIds)
  )
}
function refusedFile(item: LibraryItem): boolean {
  return (
    props.pick === true &&
    item.type === 'file' &&
    !matchesMediaAccept(item.file.contentType, props.acceptPatterns ?? null)
  )
}
function blockedFile(item: LibraryItem): boolean {
  return (refusedFile(item) || gatedFile(item)) && !props.isSelected(item)
}
function onFile(item: LibraryItem, e: MouseEvent) {
  if (blockedFile(item) || (e.detail > 1 && !props.pick)) return
  emit('select', item, mods(e))
}
function onFileOpen(item: LibraryItem, pointer = false) {
  if (blockedFile(item)) return
  emit('open', item, pointer)
}
function uploadChipFor(upload: UploadItem) {
  return upload.result
    ? variantChip(props.variantOverride?.get(upload.result.id), props.stalledIds?.has(upload.result.id) === true)
    : null
}
function uploadProcessing(upload: UploadItem): boolean {
  const result = upload.result
  if (upload.status !== 'done' || !result) return false
  if (!hasFeature('images') || !result.contentType.startsWith('image/')) return false
  return props.variantOverride?.get(result.id)?.available !== true
}
</script>

<template>
  <ul class="media-grid" :class="{ 'is-selecting': selecting }">
    <li v-if="parentPath != null" class="media-grid__cell">
      <KestrelUiButton
        variant="bare"
        class="media-grid__tile media-grid__tile--folder"
        data-test="folder-up"
        data-roving-key="up"
        :tabindex="tabindexFor('up')"
        :data-drop-folder="parentPath"
        :class="{ 'is-drop-target': parentPath === dropTargetPath }"
        :aria-label="upLabel"
        @click="emit('navigate', parentPath)"
      >
        <span class="media-grid__thumb-wrap">
          <span class="media-grid__thumb media-grid__thumb--folder" aria-hidden="true"
            ><KestrelUiIcon name="folder-up" :size="40"
          /></span>
        </span>
        <span class="media-grid__name">{{ upLabel }}</span>
      </KestrelUiButton>
    </li>
    <template v-for="item in items" :key="itemKey(item)">
      <li v-if="item.type === 'folder'" class="media-grid__cell">
        <span v-if="hasCheckbox(item)" class="media-grid__check">
          <KestrelMediaItemCheck
            :selected="isSelected(item)"
            :label="t('media.selection.selectItem', { name: item.folder.name })"
            @select="(m) => emit('select', item, m)"
          />
        </span>
        <KestrelUiButton
          variant="bare"
          class="media-grid__tile media-grid__tile--folder"
          :data-test="`folder-${item.folder.path}`"
          :aria-pressed="isSelected(item)"
          :data-drop-folder="item.folder.path"
          :data-roving-key="itemKey(item)"
          :tabindex="tabindexFor(itemKey(item))"
          :class="{ 'is-selected': isSelected(item), 'is-drop-target': item.folder.path === dropTargetPath }"
          draggable="true"
          @click="onFolder(item, item.folder.path, $event)"
          @keydown.enter.prevent="emit('navigate', item.folder.path)"
          @dragstart="(e: DragEvent) => emit('dragstart', item, e)"
          @dragend="emit('dragend')"
        >
          <span class="media-grid__thumb-wrap">
            <span class="media-grid__thumb media-grid__thumb--folder" aria-hidden="true"
              ><KestrelUiIcon name="folder" :size="40"
            /></span>
          </span>
          <span class="media-grid__name"
            ><KestrelUiClipped wrap :focusable="false" :text="item.folder.name"
              ><template v-for="(part, n) in nameParts(item.folder.name)" :key="n"
                >{{ part }}<wbr /></template></KestrelUiClipped
          ></span>
        </KestrelUiButton>
      </li>
    </template>
    <li v-for="upload in uploads" :key="`upload:${upload.id}`" class="media-grid__cell">
      <KestrelMediaUploadTile
        :item="upload"
        :preview="uploadPreview?.(upload.id)"
        :chip-state="uploadChipFor(upload)?.state"
        :chip-stalled="uploadChipFor(upload)?.stalled"
        :chip-done="uploadChipFor(upload)?.done"
        :chip-total="uploadChipFor(upload)?.total"
        :processing="uploadProcessing(upload)"
        :retryable="canRetryUpload?.(upload)"
        @dismiss="emit('dismissUpload', $event)"
        @retry="emit('retryUpload', $event)"
      />
    </li>
    <template v-for="item in items" :key="itemKey(item)">
      <li v-if="item.type === 'file'" class="media-grid__cell">
        <span v-if="hasCheckbox(item)" class="media-grid__check">
          <KestrelMediaItemCheck
            :selected="isSelected(item)"
            :disabled="blockedFile(item)"
            :label="t('media.selection.selectItem', { name: item.file.filename })"
            @select="(m) => emit('select', item, m)"
          />
        </span>
        <KestrelUiButton
          variant="bare"
          class="media-grid__tile media-grid__tile--file"
          :data-test="`file-${item.file.id}`"
          :aria-pressed="isSelected(item)"
          :aria-disabled="blockedFile(item) || undefined"
          :aria-describedby="smallId(item.file)"
          :data-roving-key="itemKey(item)"
          :tabindex="tabindexFor(itemKey(item))"
          :data-file-id="item.file.id"
          :class="{ 'is-selected': isSelected(item), 'is-blocked': blockedFile(item) }"
          draggable="true"
          @click="onFile(item, $event)"
          @dblclick="onFileOpen(item, true)"
          @keydown.enter.prevent="onFileOpen(item)"
          @dragstart="(e: DragEvent) => emit('dragstart', item, e)"
          @dragend="emit('dragend')"
        >
          <KestrelMediaGridFile
            :file="item.file"
            :fresh="variantOverride?.get(item.file.id)"
            :stalled="stalledIds?.has(item.file.id)"
            :gated="gatedFile(item)"
            :refused="refusedFile(item) ? typeRefusedLabel : undefined"
            :pick="pick"
            :show-folder="showFolder"
            :search-term="searchTerm"
            :usage="usageOf ? usageOf(item.file.id) : undefined"
            :usage-pending="usagePending"
            :small-id="smallId(item.file)"
          />
        </KestrelUiButton>
        <span v-if="tileMenu?.length" class="media-grid__menu">
          <KestrelUiActionMenu
            :items="tileMenu"
            :label="t('media.menu.more', { name: item.file.filename })"
            :trigger-tabindex="tabindexFor(itemKey(item))"
            @select="(value: string) => emit('tileMenu', item, value)"
          />
        </span>
      </li>
    </template>
  </ul>
</template>

<style lang="scss" scoped>
.media-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
  gap: var(--k-space-10) var(--k-space-8);
  list-style: none;
  padding: 0;
  margin: 0;
}
.media-grid__cell {
  position: relative;
}
.media-grid__check,
.media-grid__menu {
  position: absolute;
  top: var(--k-space-4);
  left: var(--k-space-4);
  z-index: 1;
  display: inline-flex;
  background: var(--k-bg-surface);
  border-radius: var(--k-radius-md);
}
.media-grid__check {
  border-radius: var(--k-radius-sm);
  opacity: 0;
  transition: opacity var(--k-duration) var(--k-ease);
}
.media-grid__cell:hover .media-grid__check,
.media-grid__cell:focus-within .media-grid__check,
.media-grid__cell:has(.media-grid__tile[aria-pressed='true']) .media-grid__check,
.is-selecting .media-grid__check {
  opacity: 1;
}
@media (hover: none) {
  .media-grid__check {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .media-grid__check {
    transition: none;
  }
}
.media-grid__tile {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: var(--k-radius-md);
  background: transparent;
  color: var(--k-text);
  cursor: pointer;
  text-align: left;
}
.media-grid__tile:focus-visible {
  outline: var(--k-focus-width) solid var(--k-focus-ring);
  outline-offset: var(--k-space-4);
}
.media-grid__tile :deep(.media-grid__thumb-wrap) {
  border-radius: var(--k-radius-md);
  transition: box-shadow var(--k-duration) var(--k-ease);
}
@media (hover: hover) {
  .media-grid__tile:hover :deep(.media-grid__thumb-wrap) {
    box-shadow: 0 0 0 var(--k-line) var(--k-border-strong);
  }
}
.media-grid__tile[aria-pressed='true'] :deep(.media-grid__thumb-wrap) {
  box-shadow:
    0 0 0 var(--k-line) var(--k-bg-surface),
    0 0 0 calc(var(--k-line) + var(--k-line-strong)) var(--k-accent);
}
.media-grid__tile[aria-pressed='true']:focus-visible {
  outline-offset: var(--k-space-6);
}
.media-grid__tile.is-drop-target :deep(.media-grid__thumb-wrap) {
  outline: var(--k-line-strong) dashed var(--k-accent);
  outline-offset: calc(-1 * var(--k-line-strong));
  background: var(--k-accent-tint);
}
.media-grid__tile[aria-disabled='true'] {
  cursor: not-allowed;
}
.media-grid__tile[aria-disabled='true']
  :deep(:is(.media-grid__thumb, .media-grid__badge, .media-grid__name, .media-grid__folder)) {
  opacity: 0.6;
}
.media-grid__thumb-wrap {
  position: relative;
  width: 100%;
}
.media-grid__thumb {
  aspect-ratio: 4 / 3;
  width: 100%;
  border-radius: var(--k-radius-md);
  background: var(--k-bg-active);
  display: block;
}
.media-grid__thumb--folder {
  display: grid;
  place-items: center;
  color: var(--k-text-secondary);
}
.media-grid__name {
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
  overflow-wrap: anywhere;
}
</style>
