<script setup lang="ts">
import { titleText } from '#kestrel-core/app/utils/title-text'
import { sortDirection } from '../utils/list-query'
import { cellDisplay, columnLabel } from '../utils/list-cell'
import { boundaryCast } from '#kestrel/cast'
import type { ListColumn } from '../utils/list-columns'
import { statusLabel as labelOf } from '../utils/workflow-status'
import type { StatusChoice } from '../utils/workflow-status'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { MenuItem } from './ui/Menu.vue'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'
import { usePresenceMarks } from '#kestrel-admin/composables/usePresenceMarks'

const props = defineProps<{
  rows: Record<string, unknown>[]
  columns: ListColumn[]
  collection: string
  localeQuery: string

  locale?: string
  primaryLocale: string

  fallbackTitles?: Record<string, string>
  sort: string
  busy: boolean
  selected: Set<string>
  allSelected: boolean
  headerIndeterminate: boolean
  statusChoices: StatusChoice[]

  workflow?: Workflow
  schedules?: Record<string, { text: string, missed: boolean } | undefined>
  canDuplicate?: boolean
  duplicatingId?: string
  checkingId?: string
  staleIds?: ReadonlySet<string>
}>()
const emit = defineEmits<{
  sort: [key: string]
  toggleRow: [id: string, on: boolean]
  toggleAll: [on: boolean]
  delete: [ids: string[]]
  duplicate: [id: string]
}>()

const { t, lang } = useT()
const capabilities = useCapabilities()
const canEdit = computed(() => capabilities.hasVerb(props.collection, 'readAny'))
const canDelete = computed(() => capabilities.hasVerb(props.collection, 'delete'))
const working = (row: Record<string, unknown>) => props.duplicatingId === String(row.id) || props.checkingId === String(row.id)

const isPhone = useIsPhone()
const presence = usePresenceMarks(() => [{ collection: props.collection, ids: props.rows.map((row) => String(row.id)) }])

function overflowItems(row: Record<string, unknown>): MenuItem[] {
  return [
    ...(canDuplicateRow(row) ? [{ label: t('editor.duplicate'), value: 'duplicate', disabled: props.busy }] : []),
    ...(canDelete.value ? [{ label: t('common.delete'), value: 'delete', danger: true, disabled: props.busy }] : []),
  ]
}

function onOverflow(row: Record<string, unknown>, value: string) {
  if (value === 'duplicate') emit('duplicate', String(row.id))
  else if (value === 'delete') emit('delete', [String(row.id)])
}

const secondaryColumns = computed(() => props.columns.filter((c) => c.key !== 'title'))
const statusInSub = computed(() => secondaryColumns.value.some((column) => column.key === 'status'))

const colLabel = (col: ListColumn) => columnLabel(col, t)

function untranslated(row: Record<string, unknown>): boolean {
  if (!props.locale) return false
  const flags = boundaryCast<Record<string, boolean> | undefined>(row._translations, 'json')
  return flags ? flags[props.locale] === false : row.title == null
}

const canDuplicateRow = (row: Record<string, unknown>): boolean => props.canDuplicate === true && !untranslated(row)

function rowTitle(row: Record<string, unknown>): string {
  return titleText(row.title) || titleText(props.fallbackTitles?.[String(row.id)]) || t('common.untitled')
}
const rowLabel = (row: Record<string, unknown>) => rowTitle(row)
const isUntitledRow = (row: Record<string, unknown>) => !titleText(row.title) && !props.fallbackTitles?.[String(row.id)]

const fallbackLocale = (row: Record<string, unknown>) =>
  !row.title && props.fallbackTitles?.[String(row.id)] ? props.primaryLocale.toUpperCase() : ''

function statusLabel(value: unknown): string {
  return labelOf(props.statusChoices, String(value ?? props.workflow?.draft ?? ''), lang.value)
}
function cellText(c: ListColumn, row: Record<string, unknown>): string {
  const field = props.workflow?.field
  if (c.key === 'status' && field) return statusLabel(row[field])
  return cellDisplay(c, row, props.locale ?? props.primaryLocale, lang.value) || '—'
}

function isLiveRow(row: Record<string, unknown>): boolean {
  const field = props.workflow?.field
  return field !== undefined && row[field] === props.workflow?.live
}

function ariaSort(field: string): 'ascending' | 'descending' | 'none' {
  const dir = sortDirection(props.sort, field)
  return dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'
}
</script>

<template>
  <KestrelUiTable class="list-table" folds="md">
    <template #head>
      <th class="ui-table__col--select" scope="col">
        <KestrelUiCheckbox
          standalone
          :model-value="allSelected"
          :indeterminate="headerIndeterminate"
          :aria-label="t('list.selectAll')"
          @update:model-value="(v) => emit('toggleAll', v)"
        />
      </th>

      <th v-for="c in columns" :key="c.key" scope="col" :class="`list-table__col--${c.key}`" :aria-sort="c.sortable ? ariaSort(c.key) : undefined">
        <KestrelUiTableSort v-if="c.sortable" :field="c.key" :sort="sort" @sort="emit('sort', $event)">{{ colLabel(c) }}</KestrelUiTableSort>
        <span v-else>{{ colLabel(c) }}</span>
      </th>
      <th class="ui-table__col--actions" scope="col">
        <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
      </th>
    </template>
    <template #body>
      <tr v-for="row in rows" :key="String(row.id)" :class="{ 'ui-table__row--muted': untranslated(row), 'is-selected': selected.has(String(row.id)) }">
        <td class="ui-table__col--select">
          <KestrelUiCheckbox
            standalone
            :model-value="selected.has(String(row.id))"
            :aria-label="t('list.selectRow', { name: rowLabel(row) })"
            @update:model-value="(v) => emit('toggleRow', String(row.id), v)"
          />
        </td>
        <td v-for="c in columns" :key="c.key" :class="`list-table__col--${c.key}`">
          <template v-if="c.key === 'title'">
            <span :class="{ 'list-table__untitled': isUntitledRow(row) }">{{ rowTitle(row) }}</span>
            <KestrelUiTooltip v-if="fallbackLocale(row)" touch>
              <span class="list__badge" tabindex="0">{{ fallbackLocale(row) }}</span>
              <template #content>{{ t('list.missingTranslation') }}</template>
            </KestrelUiTooltip>
            <span v-else-if="untranslated(row)" class="list-table__missing">{{ t('list.noTranslation') }}</span>
            <KestrelUiTooltip v-else-if="staleIds?.has(String(row.id))" touch>
              <KestrelUiBadge variant="warning" class="list-table__stale" tabindex="0">{{ t('list.translationStale') }}</KestrelUiBadge>
              <template #content>{{ t('list.translationStaleHint') }}</template>
            </KestrelUiTooltip>
            <KestrelPresenceMark v-if="presence.enabled(collection)" class="list-table__presence" :class="{ 'presence-mark--wide': secondaryColumns.length }" :names="presence.of(collection, String(row.id))" :label="rowLabel(row)" />
            <span v-if="secondaryColumns.length" class="list-table__sub" :class="{ 'list-table__signed': !statusInSub }">
              <template v-for="sub in secondaryColumns" :key="sub.key">
                <span v-if="sub.key === 'status' && workflow" class="list-table__status list-table__status--card list-table__signed">
                  <KestrelUiBadge :class="`list-table__sub-${sub.key}`" :variant="isLiveRow(row) ? 'success' : 'muted'">{{ cellText(sub, row) }}</KestrelUiBadge>
                  <KestrelUiBadge v-if="row._workingCopy === true" dot :variant="isLiveRow(row) ? 'info' : 'warning'" data-test="working-copy-badge">{{ t('workingCopy.badge') }}</KestrelUiBadge>
                  <KestrelPresenceMark v-if="presence.enabled(collection)" class="presence-mark--narrow" :names="presence.of(collection, String(row.id))" :label="rowLabel(row)" />
                </span>
                <span v-else :class="[`list-table__sub-${sub.key}`, { 'list-table__signed': sub.key === 'status' }]">{{ cellText(sub, row) }}<KestrelPresenceMark v-if="sub.key === 'status' && presence.enabled(collection)" class="presence-mark--narrow" :names="presence.of(collection, String(row.id))" :label="rowLabel(row)" /></span>
              </template>
              <KestrelPresenceMark v-if="!statusInSub && presence.enabled(collection)" class="presence-mark--narrow" :names="presence.of(collection, String(row.id))" :label="rowLabel(row)" />
            </span>
            <span v-if="schedules?.[String(row.id)]" class="list-table__scheduled" :data-missed="schedules[String(row.id)]?.missed || undefined">
              <KestrelUiIcon :name="schedules[String(row.id)]?.missed ? 'triangle-alert' : 'clock'" :size="14" />{{ schedules[String(row.id)]?.text }}
            </span>
          </template>
          <span v-else-if="c.key === 'status' && workflow" class="list-table__status">
            <KestrelUiBadge :variant="isLiveRow(row) ? 'success' : 'muted'">{{ cellText(c, row) }}</KestrelUiBadge>
            <KestrelUiBadge v-if="row._workingCopy === true" :variant="isLiveRow(row) ? 'info' : 'warning'" dot data-test="working-copy-badge">{{ t('workingCopy.badge') }}</KestrelUiBadge>
          </span>
          <KestrelPathText v-else-if="c.key === 'path' && cellText(c, row) !== '—'" :path="cellText(c, row)" />
          <template v-else>{{ cellText(c, row) }}</template>
        </td>
        <td class="ui-table__col--actions">
          <div class="ui-table__actions">
            <KestrelUiButton v-if="canEdit" :to="`/admin/${collection}/${row.id}${localeQuery}`" variant="ghost" size="sm" icon="pencil" :aria-label="t('list.rowEdit', { name: rowLabel(row) })" />
            <template v-if="isPhone && canDuplicate && overflowItems(row).length > 0">
              <KestrelUiActionMenu :items="overflowItems(row)" :label="t('list.rowMore', { name: rowLabel(row) })" :disabled="busy && checkingId !== String(row.id)" :busy="working(row)" trigger-class="ui-button--icon ui-button--icon-sm" @select="(value: string) => onOverflow(row, value)"><KestrelUiSpinner v-if="working(row)" :size="15" /><KestrelUiIcon v-else name="more-horizontal" :size="15" /></KestrelUiActionMenu>
            </template>
            <template v-else>
              <KestrelUiButton v-if="canDuplicateRow(row)" variant="ghost" size="sm" icon="copy" :loading="duplicatingId === String(row.id)" :disabled="busy" :aria-label="t('list.rowDuplicate', { name: rowLabel(row) })" @click="emit('duplicate', String(row.id))" />
              <KestrelUiButton v-else-if="canDuplicate" variant="ghost" size="sm" icon="copy" disabled aria-hidden="true" tabindex="-1" class="ui-table__action-gap" />
              <KestrelUiButton v-if="canDelete" variant="danger-ghost" size="sm" icon="trash" :loading="checkingId === String(row.id)" :disabled="busy && checkingId !== String(row.id)" :aria-label="t('list.rowDelete', { name: rowLabel(row) })" @click="emit('delete', [String(row.id)])" />
            </template>
          </div>
        </td>
      </tr>
    </template>
  </KestrelUiTable>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .list-table__sub {
    display: none;
  }

  .list-table__scheduled {
    display: flex;
    align-items: center;
    gap: var(--k-space-4);
    margin-block-start: var(--k-space-2);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);

    &[data-missed] {
      color: var(--k-warning-text);
    }
  }

  .list-table__col--updatedAt,
  .list-table__sub-updatedAt {
    white-space: nowrap;
  }

  @media (min-width: 64rem) {
    .list-table__col--path {
      white-space: nowrap;
    }
  }

  @media (max-width: 48rem) {
    .list-table__col--path,
    .list-table__col--slug,
    .list-table__col--status,
    .list-table__col--updatedAt {
      display: none;
    }

    .list-table__sub {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 var(--k-space-8);
      margin-top: var(--k-space-4);
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    .list-table__signed {
      padding-inline-end: calc(var(--k-space-4) + 14px);
    }

    .list-table__status > .presence-mark {
      margin-inline-start: calc(-1 * var(--k-space-2));
    }

    .list-table__sub > .presence-mark {
      margin-inline-start: calc(-1 * var(--k-space-8));
    }

    .list-table__col--title:not(:has(.list-table__sub)) {
      padding-inline-end: calc(var(--k-space-4) + 14px);
    }

    .list-table__sub > span:not(.presence-mark) {
      overflow-wrap: break-word;
    }
  }

  .list-table tbody tr.is-selected {
    @include mixins.selected-row;
  }

  .list-table__untitled {
    color: var(--k-text-muted);
  }

  .list-table__stale {
    margin-block-start: var(--k-space-2);
  }

  .list-table__status {
    display: inline-flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--k-space-2);
  }

  .list-table__status--card {
    flex-wrap: wrap;
    row-gap: var(--k-space-4);
  }

  .list-table__missing {
    display: block;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .list__badge {
    display: inline-block;
    margin-inline-start: var(--k-space-6);
    padding: 0 var(--k-space-4);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-sm);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    letter-spacing: 0.03em;
  }
}
</style>
