<script setup lang="ts">
import { DELETE_STARTED_FIXES } from '../utils/media-removal'
import type { MediaTrashItem } from '#kestrel-admin/types/api'
import { folderOrigin } from '../utils/library'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  items: MediaTrashItem[]
  selected: Set<string>
  allSelected: boolean
  headerIndeterminate: boolean
  busy: boolean
  canRestore: boolean
  canPurge: boolean
  now: number
  inUse: ReadonlySet<string>
  purgeBlockedBy?: string
}>()
const emit = defineEmits<{
  toggleRow: [id: string, on: boolean]
  toggleAll: [on: boolean]
  restore: [ids: string[]]
  purge: [ids: string[]]
}>()

const { t, lang } = useT()
const { formatSize } = useAdminFormat()
const DAY_MS = 86_400_000

const { formatDateTime, formatDate } = useAdminFormat()
const shows = computed(() => ({
  trashed: props.items.every((item) => 'trashedAt' in item),
  expires: props.items.every((item) => 'expiresAt' in item),
}))
const trashedOn = (item: MediaTrashItem) => formatDateTime(item.trashedAt)
const expiresIn = (item: MediaTrashItem) => {
  const days = Math.ceil((item.expiresAt - props.now) / DAY_MS)
  return new Intl.RelativeTimeFormat(lang.value, { numeric: 'auto' }).format(days, 'day')
}
const expiresOn = (item: MediaTrashItem) => formatDate(item.expiresAt)
const origin = (item: MediaTrashItem) => folderOrigin(item.folder, t('media.topLevel'))
</script>

<template>
  <KestrelUiTable class="media-trash-table" folds="container">
    <template #head>
      <th class="ui-table__col--select" scope="col">
        <KestrelUiCheckbox
          standalone
          :model-value="allSelected"
          :indeterminate="headerIndeterminate"
          :aria-label="t('media.selection.selectAllPage')"
          @update:model-value="(v) => emit('toggleAll', v)"
        />
      </th>
      <th class="ui-table__col--name" scope="col">{{ t('media.colName') }}</th>
      <th class="media-trash-table__col-wide media-trash-table__col-folder" scope="col">
        {{ t('media.trash.colOrigin') }}
      </th>
      <th v-if="shows.trashed" class="media-trash-table__col-wide" scope="col">{{ t('media.trash.colTrashed') }}</th>
      <th v-if="shows.expires" class="media-trash-table__col-wide" scope="col">{{ t('media.trash.colExpires') }}</th>
      <th class="ui-table__col--actions" scope="col">
        <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
      </th>
    </template>
    <template #body>
      <tr v-for="item in items" :key="item.id" :class="{ 'is-selected': selected.has(item.id) }">
        <td class="ui-table__col--select">
          <KestrelUiCheckbox
            standalone
            :model-value="selected.has(item.id)"
            :aria-label="t('media.selection.selectItem', { name: item.filename })"
            @update:model-value="(v) => emit('toggleRow', item.id, v)"
          />
        </td>
        <td>
          <span class="media-trash-table__name">
            <KestrelMediaThumb class="media-trash-table__icon" :path="null" :content-type="item.contentType" />
            <KestrelRecordName class="media-trash-table__file" :name="item.filename" file />
          </span>
          <span class="media-trash-table__size">{{ formatSize(item.size) }}</span>
          <KestrelUiFailureLines
            v-if="item.deleteStarted"
            class="media-trash-table__started"
            :cause="t('media.trash.deleteStarted')"
            :fix="t(DELETE_STARTED_FIXES[inUse.has(item.id) ? 'fixInUse' : 'fix'])"
          />
          <span class="media-trash-table__line media-trash-table__line--folder"
            >{{ t('media.trash.colOrigin') }}: {{ origin(item) }}</span
          >
          <span v-if="shows.expires" class="media-trash-table__line"
            >{{ t('media.trash.colExpires') }}:
            <KestrelTrashExpiry
              :expires-at="item.expiresAt"
              :begun="item.deleteStarted"
              :now="now"
              :in-use="inUse.has(item.id)"
              :label="expiresIn(item)"
              :date="expiresOn(item)"
              inline
          /></span>
        </td>
        <td class="media-trash-table__col-wide media-trash-table__col-folder ui-table__cell--meta">
          {{ origin(item) }}
        </td>
        <td v-if="shows.trashed" class="media-trash-table__col-wide media-trash-table__col-date ui-table__cell--meta">
          {{ trashedOn(item) }}
        </td>
        <td v-if="shows.expires" class="media-trash-table__col-wide ui-table__cell--meta">
          <KestrelTrashExpiry
            :expires-at="item.expiresAt"
            :begun="item.deleteStarted"
            :now="now"
            :in-use="inUse.has(item.id)"
            :label="expiresIn(item)"
            :date="expiresOn(item)"
          />
        </td>
        <td class="ui-table__col--actions">
          <div class="ui-table__actions">
            <KestrelUiButton
              v-if="canRestore && !item.deleteStarted"
              variant="ghost"
              size="sm"
              icon="rotate-ccw"
              :disabled="busy"
              :aria-label="t('media.trash.restoreItem', { name: item.filename })"
              @click="emit('restore', [item.id])"
            />
            <KestrelUiButton
              v-else-if="canRestore"
              variant="ghost"
              size="sm"
              icon="rotate-ccw"
              disabled
              aria-hidden="true"
              tabindex="-1"
              class="ui-table__action-gap"
            />
            <KestrelUiButton
              v-if="canPurge"
              variant="danger-ghost"
              size="sm"
              icon="trash"
              :disabled="busy"
              :aria-disabled="purgeBlockedBy ? true : undefined"
              :aria-describedby="purgeBlockedBy"
              :aria-label="t('media.trash.purgeItem', { name: item.filename })"
              @click="emit('purge', [item.id])"
            />
          </div>
        </td>
      </tr>
    </template>
  </KestrelUiTable>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-trash-table__name {
  @include mixins.first-line-row(auto minmax(0, 1fr), '.media-trash-table__file');
  column-gap: var(--k-space-6);
}
.media-trash-table__icon {
  flex: 0 0 auto;
  width: var(--k-leading-md);
  height: var(--k-leading-md);
  border-radius: var(--k-radius-sm);
}
.media-trash-table__icon :deep(svg) {
  width: var(--k-icon-sm);
  height: var(--k-icon-sm);
}
.media-trash-table__col-date {
  white-space: nowrap;
}
.media-trash-table__col-folder {
  min-inline-size: 7rem;
}
.media-trash-table tbody tr.is-selected {
  @include mixins.selected-row;
}
.media-trash-table__size,
.media-trash-table__started,
.media-trash-table__line {
  display: block;
  margin-block-start: var(--k-space-4);
  padding-inline-start: calc(var(--k-leading-md) + var(--k-space-6));
  color: var(--k-text-muted);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.media-trash-table__started {
  color: var(--k-text-secondary);
}
.media-trash-table__line {
  display: none;
}
@container table-scroll (max-width: 48rem) {
  .media-trash-table__col-folder {
    display: none;
  }
  .media-trash-table__line--folder {
    display: block;
  }
}
@media (max-width: 48rem) {
  .media-trash-table__col-wide {
    display: none;
  }
  .media-trash-table__line {
    display: block;
  }
}
</style>
