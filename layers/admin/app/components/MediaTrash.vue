<script setup lang="ts">
import { computed, onUnmounted, ref, useId } from 'vue'
import { useMediaViewSwitch } from '../composables/useMediaViewSwitch'
import type { BulkAction } from '../utils/bulk-actions'
import { countMessage } from '../utils/count-message'
import { pauseText } from '../utils/server-pause'
import { useListFocusReturn } from '#kestrel-admin/composables/useListFocusReturn'
import { useSelectionEscape } from '#kestrel-admin/composables/useSelectionEscape'
import { useMediaTrash } from '#kestrel-admin/composables/useMediaTrash'
import { useSelectionAnnouncement } from '#kestrel-admin/composables/useSelectionAnnouncement'
import { useT } from '#kestrel-admin/composables/useT'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'

const { t } = useT()
const route = useRoute()
const root = ref<HTMLElement | null>(null)
const title = ref<{ element: HTMLElement | null } | null>(null)
const heading = computed(() => title.value?.element ?? null)
const trash = useMediaTrash({
  onSettled: () => focus.settle(),
})
const {
  items,
  total,
  page,
  perPage,
  maxLimit,
  totalPages,
  loading,
  busy,
  error,
  dialog,
  selection,
  inUse,
  usagePause,
} = trash
const pauseId = useId()
const paused = computed(() => (usagePause.value === null ? null : pauseText(t, usagePause.value, true)))
useMediaViewSwitch(root, () => heading.value)
const { reloading, recovered, reload } = useLoadRetry(
  trash.load,
  () => error.value !== null,
  computed(() => ({ focusTitle: () => heading.value?.focus() })),
)

const now = ref(Date.now())
const clock = setInterval(() => {
  now.value = Date.now()
}, 60_000)
onUnmounted(() => clearInterval(clock))

const back = computed(() =>
  typeof route.query.folder === 'string' && route.query.folder
    ? `/admin/media?folder=${encodeURIComponent(route.query.folder)}`
    : '/admin/media',
)
const selectedIds = computed(() => items.value.map((item) => item.id).filter((id) => selection.selected.has(id)))
const restorable = computed(() =>
  items.value.filter((item) => selection.selected.has(item.id) && !item.deleteStarted).map((item) => item.id),
)
const label = computed(() => countMessage(t, 'selection.count', selectedIds.value.length))
const status = useSelectionAnnouncement(
  () => selectedIds.value.length,
  (n) => countMessage(t, 'selection.count', n),
  () => t('media.selection.cleared'),
)
const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))

const focus = useListFocusReturn({
  root,
  ids: () => items.value.map((item) => item.id),
  selected: selection.selected,
  holding: () => busy.value || !!dialog.value,
  heading: () => heading.value,
})
function onRestore(ids: string[], leftOut = 0) {
  focus.acted(ids)
  void trash.restore(ids, leftOut)
}
function onPurge(ids: string[]) {
  focus.acted(ids)
  void trash.askPurge(ids)
}
function onClear() {
  selection.clear()
  focus.cleared()
}

const actions = computed<BulkAction[]>(() => [
  ...(trash.canRestore.value && restorable.value.length
    ? [
        {
          key: 'restore',
          label: t('media.trash.restore'),
          icon: 'rotate-ccw' as const,
          run: () => onRestore(restorable.value, selectedIds.value.length - restorable.value.length),
        },
      ]
    : []),
  ...(trash.canPurge.value
    ? [
        {
          key: 'purge',
          label: t('media.trash.purge'),
          icon: 'trash' as const,
          danger: true,
          disabled: paused.value !== null,
          run: () => onPurge(selectedIds.value),
        },
      ]
    : []),
])

useSelectionEscape(root, () => selection.selected.size > 0 && !dialog.value, onClear)
</script>

<template>
  <section ref="root" class="media-trash" :aria-busy="loading || undefined">
    <KestrelAdminBar class="media-trash__head">
      <template #title>
        <KestrelRecordTitle
          ref="title"
          :heading="t('media.trash.title')"
          :list-path="back"
          :plural="t('media.trash.back')"
          focusable
        />
      </template>
    </KestrelAdminBar>
    <KestrelTrashBar
      class="media-trash__bar"
      :name="t('media.trash.title')"
      :text="t('media.trash.lede')"
      :help="t('media.trash.help')"
      :empty-label="t('media.trash.emptyAll')"
      :can-empty="total > 0 && trash.canEmpty.value"
      :busy="busy"
      :blocked-by="paused ? pauseId : undefined"
      @empty="trash.askEmpty()"
    />
    <KestrelPauseAlert
      :id="pauseId"
      files
      :pause="usagePause"
      :text="paused"
      band
      data-test="trash-paused"
      @again="trash.askUseAgain()"
    />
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
    <KestrelUiEmptyState v-else-if="!loading && !items.length" icon="trash" :title="t('media.trash.empty')" />
    <KestrelUiTableScroll v-else class="media-trash__table" :label="t('media.trash.title')">
      <KestrelMediaTrashTable
        :items="items"
        :selected="selection.selected"
        :all-selected="selection.allSelected.value"
        :header-indeterminate="selection.headerIndeterminate.value"
        :busy="busy"
        :can-restore="trash.canRestore.value"
        :can-purge="trash.canPurge.value"
        :now="now"
        :in-use="inUse"
        :purge-blocked-by="paused ? pauseId : undefined"
        @toggle-row="selection.toggleRow"
        @toggle-all="selection.toggleAll"
        @restore="onRestore"
        @purge="onPurge"
      />
    </KestrelUiTableScroll>
    <KestrelUiBulkBar
      v-if="selectedIds.length"
      :label="label"
      :clear-label="t('media.selection.clear')"
      :clear-shortcut="clearShortcut"
      :busy="busy"
      :actions="actions"
      @clear="onClear"
    >
      <template v-if="paused" #note>{{ t('pause.locked') }}</template>
    </KestrelUiBulkBar>
    <KestrelCollectionListPager
      v-if="total > 0"
      :page="page"
      :total-pages="totalPages"
      :total="total"
      :per-page="perPage"
      :max-limit="maxLimit"
      @update:page="trash.setPage"
      @update:per-page="trash.setPerPage"
    />
    <KestrelUiLiveStatus :message="status" />
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelMediaDeleteDialog
      :state="dialog"
      :busy="busy"
      :start-failure="trash.startFailure.value"
      @confirm="trash.confirm"
      @cancel="trash.cancel"
      @retry="trash.recheck()"
      @again="trash.again"
    />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .media-trash {
  @include mixins.list-body;
}
</style>
