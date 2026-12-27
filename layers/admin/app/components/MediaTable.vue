<script setup lang="ts">
import { useTooSmallId } from '../composables/useTooSmallId'
import { nameParts } from '../utils/name-parts'
import { altTextMissing, folderOrigin, itemKey, typeLabel, rovingTabindex, type LibraryItem } from '../utils/library'
import { isDisclosed, provenanceLabelKey, provenanceOrigin } from '../utils/provenance'
import { isPickGated } from '../utils/media-insert'
import { fileChip } from '../utils/variant-state'
import { matchesMediaAccept } from '#kestrel-core/app/utils/media-accept'
import { dimensionsLabel } from '../utils/media-crop'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { VariantWatchEntry } from '../composables/useVariantWatch'
import type { MenuItem } from '../utils/ops'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { textHit } from '../utils/text-hit'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { formatSize } = useAdminFormat()
const props = defineProps<{
  items: LibraryItem[]
  isSelected: (item: LibraryItem) => boolean
  dropTargetPath?: string | null
  sort?: string
  parentPath?: string | null
  showFolder?: boolean
  searchTerm?: string
  upLabel?: string
  pick?: boolean
  variantOverride?: ReadonlyMap<string, VariantWatchEntry>
  stalledIds?: ReadonlySet<string>
  storedIds?: ReadonlySet<string>
  acceptPatterns?: readonly string[] | null
  typeRefusedLabel?: string
  rovingKey?: string | null
  checkboxes?: boolean
  selecting?: boolean
  isSelectable?: (item: LibraryItem) => boolean
  allSelected?: boolean
  someSelected?: boolean
  tileMenu?: MenuItem[] | null
  usageOf?: (id: string) => number | null
  usagePending?: boolean
}>()
const emit = defineEmits<{
  navigate: [string]
  select: [LibraryItem, { toggle: boolean; range: boolean }]
  selectAll: [boolean]
  open: [LibraryItem, pointer?: boolean]
  dragstart: [LibraryItem, DragEvent]
  dragend: []
  sort: [string]
  tileMenu: [LibraryItem, string]
}>()
const ariaSort = (field: string): 'ascending' | 'descending' | 'none' =>
  props.sort === field ? 'ascending' : props.sort === `-${field}` ? 'descending' : 'none'
const mods = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => ({
  toggle: e.ctrlKey || e.metaKey,
  range: e.shiftKey,
})
const tabindexFor = (key: string) => rovingTabindex(key, props.rovingKey)
const smallId = useTooSmallId()
const hasCheckbox = (item: LibraryItem) => props.checkboxes === true && (props.isSelectable?.(item) ?? true)
const name = (item: LibraryItem) => (item.type === 'folder' ? item.folder.name : item.file.filename)
const MENU_KEYS = new Set([' ', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])
function keepMenuKeys(e: KeyboardEvent) {
  if (MENU_KEYS.has(e.key)) e.stopPropagation()
}

function onFolder(item: LibraryItem, path: string, e: MouseEvent | KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || (props.selecting && e instanceof MouseEvent))
    emit('select', item, mods(e))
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
function onFile(item: LibraryItem, e: MouseEvent | KeyboardEvent) {
  if (blockedFile(item) || (e.detail > 1 && !props.pick)) return
  emit('select', item, mods(e))
}
function onFileOpen(item: LibraryItem, pointer = false) {
  if (blockedFile(item)) return
  emit('open', item, pointer)
}
const chipFor = (f: MediaItem) => fileChip(f, props.variantOverride?.get(f.id), props.stalledIds?.has(f.id) === true)
const folderLabel = (f: MediaItem) => folderOrigin(f.folder, t('media.topLevel'))
const { formatDateTime } = useAdminFormat()
const { seesMediaField } = useSeenFields()
const showsUploaded = computed(() => seesMediaField('createdAt'))
const uploaded = (f: MediaItem) => (f.createdAt ? formatDateTime(f.createdAt) : '')
const showsOrigin = (f: MediaItem) => !props.pick && 'provenance' in f && isDisclosed(f.provenance)
const badge = (f: MediaItem) => t(provenanceLabelKey(provenanceOrigin(f.provenance)))
</script>

<template>
  <KestrelUiTable class="media-table" folds="container">
    <template #head>
      <th v-if="checkboxes" class="ui-table__col--select" scope="col">
        <KestrelUiCheckbox
          standalone
          :model-value="!!allSelected"
          :indeterminate="!!someSelected"
          :aria-label="t('media.selection.selectAllPage')"
          @update:model-value="(v) => emit('selectAll', v)"
        />
      </th>
      <th class="ui-table__col--name" scope="col" :aria-sort="ariaSort('filename')">
        <KestrelUiTableSort field="filename" :sort="sort ?? ''" @sort="emit('sort', $event)">{{
          t('media.colName')
        }}</KestrelUiTableSort>
      </th>
      <th v-if="showFolder" class="media-table__col-folder" scope="col">{{ t('media.colFolder') }}</th>
      <th class="media-table__col-type" scope="col">{{ t('media.colType') }}</th>
      <th class="media-table__col-size" data-numeric scope="col" :aria-sort="ariaSort('size')">
        <KestrelUiTableSort field="size" :sort="sort ?? ''" @sort="emit('sort', $event)">{{
          t('media.colSize')
        }}</KestrelUiTableSort>
      </th>
      <th v-if="usageOf" class="media-table__col-usage" scope="col">{{ t('media.usage.column') }}</th>
      <th class="media-table__col-dimensions" data-numeric scope="col">{{ t('media.colDimensions') }}</th>
      <th v-if="showsUploaded" class="media-table__col-uploaded" scope="col" :aria-sort="ariaSort('createdAt')">
        <KestrelUiTableSort field="createdAt" :sort="sort ?? ''" @sort="emit('sort', $event)">{{
          t('media.colUploaded')
        }}</KestrelUiTableSort>
      </th>
      <th v-if="tileMenu?.length" class="ui-table__col--actions" scope="col">
        <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
      </th>
    </template>
    <template #body>
      <tr
        v-if="parentPath != null"
        class="media-table__row media-table__row--up"
        data-test="row-folder-up"
        :data-drop-folder="parentPath"
        :class="{ 'is-drop-target': parentPath === dropTargetPath }"
        data-roving-key="up"
        :tabindex="tabindexFor('up')"
        :aria-label="upLabel"
        @click="emit('navigate', parentPath)"
        @keydown.enter.space.prevent="emit('navigate', parentPath)"
      >
        <td v-if="checkboxes" class="ui-table__col--select"></td>
        <td>
          <span class="media-table__up"
            ><KestrelUiIcon name="folder-up" :size="16" aria-hidden="true" />{{ upLabel }}</span
          >
        </td>
        <td v-if="showFolder" class="media-table__col-folder"><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
        <td class="media-table__col-type">{{ t('media.typeFolder') }}</td>
        <td class="media-table__col-size" data-numeric><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
        <td v-if="usageOf" class="media-table__col-usage"><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
        <td class="media-table__col-dimensions" data-numeric><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
        <td v-if="showsUploaded" class="media-table__col-uploaded">
          <KestrelUiEmptyText as="span" aria-hidden="true" />
        </td>
        <td v-if="tileMenu?.length"></td>
      </tr>
      <tr
        v-for="item in items"
        :key="itemKey(item)"
        class="media-table__row"
        :class="{
          'is-selected': isSelected(item),
          'is-drop-target': item.type === 'folder' && item.folder.path === dropTargetPath,
          'is-blocked': item.type === 'file' && blockedFile(item),
        }"
        :aria-disabled="(item.type === 'file' && blockedFile(item)) || undefined"
        :data-roving-key="itemKey(item)"
        :tabindex="tabindexFor(itemKey(item))"
        :aria-describedby="item.type === 'file' ? smallId(item.file) : undefined"
        :data-drop-folder="item.type === 'folder' ? item.folder.path : undefined"
        :data-file-id="item.type === 'file' ? item.file.id : undefined"
        :data-test="item.type === 'folder' ? `row-folder-${item.folder.path}` : `row-file-${item.file.id}`"
        draggable="true"
        @click="item.type === 'folder' ? onFolder(item, item.folder.path, $event) : onFile(item, $event)"
        @dblclick="item.type === 'file' && onFileOpen(item, true)"
        @keydown.enter.prevent="item.type === 'folder' ? onFolder(item, item.folder.path, $event) : onFileOpen(item)"
        @dragstart="(e) => emit('dragstart', item, e)"
        @dragend="emit('dragend')"
      >
        <td v-if="checkboxes" class="ui-table__col--select" @click.stop @dblclick.stop>
          <KestrelMediaItemCheck
            v-if="hasCheckbox(item)"
            :selected="isSelected(item)"
            :disabled="item.type === 'file' && blockedFile(item)"
            :label="t('media.selection.selectItem', { name: name(item) })"
            @select="(m) => emit('select', item, m)"
          />
        </td>
        <template v-if="item.type === 'folder'">
          <td>
            <span class="media-table__up media-table__up--folder"
              ><KestrelUiIcon name="folder" :size="16" aria-hidden="true" /><KestrelRecordName
                class="media-table__folder-name"
                :name="item.folder.name"
                file
                ><KestrelUiClipped wrap :text="item.folder.name"
                  ><template v-for="(part, n) in nameParts(item.folder.name)" :key="n"
                    >{{ part }}<wbr /></template></KestrelUiClipped></KestrelRecordName
            ></span>
          </td>
          <td v-if="showFolder" class="media-table__col-folder"><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
          <td class="media-table__col-type">{{ t('media.typeFolder') }}</td>
          <td class="media-table__col-size" data-numeric><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
          <td v-if="usageOf" class="media-table__col-usage"><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
          <td class="media-table__col-dimensions" data-numeric><KestrelUiEmptyText as="span" aria-hidden="true" /></td>
          <td v-if="showsUploaded" class="media-table__col-uploaded">
            <KestrelUiEmptyText as="span" aria-hidden="true" />
          </td>
          <td v-if="tileMenu?.length"></td>
        </template>
        <template v-else>
          <td>
            <KestrelRecordName class="media-table__name" :name="item.file.filename" file />
            <span v-if="showFolder" class="media-table__folder-line"
              ><KestrelUiClipped wrap :text="folderLabel(item.file)"
                ><bdi>{{ folderLabel(item.file) }}</bdi></KestrelUiClipped
              ></span
            >
            <span v-if="searchTerm && textHit(item.file, searchTerm)" class="media-table__hit" data-test="text-hit">{{
              t(`media.search.hit.${textHit(item.file, searchTerm)}`)
            }}</span>
            <span class="media-table__size-line">{{ formatSize(item.file.size) }}</span>
            <span v-if="showsUploaded" class="media-table__uploaded-line"
              >{{ t('media.colUploaded') }} {{ uploaded(item.file) }}</span
            >
            <KestrelMediaUsageMark
              v-if="usageOf"
              class="media-table__usage-line"
              :count="usageOf(item.file.id)"
              :pending="usagePending"
            />
            <span class="media-table__marks">
              <KestrelMediaAltMissing v-if="altTextMissing(item.file)" class="media-table__alt" />
              <KestrelMediaTooSmall :item="item.file" :note-id="smallId(item.file)" />
              <KestrelUiBadge v-if="showsOrigin(item.file)" class="media-table__ai">{{
                badge(item.file)
              }}</KestrelUiBadge>
              <span v-if="refusedFile(item)" class="media-table__processing">{{ typeRefusedLabel }}</span>
              <span v-else-if="gatedFile(item)" class="media-table__processing">{{ t('media.pick.processing') }}</span>
              <KestrelMediaTableVariant v-else-if="chipFor(item.file)" v-bind="chipFor(item.file)!" />
            </span>
          </td>
          <td v-if="showFolder" class="media-table__col-folder ui-table__cell--meta">
            <span class="media-table__folder"
              ><KestrelUiClipped wrap :text="folderLabel(item.file)"
                ><bdi>{{ folderLabel(item.file) }}</bdi></KestrelUiClipped
              ></span
            >
          </td>
          <td class="media-table__col-type">{{ typeLabel(item.file, t('media.typeFile')) }}</td>
          <td class="media-table__col-size" data-numeric>{{ formatSize(item.file.size) }}</td>
          <td v-if="usageOf" class="media-table__col-usage">
            <KestrelMediaUsageMark
              v-if="usagePending || usageOf(item.file.id) !== null"
              :count="usageOf(item.file.id)"
              :pending="usagePending"
            /><KestrelUiEmptyText v-else as="span" />
          </td>
          <td class="media-table__col-dimensions" data-numeric>
            <KestrelUiEmptyText as="span" :value="dimensionsLabel(item.file)" />
          </td>
          <td v-if="showsUploaded" class="media-table__col-uploaded ui-table__cell--meta">{{ uploaded(item.file) }}</td>
          <td v-if="tileMenu?.length" class="ui-table__col--actions" @click.stop @dblclick.stop @keydown="keepMenuKeys">
            <KestrelUiActionMenu
              :items="tileMenu"
              :label="t('media.menu.more', { name: item.file.filename })"
              :trigger-tabindex="tabindexFor(itemKey(item))"
              @select="(value: string) => emit('tileMenu', item, value)"
            />
          </td>
        </template>
      </tr>
    </template>
  </KestrelUiTable>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-table__row {
  cursor: pointer;
}
.media-table__row.is-selected {
  @include mixins.selected-row;
}
.media-table__row.is-drop-target {
  outline: 2px dashed var(--k-accent);
  outline-offset: calc(-1 * var(--k-focus-width));
  background: var(--k-bg-surface);
}
.media-table__row.is-blocked {
  cursor: not-allowed;
}
.media-table__row.is-blocked .media-table__name {
  opacity: 0.6;
}
.media-table__row:focus-visible {
  --_ring: var(--k-focus-ring);
  outline: none;
}
.media-table__row:focus-visible > td {
  box-shadow:
    inset 0 var(--k-focus-width) 0 var(--_ring),
    inset 0 calc(-1 * var(--k-focus-width)) 0 var(--_ring);
}
.media-table__row:focus-visible > td:first-child {
  box-shadow:
    inset var(--k-focus-width) 0 0 var(--_ring),
    inset 0 var(--k-focus-width) 0 var(--_ring),
    inset 0 calc(-1 * var(--k-focus-width)) 0 var(--_ring);
}
.media-table__row:focus-visible > td:last-child {
  box-shadow:
    inset calc(-1 * var(--k-focus-width)) 0 0 var(--_ring),
    inset 0 var(--k-focus-width) 0 var(--_ring),
    inset 0 calc(-1 * var(--k-focus-width)) 0 var(--_ring);
}
.media-table__hit {
  display: block;
  margin-block-start: var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
}
.media-table__folder {
  display: block;
  min-inline-size: 6rem;
  max-inline-size: 12rem;
}
.media-table__folder-line {
  display: none;
  margin-block-start: var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-muted);
}
.media-table__up {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-6);
  overflow-wrap: anywhere;
}
.media-table__up--folder {
  overflow-wrap: normal;
}
.media-table__folder-name {
  min-inline-size: 0;
}
.media-table__marks {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-4);
  margin-block-start: var(--k-space-4);
}
.media-table__marks:empty {
  display: none;
}
.media-table__col-size,
.media-table__col-dimensions,
.media-table__col-uploaded {
  white-space: nowrap;
}
td .media-table__usage-line {
  display: none;
}
.media-table__col-usage :deep(.media-usage-mark) {
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.media-table__size-line,
.media-table__uploaded-line {
  display: none;
  margin-block-start: var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-muted);
}
.media-table__processing {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
}
td > .media-table__up {
  display: flex;
}
td > .media-table__up--folder {
  inline-size: 12rem;
  min-inline-size: 100%;
}

@container media-items (max-width: 52rem) {
  .media-table__col-dimensions {
    display: none;
  }
}

@container media-items (max-width: 48rem) {
  .media-table__col-type,
  .media-table__col-folder {
    display: none;
  }
  .media-table__folder-line {
    display: block;
    inline-size: 0;
    min-inline-size: 100%;
  }
}

@container media-items (max-width: 40rem) {
  .media-table__col-uploaded,
  .media-table__col-usage {
    display: none;
  }
  .media-table__uploaded-line,
  td .media-table__usage-line {
    display: flex;
    margin-block-start: var(--k-space-4);
  }
  td > .media-table__up--folder {
    inline-size: 0;
  }
  .media-table__folder-name {
    flex: 1 1 0;
  }
}

@container media-items (max-width: 18rem) {
  .media-table__col-size {
    display: none;
  }
  .media-table__size-line {
    display: block;
  }
}
</style>
