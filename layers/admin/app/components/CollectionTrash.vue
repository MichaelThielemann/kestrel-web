<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import type { BulkAction } from '../utils/bulk-actions'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { statusChoices } from '../utils/workflow-status'
import { trashComesBack } from '../utils/collection-trash'
import { useCollectionTrash } from '#kestrel-admin/composables/useCollectionTrash'
import { useListFocusReturn } from '#kestrel-admin/composables/useListFocusReturn'
import { useSelectionAnnouncement } from '#kestrel-admin/composables/useSelectionAnnouncement'
import { useT } from '#kestrel-admin/composables/useT'
import { useSelectionEscape } from '#kestrel-admin/composables/useSelectionEscape'

const props = defineProps<{ collection: string, plural: string, locale?: string, schema?: AdminCollection }>()

const { t } = useT()
const root = ref<HTMLElement | null>(null)
const title = ref<{ element: HTMLElement | null } | null>(null)
const heading = computed(() => title.value?.element ?? null)
const workflow = computed(() => props.schema?.workflow)
const choices = computed(() => (props.schema === undefined ? [] : statusChoices(props.schema, t)))
const trash = useCollectionTrash(computed(() => props.collection), {
  fields: computed(() => props.schema?.fields),
  workflow,
  comesBack: computed(() => trashComesBack(props.schema?.transitions, props.schema?.workflow)),
  onSettled: () => focus.settle(),
})
const { items, total, recordsActor, page, perPage, maxLimit, totalPages, loading, busy, error, dialog, selection } = trash

const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 60_000)
onUnmounted(() => clearInterval(clock))

const back = computed(() => `/admin/${props.collection}${props.locale ? `?locale=${props.locale}` : ''}`)
const selectedIds = computed(() => items.value.map((item) => item.id).filter((id) => selection.selected.has(id)))
const status = useSelectionAnnouncement(() => selectedIds.value.length, (n) => t('list.selected', { n }), () => t('media.selection.cleared'))
const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))

const focus = useListFocusReturn({
  root,
  ids: () => items.value.map((item) => item.id),
  selected: selection.selected,
  holding: () => busy.value || !!dialog.value,
  heading: () => heading.value,
})
function onRestore(ids: string[]) { focus.acted(ids); void trash.restore(ids) }
function onPurge(ids: string[]) { focus.acted(ids); trash.askPurge(ids) }
function onClear() {
  selection.clear()
  focus.cleared()
}

const actions = computed<BulkAction[]>(() => [
  ...(trash.canRestore.value ? [{ key: 'restore', label: t('trash.restore'), icon: 'rotate-ccw' as const, loading: trash.restoring.value, run: () => onRestore(selectedIds.value) }] : []),
  ...(trash.canPurge.value ? [{ key: 'purge', label: t('trash.purge'), icon: 'trash' as const, danger: true, run: () => onPurge(selectedIds.value) }] : []),
])

useSelectionEscape(root, () => selection.selected.size > 0 && !dialog.value, onClear)
</script>

<template>
  <section ref="root" class="collection-trash" :aria-busy="loading || undefined">
    <KestrelAdminBar class="collection-trash__head">
      <template #title>
        <KestrelRecordTitle ref="title" :heading="t('trash.title')" :list-path="back" :plural="plural" focusable />
      </template>
    </KestrelAdminBar>
    <KestrelUiHeadingHelp :name="t('trash.title')" class="collection-trash__intro">
      <p class="collection-trash__lede">{{ t('trash.lede') }}</p>
      <template #help>{{ t('trash.help') }}</template>
    </KestrelUiHeadingHelp>
    <div v-if="total > 0 && trash.canEmpty.value" class="collection-trash__bar">
      <KestrelUiButton size="sm" variant="danger-ghost" icon="trash" :disabled="busy" @click="trash.askEmpty()">{{ t('trash.emptyAll') }}</KestrelUiButton>
    </div>
    <KestrelUiAlert v-if="error" variant="error" band>
      <KestrelUiMessageLines :text="error" />
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" class="collection-trash__retry" @click="trash.load()">{{ t('common.retry') }}</KestrelUiButton>
    </KestrelUiAlert>
    <p v-else-if="loading && !items.length" class="collection-trash__loading" role="status"><KestrelUiSpinner :size="16" />{{ t('trash.loading') }}</p>
    <KestrelUiEmptyState v-else-if="!items.length" icon="trash" :title="t('trash.empty')" />
    <KestrelUiTableScroll v-else class="collection-trash__table" :label="t('trash.title')">
      <KestrelCollectionTrashTable
        :items="items" :selected="selection.selected" :all-selected="selection.allSelected.value" :header-indeterminate="selection.headerIndeterminate.value"
        :busy="busy" :can-restore="trash.canRestore.value" :can-purge="trash.canPurge.value" :now="now"
        :workflow="workflow" :status-choices="choices" :records-actor="recordsActor"
        @toggle-row="selection.toggleRow" @toggle-all="selection.toggleAll" @restore="onRestore" @purge="onPurge"
      />
    </KestrelUiTableScroll>
    <KestrelUiBulkBar v-if="selectedIds.length" :count="selectedIds.length" :clear-shortcut="clearShortcut" :busy="busy" :actions="actions" @clear="onClear" />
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

.collection-trash__intro {
  flex-shrink: 0;
  padding: var(--k-space-8) var(--k-space-10);
}

.collection-trash__lede {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.collection-trash__bar {
  @include mixins.list-bar;
}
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
