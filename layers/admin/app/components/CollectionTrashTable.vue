<script setup lang="ts">
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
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
  workflow?: Workflow
  statusChoices?: StatusChoice[]
  recordsActor?: boolean
}>()
const emit = defineEmits<{ toggleRow: [id: string, on: boolean]; toggleAll: [on: boolean]; restore: [ids: string[]]; purge: [ids: string[]] }>()

const { t, lang } = useT()
const { formatDateTime, formatDate } = useAdminFormat()
const DAY_MS = 86_400_000

const nameOf = (item: CollectionTrashItem) => trashName(item, t('common.untitled'))
const deletedOn = (item: CollectionTrashItem) => formatDateTime(item.deletedAt)
const deletedBy = (item: CollectionTrashItem) => item.deletedBy.name ?? t('trash.deletedByUnknown')
const expired = (item: CollectionTrashItem) => item.expiresAt <= props.now
const expiresIn = (item: CollectionTrashItem) => new Intl.RelativeTimeFormat(lang.value, { numeric: 'auto' }).format(Math.ceil((item.expiresAt - props.now) / DAY_MS), 'day')
const expiresOn = (item: CollectionTrashItem) => formatDate(item.expiresAt)
const status = (item: CollectionTrashItem) => {
  const value = trashStatus(item, props.workflow)
  return value === undefined ? undefined : { label: statusLabel(props.statusChoices ?? [], value, lang.value), live: value === props.workflow?.live }
}
const kindText = (item: CollectionTrashItem) => (item.kind === 'translation' ? t('trash.kindTranslation', { locale: (item.locale ?? '').toUpperCase() }) : trashLocales(item).join(', '))
</script>

<template>
  <KestrelUiTable class="collection-trash-table">
    <template #head>
      <th class="ui-table__col--select" scope="col">
        <KestrelUiCheckbox standalone :model-value="allSelected" :indeterminate="headerIndeterminate" :aria-label="t('media.selection.selectAllPage')"
          @update:model-value="(v) => emit('toggleAll', v)" />
      </th>
      <th scope="col">{{ t('trash.colName') }}</th>
      <th class="collection-trash-table__col-wide" scope="col">{{ t('trash.colLanguages') }}</th>
      <th v-if="workflow" class="collection-trash-table__col-wide" scope="col">{{ t('list.col.workflow') }}</th>
      <th class="collection-trash-table__col-wide" scope="col">{{ t('trash.colDeleted') }}</th>
      <th class="collection-trash-table__col-wide" scope="col">{{ t('trash.colExpires') }}</th>
      <th class="ui-table__col--actions" scope="col"><span class="ui-table__vh">{{ t('a11y.rowActions') }}</span></th>
    </template>
    <template #body>
      <tr v-for="item in items" :key="item.id" :class="{ 'is-selected': selected.has(item.id) }">
        <td class="ui-table__col--select">
          <KestrelUiCheckbox standalone :model-value="selected.has(item.id)" :aria-label="t('media.selection.selectItem', { name: nameOf(item) })"
            @update:model-value="(v) => emit('toggleRow', item.id, v)" />
        </td>
        <td>
          <span class="collection-trash-table__name">{{ nameOf(item) }}</span>
          <span class="collection-trash-table__line collection-trash-table__chips">
            <KestrelUiBadge v-if="item.kind === 'translation'" variant="warning">{{ kindText(item) }}</KestrelUiBadge>
            <template v-else>{{ kindText(item) }}</template>
            <KestrelUiBadge v-if="status(item)" :variant="status(item)?.live ? 'success' : 'muted'">{{ status(item)?.label }}</KestrelUiBadge>
          </span>
          <span class="collection-trash-table__line">{{ t('trash.colDeleted') }}: {{ deletedOn(item) }}<template v-if="recordsActor"> ({{ t('trash.deletedBy', { name: deletedBy(item) }) }})</template></span>
          <span class="collection-trash-table__line">{{ t('trash.colExpires') }}: <template v-if="expired(item)">{{ t('trash.expiresNext') }}</template><template v-else>{{ expiresIn(item) }} ({{ expiresOn(item) }})</template></span>
        </td>
        <td class="collection-trash-table__col-wide">
          <KestrelUiBadge v-if="item.kind === 'translation'" variant="warning">{{ kindText(item) }}</KestrelUiBadge>
          <template v-else>{{ kindText(item) }}</template>
        </td>
        <td v-if="workflow" class="collection-trash-table__col-wide">
          <KestrelUiBadge v-if="status(item)" :variant="status(item)?.live ? 'success' : 'muted'">{{ status(item)?.label }}</KestrelUiBadge>
          <template v-else>—</template>
        </td>
        <td class="collection-trash-table__col-wide">
          {{ deletedOn(item) }}
          <span v-if="recordsActor" class="collection-trash-table__by">{{ t('trash.deletedBy', { name: deletedBy(item) }) }}</span>
        </td>
        <td class="collection-trash-table__col-wide">
          <template v-if="expired(item)">{{ t('trash.expiresNext') }}</template>
          <KestrelUiTooltip v-else touch>
            <time :datetime="new Date(item.expiresAt).toISOString()" class="collection-trash-table__tip" tabindex="0">{{ expiresIn(item) }}</time>
            <template #content>{{ expiresOn(item) }}</template>
          </KestrelUiTooltip>
        </td>
        <td class="ui-table__col--actions">
          <div class="ui-table__actions">
            <KestrelUiButton v-if="canRestore" variant="ghost" size="sm" icon="rotate-ccw" :disabled="busy" :aria-label="t('trash.restoreItem', { name: nameOf(item) })" @click="emit('restore', [item.id])" />
            <KestrelUiButton v-if="canPurge" variant="danger-ghost" size="sm" icon="trash" :disabled="busy" :aria-label="t('trash.purgeItem', { name: nameOf(item) })" @click="emit('purge', [item.id])" />
          </div>
        </td>
      </tr>
    </template>
  </KestrelUiTable>
</template>

<style lang="scss" scoped>
.collection-trash-table__name {
  hyphens: auto;
  overflow-wrap: break-word;
}
.collection-trash-table__by {
  display: block;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.collection-trash-table__tip {
  text-decoration: underline dotted;
  text-underline-offset: var(--k-space-4);
}
@media (hover: hover) {
  .collection-trash-table tbody tr:not(.is-selected):hover > :is(.ui-table__col--select, .ui-table__col--actions) { background: linear-gradient(var(--k-bg-subtle), var(--k-bg-subtle)), var(--k-bg-canvas); }
}
.collection-trash-table tbody tr.is-selected > td { background: var(--k-accent-tint); }
.collection-trash-table tbody tr.is-selected > td:first-child { box-shadow: inset 2px 0 0 var(--k-accent); }
.collection-trash-table__line {
  display: none;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--k-space-6);
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
@media (max-width: 40rem) {
  .collection-trash-table__col-wide { display: none; }
  .collection-trash-table__line { display: flex; margin-block-start: var(--k-space-4); }
}
</style>
