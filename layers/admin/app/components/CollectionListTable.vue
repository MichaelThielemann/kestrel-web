<script setup lang="ts">
import { titleText } from '#kestrel-core/app/utils/title-text'
import { sortDirection } from '../utils/list-query'
import { cellDisplay, columnLabel } from '../utils/list-cell'
import { boundaryCast } from '#kestrel/cast'
import { columnField, type ListColumn } from '../utils/list-columns'
import { titleOf } from '../utils/record-title'
import { statusLabel as labelOf } from '../utils/workflow-status'
import type { StatusChoice } from '../utils/workflow-status'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { MenuItem } from './ui/Menu.vue'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'
import { usePresenceMarks } from '#kestrel-admin/composables/usePresenceMarks'
import { textOf } from '#kestrel-core/text-of'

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
  schedules?: Record<string, { text: string; missed: boolean } | undefined>
  canDuplicate?: boolean
  duplicatingId?: string
  checkingId?: string
  deleteBlocked?: string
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
const editTo = (row: Record<string, unknown>) => `/admin/${props.collection}/${String(row.id)}${props.localeQuery}`
const canDelete = computed(() => capabilities.hasVerb(props.collection, 'delete'))
const working = (row: Record<string, unknown>) =>
  props.duplicatingId === String(row.id) || props.checkingId === String(row.id)

const isPhone = useIsPhone()
const presence = usePresenceMarks(() => [
  { collection: props.collection, ids: props.rows.map((row) => String(row.id)) },
])

function overflowItems(row: Record<string, unknown>): MenuItem[] {
  return [
    ...(canDuplicateRow(row)
      ? [{ label: t('editor.duplicate'), value: 'duplicate', icon: 'copy' as const, disabled: props.busy }]
      : []),
    ...(canDelete.value
      ? [
          {
            label: t('common.delete'),
            value: 'delete',
            icon: 'trash' as const,
            danger: true,
            disabled: props.busy || !!props.deleteBlocked,
            ...(props.deleteBlocked ? { hint: props.deleteBlocked } : {}),
          },
        ]
      : []),
  ]
}

function onOverflow(row: Record<string, unknown>, value: string) {
  if (value === 'duplicate') emit('duplicate', String(row.id))
  else if (value === 'delete') emit('delete', [String(row.id)])
}

const META: ReadonlySet<ListColumn['key']> = new Set(['path', 'slug', 'updatedAt'])
const secondaryColumns = computed(() => props.columns.filter((c) => c.key !== 'title'))

const colLabel = (col: ListColumn) => columnLabel(col, t, lang.value)
const nameField = computed(() => {
  const column = props.columns.find((c) => c.key === 'title')
  return column ? columnField(column) : 'title'
})
const ownName = (row: Record<string, unknown>) => titleOf(nameField.value, row)

function untranslated(row: Record<string, unknown>): boolean {
  if (!props.locale) return false
  const flags = boundaryCast<Record<string, boolean> | undefined>(row._translations, 'json')
  return flags ? flags[props.locale] === false : row[nameField.value] == null
}

const canDuplicateRow = (row: Record<string, unknown>): boolean => props.canDuplicate === true && !untranslated(row)

function rowTitle(row: Record<string, unknown>): string {
  return ownName(row) || titleText(props.fallbackTitles?.[String(row.id)]) || t('common.untitled')
}
const rowLabel = (row: Record<string, unknown>) => rowTitle(row)
const isUntitledRow = (row: Record<string, unknown>) => !ownName(row) && !props.fallbackTitles?.[String(row.id)]

const borrowsTitle = (row: Record<string, unknown>) => !ownName(row) && !!props.fallbackTitles?.[String(row.id)]

function statusLabel(value: unknown): string {
  return labelOf(props.statusChoices, textOf(value ?? props.workflow?.draft ?? ''), lang.value)
}
function cellText(c: ListColumn, row: Record<string, unknown>): string {
  const field = props.workflow?.field
  if (c.key === 'status' && field) return statusLabel(row[field])
  return cellDisplay(c, row, props.locale ?? props.primaryLocale, lang.value)
}

const valueText = (c: ListColumn, row: Record<string, unknown>) =>
  cellText(c, row) || (c.key === 'path' ? t('tree.noPath') : '')

function lacksStatus(row: Record<string, unknown>): boolean {
  const field = props.workflow?.field
  return field !== undefined && row[field] == null && untranslated(row)
}

function isLiveRow(row: Record<string, unknown>): boolean {
  const field = props.workflow?.field
  return field !== undefined && row[field] === props.workflow?.live
}

function ariaSort(field: string): 'ascending' | 'descending' | 'none' {
  const dir = sortDirection(props.sort, field)
  return dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'
}

defineExpose({ countOpen: (ids: readonly string[]) => presence.countOpen(props.collection, ids) })
</script>

<template>
  <KestrelUiTable class="list-table" folds="container">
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

      <th
        v-for="c in columns"
        :key="c.key"
        scope="col"
        :class="[`list-table__col--${c.key}`, { 'ui-table__col--name': c.key === 'title' }]"
        :aria-sort="c.sortable ? ariaSort(columnField(c)) : undefined"
      >
        <KestrelUiTableSort v-if="c.sortable" :field="columnField(c)" :sort="sort" @sort="emit('sort', $event)">{{
          colLabel(c)
        }}</KestrelUiTableSort>
        <span v-else>{{ colLabel(c) }}</span>
      </th>
      <th class="ui-table__col--actions" scope="col">
        <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
      </th>
    </template>
    <template #body>
      <tr
        v-for="row in rows"
        :key="String(row.id)"
        :class="{ 'ui-table__row--muted': untranslated(row), 'is-selected': selected.has(String(row.id)) }"
      >
        <td class="ui-table__col--select">
          <KestrelUiCheckbox
            standalone
            :model-value="selected.has(String(row.id))"
            :aria-label="t('list.selectRow', { name: rowLabel(row) })"
            @update:model-value="(v) => emit('toggleRow', String(row.id), v)"
          />
        </td>
        <td
          v-for="c in columns"
          :key="c.key"
          :class="[`list-table__col--${c.key}`, { 'ui-table__cell--meta': META.has(c.key) }]"
        >
          <template v-if="c.key === 'title'">
            <KestrelRecordName
              :name="rowTitle(row)"
              :to="canEdit ? editTo(row) : undefined"
              :untitled="isUntitledRow(row)"
            />
            <KestrelTitleLocale
              v-if="!ownName(row)"
              :locale="borrowsTitle(row) ? primaryLocale : undefined"
              :translated="!untranslated(row)"
            />
            <KestrelOrphanMark :above="row._missingAbove" :collection="collection" />
            <KestrelUiTooltip v-if="staleIds?.has(String(row.id))" touch>
              <KestrelUiBadge variant="warning" class="list-table__stale" tabindex="0">{{
                t('list.translationStale')
              }}</KestrelUiBadge>
              <template #content>{{ t('list.translationStaleHint') }}</template>
            </KestrelUiTooltip>
            <KestrelPresenceMark
              v-if="presence.enabled(collection)"
              class="list-table__presence"
              :class="{ 'presence-mark--wide': secondaryColumns.length }"
              :names="presence.of(collection, String(row.id))"
              :label="rowLabel(row)"
            />
            <span v-if="secondaryColumns.length" class="list-table__sub">
              <template v-for="sub in secondaryColumns" :key="sub.key">
                <KestrelEntryStatus
                  v-if="sub.key === 'status' && workflow"
                  class="list-table__status list-table__status--card"
                  :live="isLiveRow(row)"
                  :copy="row._workingCopy === true"
                >
                  <KestrelUiEmptyText v-if="lacksStatus(row)" as="span" :label="t('list.noTranslation')" />
                  <KestrelUiBadge
                    v-else
                    :class="`list-table__sub-${sub.key}`"
                    :variant="isLiveRow(row) ? 'success' : 'muted'"
                    >{{ cellText(sub, row) }}</KestrelUiBadge
                  >
                </KestrelEntryStatus>
                <span v-else :class="`list-table__sub-${sub.key}`"
                  ><KestrelPathText
                    v-if="sub.key === 'path' && cellText(sub, row)"
                    :path="cellText(sub, row)" /><KestrelUiEmptyText v-else as="span" :value="valueText(sub, row)"
                /></span>
              </template>
              <KestrelPresenceMark
                v-if="presence.enabled(collection)"
                class="presence-mark--narrow"
                :names="presence.of(collection, String(row.id))"
                :label="rowLabel(row)"
              />
            </span>
            <span
              v-if="schedules?.[String(row.id)]"
              class="list-table__scheduled"
              :data-missed="schedules[String(row.id)]?.missed || undefined"
            >
              <KestrelUiIcon :name="schedules[String(row.id)]?.missed ? 'triangle-alert' : 'clock'" :size="14" />{{
                schedules[String(row.id)]?.text
              }}
            </span>
          </template>
          <KestrelEntryStatus
            v-else-if="c.key === 'status' && workflow"
            class="list-table__status"
            :live="isLiveRow(row)"
            :copy="row._workingCopy === true"
          >
            <KestrelUiEmptyText v-if="lacksStatus(row)" as="span" :label="t('list.noTranslation')" />
            <KestrelUiBadge v-else :variant="isLiveRow(row) ? 'success' : 'muted'">{{
              cellText(c, row)
            }}</KestrelUiBadge>
          </KestrelEntryStatus>
          <KestrelPathText v-else-if="c.key === 'path' && cellText(c, row)" :path="cellText(c, row)" />
          <KestrelUiEmptyText v-else as="span" :value="valueText(c, row)" />
        </td>
        <td class="ui-table__col--actions">
          <div class="ui-table__actions">
            <KestrelUiButton
              v-if="canEdit"
              :to="editTo(row)"
              variant="ghost"
              size="sm"
              icon="pencil"
              :aria-label="t('list.rowEdit', { name: rowLabel(row) })"
            />
            <template v-if="isPhone && canDuplicate && overflowItems(row).length > 0">
              <KestrelUiActionMenu
                :items="overflowItems(row)"
                :label="t('list.rowMore', { name: rowLabel(row) })"
                :disabled="busy && checkingId !== String(row.id)"
                :busy="working(row)"
                @select="(value: string) => onOverflow(row, value)"
              />
            </template>
            <template v-else>
              <KestrelUiButton
                v-if="canDuplicateRow(row)"
                variant="ghost"
                size="sm"
                icon="copy"
                :loading="duplicatingId === String(row.id)"
                :disabled="busy"
                :aria-label="t('list.rowDuplicate', { name: rowLabel(row) })"
                @click="emit('duplicate', String(row.id))"
              />
              <KestrelUiButton
                v-else-if="canDuplicate"
                variant="ghost"
                size="sm"
                icon="copy"
                disabled
                aria-hidden="true"
                tabindex="-1"
                class="ui-table__action-gap"
              />
              <KestrelUiDisabledHint v-if="canDelete" :reason="deleteBlocked">
                <KestrelUiButton
                  variant="icon-danger"
                  size="sm"
                  icon="trash"
                  :loading="checkingId === String(row.id)"
                  :disabled="!!deleteBlocked || (busy && checkingId !== String(row.id))"
                  :aria-label="t('list.rowDelete', { name: rowLabel(row) })"
                  @click="emit('delete', [String(row.id)])"
                />
              </KestrelUiDisabledHint>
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
    align-items: flex-start;
    gap: var(--k-space-4);
    margin-block-start: var(--k-space-2);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);

    > .ui-icon {
      flex: none;
      block-size: var(--k-leading-sm);
    }

    &[data-missed] {
      color: var(--k-warning-text);
    }
  }

  .list-table__col--updatedAt,
  .list-table__sub-updatedAt {
    white-space: nowrap;
  }

  .list-table__col--path .path-text {
    display: inline-block;
    inline-size: max-content;
    max-inline-size: clamp(10rem, 100cqi - 55rem, 22rem);
  }

  @container table-scroll (max-width: 48rem) {
    .list-table__col--path {
      display: none;
    }

    .list-table__sub:has(> .list-table__sub-path) {
      @include mixins.folded-line;
    }
  }

  @media (min-width: 48.0625rem) {
    .list-table__sub > :not(.list-table__sub-path) {
      display: none;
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
      @include mixins.folded-line;
    }

    .list-table tbody tr:has(.presence-mark__button) > .ui-table__col--actions {
      z-index: auto;
    }

    .list-table tbody tr:has(.presence-mark__button) > .ui-table__col--actions .ui-button {
      position: relative;
      z-index: 1;
    }

    .list-table__sub > span:not(.presence-mark) {
      overflow-wrap: anywhere;
    }
  }

  .list-table tbody tr.is-selected {
    @include mixins.selected-row;
  }

  .list-table__stale {
    margin-block-start: var(--k-space-2);
  }

  .list-table__status {
    flex-wrap: nowrap;
  }

  @container table-scroll (max-width: 64rem) {
    .list-table__status {
      flex-wrap: wrap;
    }
  }

  .list-table__status--card {
    flex-wrap: wrap;
  }
}
</style>
