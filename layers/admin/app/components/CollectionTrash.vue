<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref } from 'vue'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { countMessage } from '../utils/media-removal'
import { statusChoices } from '../utils/workflow-status'
import { trashComesBack } from '../utils/collection-trash'
import { useCollectionTrash } from '#kestrel-admin/composables/useCollectionTrash'
import { useSelectionAnnouncement } from '#kestrel-admin/composables/useSelectionAnnouncement'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ collection: string, plural: string, locale?: string, schema?: AdminCollection }>()

const { t } = useT()
const root = ref<HTMLElement | null>(null)
const title = ref<{ element: HTMLElement | null } | null>(null)
const heading = computed(() => title.value?.element ?? null)
let actedAt = 0
let focusTimer: ReturnType<typeof setTimeout> | null = null
const workflow = computed(() => props.schema?.workflow)
const choices = computed(() => (props.schema === undefined ? [] : statusChoices(props.schema, t)))
const trash = useCollectionTrash(computed(() => props.collection), {
  fields: computed(() => props.schema?.fields),
  workflow,
  comesBack: computed(() => trashComesBack(props.schema?.transitions, props.schema?.workflow)),
  onSettled: () => {
    void nextTick(() => {
      if (focusTimer) clearTimeout(focusTimer)
      focusTimer = setTimeout(returnFocus, 0)
    })
  },
})
const { items, total, recordsActor, page, perPage, maxLimit, totalPages, loading, busy, error, dialog, selection } = trash

const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 60_000)
onUnmounted(() => {
  clearInterval(clock)
  if (focusTimer) clearTimeout(focusTimer)
})

const back = computed(() => `/admin/${props.collection}${props.locale ? `?locale=${props.locale}` : ''}`)
const selectedIds = computed(() => items.value.map((item) => item.id).filter((id) => selection.selected.has(id)))
const label = computed(() => countMessage(t, 'trash.selected', selectedIds.value.length))
const status = useSelectionAnnouncement(() => selectedIds.value.length, (n) => countMessage(t, 'trash.selected', n), () => t('media.selection.cleared'))
const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))

function remember(ids: string[]) { actedAt = Math.max(0, items.value.findIndex((item) => ids.includes(item.id))) }
function onRestore(ids: string[]) { remember(ids); void trash.restore(ids) }
function onPurge(ids: string[]) { remember(ids); trash.askPurge(ids) }
function onClear() {
  selection.clear()
  actedAt = 0
  void nextTick(returnFocus)
}

function returnFocus() {
  const active = document.activeElement
  if (active && active !== document.body && root.value?.contains(active)) return
  const boxes = root.value?.querySelectorAll<HTMLElement>('tbody input[type="checkbox"]') ?? []
  const next = boxes[Math.min(actedAt, boxes.length - 1)]
  if (next) next.focus()
  else heading.value?.focus()
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && selection.selected.size && !dialog.value) onClear()
}
</script>

<template>
  <section ref="root" class="collection-trash" :aria-busy="loading || undefined" @keydown="onKeydown">
    <KestrelAdminBar class="collection-trash__head">
      <template #title>
        <KestrelRecordTitle ref="title" :heading="t('trash.title')" :list-path="back" :plural="plural" focusable />
      </template>
    </KestrelAdminBar>
    <p class="collection-trash__lede">{{ t('trash.lede') }}</p>
    <div class="collection-trash__bar">
      <KestrelUiBulkBar v-if="selectedIds.length" :label="label" :clear-label="t('media.selection.clear')" :clear-shortcut="clearShortcut" :busy="busy" @clear="onClear">
        <KestrelUiButton v-if="trash.canRestore.value" size="sm" variant="ghost" icon="rotate-ccw" :disabled="busy" :loading="trash.restoring.value" @click="onRestore(selectedIds)">{{ t('trash.restore') }}</KestrelUiButton>
        <KestrelUiButton v-if="trash.canPurge.value" size="sm" variant="danger-ghost" icon="trash" :disabled="busy" @click="onPurge(selectedIds)">{{ t('trash.purge') }}</KestrelUiButton>
      </KestrelUiBulkBar>
      <KestrelUiButton v-else-if="trash.canEmpty.value && total > 0" size="sm" variant="danger-ghost" icon="trash" :disabled="busy" @click="trash.askEmpty()">{{ t('trash.emptyAll') }}</KestrelUiButton>
    </div>
    <KestrelUiAlert v-if="error" variant="error" band>
      <KestrelUiMessageLines :text="error" />
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" class="collection-trash__retry" @click="trash.load()">{{ t('common.retry') }}</KestrelUiButton>
    </KestrelUiAlert>
    <p v-else-if="loading && !items.length" class="collection-trash__loading" role="status"><KestrelUiSpinner :size="16" />{{ t('trash.loading') }}</p>
    <KestrelUiEmptyState v-else-if="!items.length" icon="trash" :title="t('trash.empty')" />
    <div v-else class="collection-trash__table">
      <KestrelCollectionTrashTable
        :items="items" :selected="selection.selected" :all-selected="selection.allSelected.value" :header-indeterminate="selection.headerIndeterminate.value"
        :busy="busy" :can-restore="trash.canRestore.value" :can-purge="trash.canPurge.value" :now="now"
        :workflow="workflow" :status-choices="choices" :records-actor="recordsActor"
        @toggle-row="selection.toggleRow" @toggle-all="selection.toggleAll" @restore="onRestore" @purge="onPurge"
      />
    </div>
    <KestrelCollectionListPager v-if="total > 0" :page="page" :total-pages="totalPages" :total="total" :per-page="perPage" :max-limit="maxLimit" @update:page="trash.setPage" @update:per-page="trash.setPerPage" />
    <KestrelUiLiveStatus :message="status" />
    <KestrelCollectionTrashDialog :state="dialog" :busy="busy" @confirm="trash.confirm" @cancel="trash.cancel" />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .collection-trash {
  @include mixins.list-body;
}
</style>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.collection-trash__lede {
  flex-shrink: 0;
  margin: 0;
  padding: var(--k-space-8) var(--k-space-10);
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.collection-trash__bar {
  @include mixins.list-bar;
  min-height: calc(var(--k-h-control) + 2 * var(--k-space-4) + var(--k-line));
}
.collection-trash__table { flex-shrink: 0; overflow-x: auto; }
.collection-trash__retry { margin-inline-start: var(--k-space-8); }
.collection-trash__loading {
  display: flex;
  align-items: center;
  gap: var(--k-space-6);
  margin: 0;
  padding: var(--k-space-12) var(--k-space-10);
  color: var(--k-text-secondary);
}
</style>
