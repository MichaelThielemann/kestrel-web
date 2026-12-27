<script setup lang="ts">
import { titleText } from '#kestrel-core/app/utils/title-text'
import { usePageTree } from '../composables/usePageTree'
import type { PageTreeRow } from '../composables/usePageTree'
import { usePageTreeTitles } from '../composables/usePageTreeTitles'
import { statusLabel } from '../utils/workflow-status'
import type { StatusChoice } from '../utils/workflow-status'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { PageTreeNode } from '#kestrel-admin/types/api'
import { pathIn } from '../utils/list-cell'
import { normalizeSearch, searchMatches } from '../utils/list-search'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSettledText } from '#kestrel-admin/composables/useSettledText'
import { useT } from '#kestrel-admin/composables/useT'
import { usePresenceMarks } from '#kestrel-admin/composables/usePresenceMarks'
import { useStaleTranslations } from '#kestrel-admin/composables/useStaleTranslations'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import type { MenuItem } from './ui/Menu.vue'

const props = defineProps<{
  collection: string
  locale: string
  localeQuery: string
  label: string
  liveLabel: string
  workflow?: Workflow
  statusChoices?: StatusChoice[]
  busy: boolean
  search?: string
  canDuplicate?: boolean
  duplicatingId?: string
  checkingId?: string
  deleteBlocked?: string
  newLabel?: string
}>()
const emit = defineEmits<{ delete: [ids: string[], name: string]; duplicate: [id: string] }>()

const { t, lang } = useT()
const deps = useActionDeps()
const { primary } = useContentLocales()
const {
  titles,
  translations,
  statuses,
  copies,
  loaded: titlesLoaded,
  load: loadTitles,
} = usePageTreeTitles(
  deps,
  props.collection,
  () => props.locale,
  () => primary.value,
  () => props.workflow?.field,
)
const nodeLabel = (node: PageTreeNode) =>
  titleText(titles.value[node.id]) || (node.label !== node.id ? titleText(node.label) : '') || t('common.untitled')
const slugOf = (node: PageTreeNode) => pathIn(node.paths, props.locale).split('/').at(-1) ?? ''
const query = computed(() => normalizeSearch(props.search ?? ''))
const filter = () => {
  const q = query.value
  return q ? (node: PageTreeNode) => searchMatches(q, [nodeLabel(node), slugOf(node)]) : null
}
const { rows, loading, quiet, error, openIds, filtering, matchCount, matchIds, load, setExpanded, parentOf } =
  usePageTree(deps, props.collection, nodeLabel, filter)
const matchLabel = computed(() =>
  filtering.value
    ? t(matchCount.value === 1 ? 'tree.searchResult' : 'tree.searchResults', { total: matchCount.value })
    : '',
)
const matchStatus = useSettledText(() => matchLabel.value)
const isContext = (row: PageTreeRow) => filtering.value && !matchIds.value.has(row.node.id)
const canEdit = computed(() => deps.capabilities.hasVerb(props.collection, 'readAny'))
const canCreate = computed(() => deps.capabilities.hasVerb(props.collection, 'create'))
const canDelete = computed(() => deps.capabilities.hasVerb(props.collection, 'delete'))
const working = (id: string) => props.duplicatingId === id || props.checkingId === id
const isPhone = useIsPhone()
const presence = usePresenceMarks(() => [{ collection: props.collection, ids: rows.value.map((row) => row.node.id) }])

function overflowItems(row: PageTreeRow): MenuItem[] {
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

function onOverflow(row: PageTreeRow, value: string) {
  if (value === 'duplicate') emit('duplicate', row.node.id)
  else if (value === 'delete') emit('delete', [row.node.id], labelOf(row))
}

const focusedId = ref<string | null>(null)
const items = new Map<string, HTMLElement>()

function setItem(id: string, el: unknown) {
  if (el instanceof HTMLElement) items.set(id, el)
  else items.delete(id)
}

const activeId = computed(() =>
  focusedId.value !== null && rows.value.some((row) => row.node.id === focusedId.value)
    ? focusedId.value
    : (rows.value[0]?.node.id ?? null),
)

const pathOf = (row: PageTreeRow): string => pathIn(row.node.paths, props.locale)

function statusOf(row: PageTreeRow): { live: boolean; label: string; missing?: string } {
  const status = statuses.value[row.node.id]
  if (props.workflow && status !== undefined)
    return { live: status === props.workflow.live, label: statusLabel(props.statusChoices ?? [], status, lang.value) }
  if (showsWorkflow.value)
    return { live: false, label: '', missing: t(translatedIn(row) ? 'tree.statusUnknown' : 'list.noTranslation') }
  return isLive(row) ? { live: true, label: props.liveLabel } : { live: false, label: t('tree.notLive') }
}

const showsWorkflow = computed(() => props.workflow !== undefined && Object.keys(statuses.value).length > 0)

function isLive(row: PageTreeRow): boolean {
  return row.node.live[props.locale] === true
}

function isOpen(row: PageTreeRow): boolean {
  return row.children.length > 0 && openIds.value.has(row.node.id)
}

const translatedIn = (row: PageTreeRow): boolean => {
  const translated = translations.value[row.node.id]
  if (translated !== undefined) return translated
  const paths: unknown = row.node.paths
  return typeof paths !== 'object' || paths === null || typeof Reflect.get(paths, props.locale) === 'string'
}
const canDuplicateRow = (row: PageTreeRow): boolean => props.canDuplicate === true && translatedIn(row)
const editTo = (row: PageTreeRow) => `/admin/${props.collection}/${row.node.id}${props.localeQuery}`
const labelOf = (row: PageTreeRow) => nodeLabel(row.node)
const isUntitled = (row: PageTreeRow) =>
  !titles.value[row.node.id] && (row.node.label === row.node.id || !row.node.label)
const nodeIds = computed(() => rows.value.map((row) => row.node.id))
const { staleIds } = useStaleTranslations(
  () => props.collection,
  () => props.locale,
  nodeIds,
  () => quiet.value,
)
const staleOf = (row: PageTreeRow): boolean => staleIds.value.has(row.node.id)
const hasCopy = (row: PageTreeRow): boolean => copies.value.has(row.node.id)
const lacksTitle = (row: PageTreeRow) => titlesLoaded.value && !titles.value[row.node.id]

async function focusRow(id: string | null | undefined) {
  if (id === null || id === undefined) return
  focusedId.value = id
  await nextTick()
  items.get(id)?.focus()
}

function toggle(row: PageTreeRow) {
  if (row.children.length > 0) setExpanded(row.node.id, !openIds.value.has(row.node.id))
}

function onKeydown(event: KeyboardEvent, row: PageTreeRow, index: number) {
  if (event.target !== event.currentTarget) return
  const list = rows.value
  switch (event.key) {
    case 'ArrowDown':
      void focusRow(list[index + 1]?.node.id)
      break
    case 'ArrowUp':
      void focusRow(list[index - 1]?.node.id)
      break
    case 'Home':
      void focusRow(list[0]?.node.id)
      break
    case 'End':
      void focusRow(list.at(-1)?.node.id)
      break
    case 'ArrowRight':
      if (row.children.length === 0) return
      if (!isOpen(row)) setExpanded(row.node.id, true)
      else void focusRow(row.children[0])
      break
    case 'ArrowLeft':
      if (isOpen(row)) setExpanded(row.node.id, false)
      else void focusRow(parentOf(row.node.id))
      break
    case 'Enter':
      if (canEdit.value) void navigateTo(editTo(row))
      break
    default:
      return
  }
  event.preventDefault()
}

const empty = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(
  () => Promise.all([load(), loadTitles()]),
  () => !!error.value,
  computed(() => ({
    focusTitle: () => {
      if (rows.value.length) void focusRow(activeId.value)
      else empty.value?.focusTitle()
    },
  })),
)

onMounted(() => {
  void load()
})
onUnmounted(() => {
  items.clear()
})
defineExpose({
  load: (background = false) => Promise.all([load(background), loadTitles(background)]).then(() => undefined),
  rowIds: () => nodeIds.value,
  countOpen: (ids: readonly string[]) => presence.countOpen(props.collection, ids),
  rowElement: (id: string) => items.get(id),
})
</script>

<template>
  <div class="collection-tree">
    <p class="collection-tree__vh" role="status" aria-live="polite">{{ matchStatus }}</p>
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiAlert v-if="error" variant="error" band>
      <KestrelUiMessageLines :text="error" />
      <template #actions
        ><KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          icon="rotate-cw"
          :loading="reloading"
          @click="reload"
          >{{ t('common.retry') }}</KestrelUiButton
        ></template
      >
    </KestrelUiAlert>
    <KestrelUiEmptyState
      ref="empty"
      v-else-if="!loading && rows.length === 0 && filtering"
      icon="search"
      :title="t('list.noSearchMatch.title')"
      :description="t('tree.noSearchMatch.desc', { query: search?.trim() ?? '' })"
    />
    <KestrelUiEmptyState
      ref="empty"
      v-else-if="!loading && rows.length === 0"
      illustration
      :title="t('list.empty.title')"
      :description="canCreate ? t('list.empty.desc', { name: label }) : undefined"
    >
      <template #action>
        <KestrelUiButton
          v-if="canCreate && newLabel"
          :to="`/admin/${collection}/new${localeQuery}`"
          variant="secondary"
          icon="plus"
          >{{ newLabel }}</KestrelUiButton
        >
      </template>
    </KestrelUiEmptyState>
    <KestrelUiTable
      v-else
      role="treegrid"
      folds="md"
      :sticky="false"
      class="collection-tree__grid"
      :aria-label="t('tree.label', { name: label })"
      :aria-busy="loading ? 'true' : undefined"
    >
      <template #head>
        <th class="ui-table__col--name" scope="col">{{ t('list.col.title') }}</th>
        <th scope="col" class="collection-tree__path">{{ t('list.col.path') }}</th>
        <th scope="col" class="collection-tree__status">
          {{ t(showsWorkflow ? 'list.col.workflow' : 'tree.col.live') }}
        </th>
        <th class="ui-table__col--actions collection-tree__actions" scope="col">
          <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
        </th>
      </template>
      <template #body>
        <tr
          v-for="(row, index) in rows"
          :key="row.node.id"
          :ref="(el) => setItem(row.node.id, el)"
          class="collection-tree__row"
          :class="{ 'collection-tree__row--context': isContext(row) }"
          :aria-level="row.depth + 1"
          :aria-setsize="row.siblings"
          :aria-posinset="row.position"
          :aria-expanded="row.children.length > 0 ? isOpen(row) : undefined"
          :tabindex="row.node.id === activeId ? 0 : -1"
          :style="{ '--tree-depth': row.depth }"
          @keydown="onKeydown($event, row, index)"
          @focusin="focusedId = row.node.id"
        >
          <td class="collection-tree__main">
            <span class="collection-tree__toggle" aria-hidden="true" @click="toggle(row)">
              <KestrelUiIcon v-if="row.children.length > 0" :name="isOpen(row) ? 'chevron-down' : 'chevron-right'" />
            </span>
            <span class="collection-tree__text">
              <KestrelRecordName
                class="collection-tree__label"
                :name="labelOf(row)"
                :to="canEdit ? editTo(row) : undefined"
                :untitled="isUntitled(row)"
              />
              <KestrelTitleLocale
                v-if="lacksTitle(row) || (isUntitled(row) && !translatedIn(row))"
                :locale="isUntitled(row) ? undefined : primary"
                :translated="translatedIn(row)"
              />
              <KestrelOrphanMark
                :above="row.node.missingAbove"
                :collection="collection"
                :tabindex="row.node.id === activeId ? 0 : -1"
              />
              <KestrelUiTooltip v-if="staleOf(row)" touch>
                <KestrelUiBadge
                  variant="warning"
                  class="collection-tree__stale"
                  :tabindex="row.node.id === activeId ? 0 : -1"
                  >{{ t('list.translationStale') }}</KestrelUiBadge
                >
                <template #content>{{ t('list.translationStaleHint') }}</template>
              </KestrelUiTooltip>
              <KestrelPresenceMark
                v-if="presence.enabled(collection)"
                class="presence-mark--wide"
                :names="presence.of(collection, row.node.id)"
                :label="labelOf(row)"
                :tabindex="row.node.id === activeId ? 0 : -1"
              />
              <span class="collection-tree__sub">
                <KestrelPathText v-if="pathOf(row)" :path="pathOf(row)" />
                <span v-else>{{ t('tree.noPath') }}</span>
                <KestrelEntryStatus class="collection-tree__state" :live="statusOf(row).live" :copy="hasCopy(row)">
                  <KestrelUiTooltip v-if="statusOf(row).missing" touch>
                    <span
                      class="collection-tree__badge collection-tree__unknown"
                      :tabindex="row.node.id === activeId ? 0 : -1"
                      ><KestrelUiEmptyText as="span" :label="statusOf(row).missing"
                    /></span>
                    <template #content>{{ statusOf(row).missing }}</template>
                  </KestrelUiTooltip>
                  <KestrelUiBadge
                    v-else
                    class="collection-tree__badge"
                    :variant="statusOf(row).live ? 'success' : 'muted'"
                    >{{ statusOf(row).label }}</KestrelUiBadge
                  >
                </KestrelEntryStatus>
                <KestrelPresenceMark
                  v-if="presence.enabled(collection)"
                  class="presence-mark--narrow"
                  :names="presence.of(collection, row.node.id)"
                  :label="labelOf(row)"
                  :tabindex="row.node.id === activeId ? 0 : -1"
                />
              </span>
            </span>
          </td>
          <td class="collection-tree__path ui-table__cell--meta">
            <KestrelPathText v-if="pathOf(row)" :path="pathOf(row)" />
            <template v-else>{{ t('tree.noPath') }}</template>
          </td>
          <td class="collection-tree__status">
            <KestrelEntryStatus class="collection-tree__state" :live="statusOf(row).live" :copy="hasCopy(row)">
              <KestrelUiTooltip v-if="statusOf(row).missing" touch>
                <span
                  class="collection-tree__badge collection-tree__unknown"
                  :tabindex="row.node.id === activeId ? 0 : -1"
                  ><KestrelUiEmptyText as="span" :label="statusOf(row).missing"
                /></span>
                <template #content>{{ statusOf(row).missing }}</template>
              </KestrelUiTooltip>
              <KestrelUiBadge
                v-else
                class="collection-tree__badge"
                :variant="statusOf(row).live ? 'success' : 'muted'"
                >{{ statusOf(row).label }}</KestrelUiBadge
              >
            </KestrelEntryStatus>
          </td>
          <td class="collection-tree__actions ui-table__col--actions">
            <div class="ui-table__actions">
              <KestrelUiButton
                v-if="canEdit"
                :to="editTo(row)"
                variant="ghost"
                size="sm"
                icon="pencil"
                :tabindex="row.node.id === activeId ? 0 : -1"
                :aria-label="t('list.rowEdit', { name: labelOf(row) })"
              />
              <KestrelUiActionMenu
                v-if="isPhone && overflowItems(row).length > 0"
                :items="overflowItems(row)"
                :label="t('list.rowMore', { name: labelOf(row) })"
                :disabled="busy && checkingId !== row.node.id"
                :busy="working(row.node.id)"
                :trigger-tabindex="row.node.id === activeId ? 0 : -1"
                @select="(value: string) => onOverflow(row, value)"
              />
              <template v-else>
                <KestrelUiButton
                  v-if="canDuplicateRow(row)"
                  variant="ghost"
                  size="sm"
                  icon="copy"
                  :loading="duplicatingId === row.node.id"
                  :disabled="busy"
                  :tabindex="row.node.id === activeId ? 0 : -1"
                  :aria-label="t('list.rowDuplicate', { name: labelOf(row) })"
                  @click="emit('duplicate', row.node.id)"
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
                <KestrelUiDisabledHint
                  v-if="canDelete"
                  :reason="deleteBlocked"
                  :tabindex="row.node.id === activeId ? 0 : -1"
                >
                  <KestrelUiButton
                    variant="icon-danger"
                    size="sm"
                    icon="trash"
                    :loading="checkingId === row.node.id"
                    :disabled="!!deleteBlocked || (busy && checkingId !== row.node.id)"
                    :tabindex="row.node.id === activeId ? 0 : -1"
                    :aria-label="t('list.rowDelete', { name: labelOf(row) })"
                    @click="emit('delete', [row.node.id], labelOf(row))"
                  />
                </KestrelUiDisabledHint>
              </template>
            </div>
          </td>
        </tr>
      </template>
    </KestrelUiTable>
    <p v-if="filtering && rows.length" class="collection-tree__count" aria-hidden="true">{{ matchLabel }}</p>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .collection-tree {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;

    &__row--context .collection-tree__label:not(.record-name--untitled) {
      color: var(--k-text-secondary);
      font-weight: var(--k-weight-regular);
    }
    &__count {
      margin: 0;
      padding: var(--k-space-6) var(--k-space-10);
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__row:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
    &__vh {
      @include mixins.sr-only;
    }
    &__main {
      padding-inline-start: calc(var(--k-space-8) + var(--tree-depth, 0) * var(--k-space-16)) !important;
    }
    &__text {
      display: flow-root;
    }
    &__toggle {
      float: inline-start;
      display: inline-flex;
      width: 20px;
      height: var(--k-leading-md);
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: var(--k-text-secondary);
      vertical-align: middle;
    }
    &__state {
      flex-wrap: wrap;
    }
    &__unknown {
      color: var(--k-text-muted);
    }
    &__stale {
      margin-inline-start: var(--k-space-6);
    }
    &__path {
      width: 30%;
    }
    &__actions.ui-table__col--actions {
      position: static;
    }
    &__sub {
      display: none;
      overflow-wrap: anywhere;
    }
  }

  @media (max-width: 48rem) {
    .collection-tree__path,
    .collection-tree__status {
      display: none;
    }
    .collection-tree__row:has(.presence-mark__button) .collection-tree__actions .ui-button {
      position: relative;
      z-index: 1;
    }
    .collection-tree__sub {
      @include mixins.folded-line;
    }
  }
}
</style>
