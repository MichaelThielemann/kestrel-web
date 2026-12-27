<script setup lang="ts">
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { trashLocales, trashName, trashStatus } from '../utils/collection-trash'
import { statusLabel, type StatusChoice } from '../utils/workflow-status'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  items: CollectionTrashItem[]
  selected: Set<string>
  allSelected: boolean
  headerIndeterminate: boolean
  busy: boolean
  canRestore: boolean
  canPurge: boolean
  now: number
  fields?: Record<string, SerializedField>
  workflow?: Workflow
  statusChoices?: StatusChoice[]
  recordsActor?: boolean
  inUse?: ReadonlySet<string>
}>()
const emit = defineEmits<{
  toggleRow: [id: string, on: boolean]
  toggleAll: [on: boolean]
  restore: [ids: string[]]
  purge: [ids: string[]]
}>()

const { t, lang } = useT()
const { formatDateTime, formatDate } = useAdminFormat()
const DAY_MS = 86_400_000

const nameOf = (item: CollectionTrashItem) => trashName(item, t('common.untitled'), props.fields)
const deletedOn = (item: CollectionTrashItem) => formatDateTime(item.deletedAt)
const deletedBy = (item: CollectionTrashItem) => item.deletedBy.name ?? t('trash.deletedByUnknown')
const used = (item: CollectionTrashItem) => props.inUse?.has(item.id) === true
const expiresIn = (item: CollectionTrashItem) =>
  new Intl.RelativeTimeFormat(lang.value, { numeric: 'auto' }).format(
    Math.ceil((item.expiresAt - props.now) / DAY_MS),
    'day',
  )
const expiresOn = (item: CollectionTrashItem) => formatDate(item.expiresAt)
const status = (item: CollectionTrashItem) => {
  const value = trashStatus(item, props.workflow)
  return value === undefined
    ? undefined
    : { label: statusLabel(props.statusChoices ?? [], value, lang.value), live: value === props.workflow?.live }
}
const kindText = (item: CollectionTrashItem) =>
  item.kind === 'translation'
    ? t('trash.kindTranslation', { locale: (item.locale ?? '').toUpperCase() })
    : trashLocales(item).join(', ')
</script>

<template>
  <KestrelUiTable class="collection-trash-table" folds="container">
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
      <th class="ui-table__col--name" scope="col">{{ t('trash.colName') }}</th>
      <th class="collection-trash-table__col-wide" scope="col">{{ t('trash.colLanguages') }}</th>
      <th v-if="workflow" class="collection-trash-table__col-wide" scope="col">{{ t('list.col.workflow') }}</th>
      <th class="collection-trash-table__col-wide collection-trash-table__col-deleted" scope="col">
        {{ t('trash.colDeleted') }}
      </th>
      <th class="collection-trash-table__col-wide" scope="col">{{ t('trash.colExpires') }}</th>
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
            :aria-label="t('media.selection.selectItem', { name: nameOf(item) })"
            @update:model-value="(v) => emit('toggleRow', item.id, v)"
          />
        </td>
        <td>
          <KestrelRecordName :name="nameOf(item)" />
          <span class="collection-trash-table__line collection-trash-table__chips">
            <KestrelUiBadge v-if="item.kind === 'translation'" variant="warning">{{ kindText(item) }}</KestrelUiBadge>
            <template v-else>{{ kindText(item) }}</template>
            <KestrelUiBadge v-if="status(item)" :variant="status(item)?.live ? 'success' : 'muted'">{{
              status(item)?.label
            }}</KestrelUiBadge>
          </span>
          <span class="collection-trash-table__line collection-trash-table__line--deleted"
            >{{ t('trash.colDeleted') }}:
            <span class="collection-trash-table__date">{{ deletedOn(item) }}</span><template v-if="recordsActor">
              ({{ t('trash.deletedBy', { name: deletedBy(item) }) }})</template
            ></span
          >
          <span class="collection-trash-table__line"
            >{{ t('trash.colExpires') }}:
            <KestrelTrashExpiry
              :expires-at="item.expiresAt"
              :now="now"
              :in-use="used(item)"
              :label="expiresIn(item)"
              :date="expiresOn(item)"
              inline
          /></span>
        </td>
        <td class="collection-trash-table__col-wide">
          <KestrelUiBadge v-if="item.kind === 'translation'" variant="warning">{{ kindText(item) }}</KestrelUiBadge>
          <template v-else>{{ kindText(item) }}</template>
        </td>
        <td v-if="workflow" class="collection-trash-table__col-wide">
          <KestrelUiBadge v-if="status(item)" :variant="status(item)?.live ? 'success' : 'muted'">{{
            status(item)?.label
          }}</KestrelUiBadge>
          <KestrelUiEmptyText v-else as="span" />
        </td>
        <td class="collection-trash-table__col-wide collection-trash-table__col-deleted ui-table__cell--meta">
          <span class="collection-trash-table__date">{{ deletedOn(item) }}</span>
          <span v-if="recordsActor" class="collection-trash-table__by">{{
            t('trash.deletedBy', { name: deletedBy(item) })
          }}</span>
        </td>
        <td class="collection-trash-table__col-wide ui-table__cell--meta">
          <KestrelTrashExpiry
            :expires-at="item.expiresAt"
            :now="now"
            :in-use="used(item)"
            :label="expiresIn(item)"
            :date="expiresOn(item)"
          />
        </td>
        <td class="ui-table__col--actions">
          <div class="ui-table__actions">
            <KestrelUiButton
              v-if="canRestore"
              variant="ghost"
              size="sm"
              icon="rotate-ccw"
              :disabled="busy"
              :aria-label="t('trash.restoreItem', { name: nameOf(item) })"
              @click="emit('restore', [item.id])"
            />
            <KestrelUiButton
              v-if="canPurge"
              variant="danger-ghost"
              size="sm"
              icon="trash"
              :disabled="busy"
              :aria-label="t('trash.purgeItem', { name: nameOf(item) })"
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

.collection-trash-table__date {
  white-space: nowrap;
}
.collection-trash-table__by {
  display: block;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.collection-trash-table tbody tr.is-selected {
  @include mixins.selected-row;
}
.collection-trash-table__line {
  display: none;
  margin-block-start: var(--k-space-4);
  color: var(--k-text-muted);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
@container table-scroll (max-width: 48rem) {
  .collection-trash-table__col-deleted {
    display: none;
  }
  .collection-trash-table__line--deleted {
    display: block;
  }
}
@media (max-width: 48rem) {
  .collection-trash-table__col-wide {
    display: none;
  }
  .collection-trash-table__line {
    display: block;
  }
  .collection-trash-table__chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
  }
}
</style>
