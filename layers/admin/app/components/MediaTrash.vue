<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { focusLost } from '../composables/useMediaKeyboard'
import { useMediaViewSwitch } from '../composables/useMediaViewSwitch'
import { countMessage } from '../utils/media-removal'
import { useMediaTrash } from '#kestrel-admin/composables/useMediaTrash'
import { useSelectionAnnouncement } from '#kestrel-admin/composables/useSelectionAnnouncement'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const route = useRoute()
const root = ref<HTMLElement | null>(null)
const title = ref<{ element: HTMLElement | null } | null>(null)
const heading = computed(() => title.value?.element ?? null)
let actedAt = 0
let focusTimer: ReturnType<typeof setTimeout> | null = null
const trash = useMediaTrash({
  onSettled: () => {
    void nextTick(() => {
      if (focusTimer) clearTimeout(focusTimer)
      focusTimer = setTimeout(returnFocus, 0)
    })
  },
})
const { items, total, page, perPage, maxLimit, totalPages, loading, busy, error, dialog, selection, inUse } = trash
useMediaViewSwitch(root, () => heading.value)

const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 60_000)
onUnmounted(() => {
  clearInterval(clock)
  if (focusTimer) clearTimeout(focusTimer)
})

const back = computed(() => (typeof route.query.folder === 'string' && route.query.folder ? `/admin/media?folder=${encodeURIComponent(route.query.folder)}` : '/admin/media'))
const selectedIds = computed(() => items.value.map((item) => item.id).filter((id) => selection.selected.has(id)))
const label = computed(() => countMessage(t, 'media.selection.count', selectedIds.value.length))
const status = useSelectionAnnouncement(() => selectedIds.value.length, (n) => countMessage(t, 'media.selection.count', n), () => t('media.selection.cleared'))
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
  if (!focusLost()) return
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
  <section ref="root" class="media-trash" :aria-busy="loading || undefined" @keydown="onKeydown">
    <KestrelAdminBar class="media-trash__head">
      <template #title>
        <KestrelRecordTitle ref="title" :heading="t('media.trash.title')" :list-path="back" :plural="t('media.trash.back')" focusable />
      </template>
    </KestrelAdminBar>
    <p class="media-trash__lede">{{ t('media.trash.lede') }}</p>
    <div class="media-trash__bar">
      <KestrelUiBulkBar v-if="selectedIds.length" :label="label" :clear-label="t('media.selection.clear')" :clear-shortcut="clearShortcut" :busy="busy" @clear="onClear">
        <KestrelUiButton v-if="trash.canRestore.value" size="sm" variant="ghost" icon="rotate-ccw" :disabled="busy" @click="onRestore(selectedIds)">{{ t('media.trash.restore') }}</KestrelUiButton>
        <KestrelUiButton v-if="trash.canPurge.value" size="sm" variant="danger-ghost" icon="trash" :disabled="busy" @click="onPurge(selectedIds)">{{ t('media.trash.purge') }}</KestrelUiButton>
      </KestrelUiBulkBar>
      <KestrelUiButton v-else-if="trash.canEmpty.value && total > 0" size="sm" variant="danger-ghost" icon="trash" :disabled="busy" @click="trash.askEmpty()">{{ t('media.trash.emptyAll') }}</KestrelUiButton>
    </div>
    <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <KestrelUiEmptyState v-else-if="!loading && !items.length" icon="trash" :title="t('media.trash.empty')" />
    <div v-else class="media-trash__table">
      <KestrelMediaTrashTable
        :items="items" :selected="selection.selected" :all-selected="selection.allSelected.value" :header-indeterminate="selection.headerIndeterminate.value"
        :busy="busy" :can-restore="trash.canRestore.value" :can-purge="trash.canPurge.value" :now="now" :in-use="inUse"
        @toggle-row="selection.toggleRow" @toggle-all="selection.toggleAll" @restore="onRestore" @purge="onPurge"
      />
    </div>
    <KestrelCollectionListPager v-if="total > 0" :page="page" :total-pages="totalPages" :total="total" :per-page="perPage" :max-limit="maxLimit" @update:page="trash.setPage" @update:per-page="trash.setPerPage" />
    <KestrelUiLiveStatus :message="status" />
    <KestrelMediaDeleteDialog :state="dialog" :busy="busy" @confirm="trash.confirm" @cancel="trash.cancel" />
  </section>
</template>

<style lang="scss" scoped>
.media-trash {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-10);
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.media-trash__lede {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.media-trash__bar {
  display: flex;
  align-items: center;
  min-height: 2.5rem;
}
.media-trash__table { overflow-x: auto; }
</style>
