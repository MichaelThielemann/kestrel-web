<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { formatCount } from '../utils/count-format'
import { folderAncestors, folderTreeRows, type FolderTreeRow } from '../utils/library'
import { useT } from '#kestrel-admin/composables/useT'

interface TreeRow extends FolderTreeRow {
  root: boolean
}

const props = defineProps<{
  counts: ReadonlyMap<string, number>
  folder: string
  rootTotal: number | null
  dropTargetPath?: string | null
  canCreateFolder: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ navigate: [string]; 'new-folder': [] }>()

const { t, lang } = useT()

const open = ref<ReadonlySet<string>>(new Set())
const phoneOpen = ref(false)
const panelId = useId()
const focusedPath = ref<string | null>(null)
const items = new Map<string, HTMLElement>()

watch(
  () => props.folder,
  (folder) => {
    open.value = new Set([...open.value, ...folderAncestors(folder), ...(folder === '' ? [] : [folder])])
  },
  { immediate: true },
)

const rows = computed<TreeRow[]>(() => [
  {
    path: '',
    name: t('media.topLevel'),
    depth: 0,
    total: props.rootTotal ?? 0,
    hasChildren: false,
    expanded: false,
    position: 1,
    siblings: 1,
    root: true,
  },
  ...folderTreeRows(props.counts, open.value).map((row) => ({ ...row, root: false })),
])
const countOf = (row: TreeRow): number | null => (row.root ? props.rootTotal : row.total)
const activePath = computed(() => {
  const wanted = focusedPath.value ?? props.folder
  return rows.value.some((row) => row.path === wanted) ? wanted : (rows.value[0]?.path ?? '')
})
const currentName = computed(
  () =>
    rows.value.find((row) => row.path === props.folder)?.name ?? props.folder.slice(props.folder.lastIndexOf('/') + 1),
)

function setItem(path: string, el: unknown) {
  if (el instanceof HTMLElement) items.set(path, el)
  else items.delete(path)
}

function setExpanded(path: string, on: boolean) {
  const next = new Set(open.value)
  if (on) next.add(path)
  else next.delete(path)
  open.value = next
}

async function focusRow(path: string | undefined) {
  if (path === undefined) return
  focusedPath.value = path
  await nextTick()
  items.get(path)?.focus()
}

function parentRow(row: TreeRow): string | undefined {
  const at = row.path.lastIndexOf('/')
  return at === -1 ? undefined : row.path.slice(0, at)
}

function choose(path: string) {
  phoneOpen.value = false
  emit('navigate', path)
}

function onKeydown(event: KeyboardEvent, row: TreeRow, index: number) {
  if (event.target !== event.currentTarget) return
  const list = rows.value
  switch (event.key) {
    case 'ArrowDown':
      void focusRow(list[index + 1]?.path)
      break
    case 'ArrowUp':
      void focusRow(list[index - 1]?.path)
      break
    case 'Home':
      void focusRow(list[0]?.path)
      break
    case 'End':
      void focusRow(list.at(-1)?.path)
      break
    case 'ArrowRight':
      if (!row.hasChildren) return
      if (!row.expanded) setExpanded(row.path, true)
      else void focusRow(list[index + 1]?.path)
      break
    case 'ArrowLeft':
      if (row.expanded) setExpanded(row.path, false)
      else void focusRow(parentRow(row))
      break
    case 'Enter':
    case ' ':
      choose(row.path)
      break
    default:
      return
  }
  event.preventDefault()
}

let revealPending = true

async function revealSelected() {
  revealPending = true
  await nextTick()
  const el = items.get(props.folder)
  if (!el) return
  revealPending = false
  if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'auto' })
}

onMounted(() => {
  void revealSelected()
})
watch(
  () => props.folder,
  () => {
    void revealSelected()
  },
)
watch(phoneOpen, (on) => {
  if (on) void revealSelected()
})
watch(rows, () => {
  if (revealPending) void revealSelected()
})

onUnmounted(() => {
  items.clear()
})
</script>

<template>
  <section
    class="media-folders"
    :class="{ 'media-folders--open': phoneOpen }"
    :aria-label="t('media.folders.title')"
    data-test="media-folders"
  >
    <div class="media-folders__phone-row">
      <KestrelUiButton
        class="media-folders__phone"
        variant="secondary"
        icon="folder"
        :aria-expanded="phoneOpen"
        :aria-controls="panelId"
        data-test="media-folders-toggle"
        @click="phoneOpen = !phoneOpen"
      >
        <span class="media-folders__phone-text">{{ t('media.folders.current', { name: currentName }) }}</span>
        <KestrelUiIcon name="chevron-down" :size="14" class="media-folders__phone-chevron" aria-hidden="true" />
      </KestrelUiButton>
      <slot name="beside" />
    </div>
    <div :id="panelId" class="media-folders__panel">
      <div class="media-folders__head">
        <h2 class="media-folders__title">{{ t('media.folders.title') }}</h2>
        <KestrelUiButton
          v-if="canCreateFolder"
          variant="ghost"
          size="sm"
          icon="plus"
          :disabled="disabled"
          :aria-label="t('mediaToolbar.newFolder')"
          data-test="media-folders-add"
          @click="emit('new-folder')"
        />
      </div>
      <div class="media-folders__tree" role="tree" :aria-label="t('media.folders.title')">
        <div
          v-for="(row, index) in rows"
          :key="row.path"
          :ref="(el) => setItem(row.path, el)"
          role="treeitem"
          class="media-folders__row"
          :class="{ 'is-drop-target': dropTargetPath === row.path }"
          :aria-level="row.depth + 1"
          :aria-setsize="row.siblings"
          :aria-posinset="row.position"
          :aria-expanded="row.hasChildren ? row.expanded : undefined"
          :aria-selected="row.path === folder"
          :tabindex="row.path === activePath ? 0 : -1"
          :data-drop-folder="row.path"
          :data-test="`tree-${row.root ? 'root' : row.path}`"
          :style="{ '--depth': row.depth }"
          @click="choose(row.path)"
          @keydown="onKeydown($event, row, index)"
          @focusin="focusedPath = row.path"
        >
          <KestrelUiIcon
            :name="row.root ? 'image' : 'folder'"
            :size="16"
            class="media-folders__icon"
            aria-hidden="true"
          />
          <KestrelUiClipped :text="row.name" class="media-folders__name" />
          <span
            v-if="row.hasChildren"
            class="media-folders__chevron"
            aria-hidden="true"
            data-test="tree-toggle"
            @click.stop="setExpanded(row.path, !row.expanded)"
          >
            <KestrelUiIcon :name="row.expanded ? 'chevron-down' : 'chevron-right'" :size="14" />
          </span>
          <template v-if="countOf(row) !== null">
            <span class="media-folders__count" aria-hidden="true">{{ formatCount(countOf(row) ?? 0, lang) }}</span>
            <span class="media-folders__vh">{{
              t(countOf(row) === 1 ? 'media.folders.fileCount' : 'media.folders.fileCountPlural', {
                n: formatCount(countOf(row) ?? 0, lang),
              })
            }}</span>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-folders__vh {
  @include mixins.sr-only;
}
.media-folders__row :deep(.media-folders__name) {
  @include mixins.focus-ring;
  flex: 1 1 auto;
}
.media-folders__phone-chevron {
  flex: none;
  margin-inline-start: auto;
  transition: transform var(--k-duration) var(--k-ease);
}
.media-folders--open .media-folders__phone-chevron {
  transform: rotate(180deg);
}
@media (prefers-reduced-motion: reduce) {
  .media-folders__phone-chevron {
    transition: none;
  }
}

.media-folders {
  flex: 0 0 var(--k-w-folders);
  inline-size: var(--k-w-folders);
  min-block-size: 0;
  display: flex;
  flex-direction: column;
  border-inline-end: var(--k-line) solid var(--k-border);
  background: var(--k-bg-surface);

  &__phone {
    display: none;
  }
  &__phone-row {
    display: contents;
  }

  &__panel {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-block-size: 0;
  }

  &__head {
    @include mixins.bar-height;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-inline: var(--k-space-12) var(--k-space-6);
  }

  &__title {
    margin: 0;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-semibold);
  }

  &__tree {
    flex: 1 1 auto;
    min-block-size: 0;
    overflow-y: auto;
    padding: var(--k-space-4);
    display: flex;
    flex-direction: column;
  }

  &__row {
    @include mixins.focus-ring;
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    min-block-size: var(--k-h-row);
    padding-block: 0;
    padding-inline: calc(var(--k-space-8) + var(--depth, 0) * var(--k-space-16)) var(--k-space-8);
    border-radius: var(--k-radius-md);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-medium);
    cursor: pointer;
    user-select: none;

    @include mixins.row-hover;

    &[aria-selected='true'] {
      @include mixins.selected-accent;
      font-weight: var(--k-weight-semibold);

      .media-folders__icon {
        color: var(--k-accent);
      }

      @media (hover: hover) {
        &:hover .media-folders__count {
          color: var(--k-text-secondary);
        }
      }
    }

    &.is-drop-target {
      background-color: var(--k-accent-tint);
      outline: var(--k-line-strong) dashed var(--k-accent);
      outline-offset: calc(-1 * var(--k-line-strong));
    }
  }

  &__chevron {
    flex: none;
    display: inline-grid;
    place-items: center;
    position: relative;
    inline-size: var(--k-space-20);
    block-size: var(--k-space-20);
    color: var(--k-text-secondary);

    &::after {
      content: '';
      position: absolute;
      inset: calc(-1 * var(--k-space-2));
    }
  }

  &__icon {
    flex: none;
    color: var(--k-text-muted);
  }

  &__count {
    flex: none;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-regular);
    font-variant-numeric: tabular-nums;
    color: var(--k-text-muted);
  }
}

@media (max-width: 40rem) {
  .media-folders {
    flex: 0 0 auto;
    inline-size: auto;
    border-inline-end: 0;
    background: transparent;

    &__phone-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-6);
      min-inline-size: 0;
    }
    &__phone-row :deep(.media-pathbar:has(.media-pathbar__editor)) {
      flex: 1 1 100%;
    }
    &__phone-row :deep(.media-pathbar__editor) {
      flex: 1 1 auto;
    }
    &__phone-row :deep(.media-pathbar > .ui-button) {
      block-size: var(--k-h-control);
      inline-size: var(--k-h-control);
    }
    &__phone {
      display: inline-flex;
      flex: 0 1 auto;
      justify-content: flex-start;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    &__phone :deep(.ui-button__label) {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      gap: var(--k-space-6);
      min-inline-size: 0;
    }
    &__phone-text {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    &__panel {
      display: none;
    }

    &--open &__panel {
      display: flex;
      max-block-size: 40svh;
      margin-block-start: var(--k-space-6);
      border: var(--k-line) solid var(--k-border);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);
    }
  }
}
</style>
