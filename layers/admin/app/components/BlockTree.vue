<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  blockExcerpt,
  blockTypeLabel,
  errorBearingIds,
  hasChildBlocks,
  type BlockRow,
  type BlockTreeCtx,
} from '../utils/block-tree'
import { indentStyle, rootIndent, slotIndent, titleIndent, type BlockTreeIndent } from '../utils/block-tree-indent'
import type { FailedBlockText } from '../utils/render-failure'
import { slotLabel } from '../utils/slot-label'
import BlockTree from './BlockTree.vue'
import BlockTreeRow from './BlockTreeRow.vue'
import BlockTreeAdd from './BlockTreeAdd.vue'
import BlockTreeSlot from './BlockTreeSlot.vue'
import { provideBlockTreeCollapse, useBlockTreeCollapse } from '#kestrel-admin/composables/useBlockTreeCollapse'
import { useBlockPointerDrag } from '#kestrel-admin/composables/useBlockPointerDrag'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    blocks: BlockRow[]
    selectedId: string | null

    errorIds?: Set<string>

    errorMessages?: Map<string, string[]>
    markNames?: Map<string, string>
    gapNames?: Map<string, string>
    gapIds?: Set<string>
    limitMessages?: Map<string, string[]>
    failedBlocks?: ReadonlyMap<string, FailedBlockText>
    uploadingIds?: ReadonlySet<string>
    unmarkedFailures?: number
    ctx: BlockTreeCtx
    disabled?: boolean
    readonly?: boolean

    rootLabel?: string
    slotTitle?: string | null
    hiddenParent?: boolean

    root?: boolean

    indent?: BlockTreeIndent

    focusRequest?: { id: string } | null
  }>(),
  {
    errorIds: () => new Set<string>(),
    errorMessages: () => new Map<string, string[]>(),
    markNames: () => new Map<string, string>(),
    gapNames: () => new Map<string, string>(),
    gapIds: () => new Set<string>(),
    limitMessages: () => new Map<string, string[]>(),
    failedBlocks: () => new Map<string, FailedBlockText>(),
    uploadingIds: () => new Set<string>(),
    focusRequest: null,
    indent: () => rootIndent,
    unmarkedFailures: 0,
  },
)

const { t, lang } = useT()

const collapse = props.root
  ? provideBlockTreeCollapse(
      () => props.blocks,
      () => props.selectedId,
      () => props.focusRequest?.id ?? null,
    )
  : useBlockTreeCollapse()

const slotNamesOf = (type: string): string[] => props.ctx.byName[type]?.slots ?? []
const slotLabelOf = (type: string, name: string): string =>
  slotLabel(props.ctx.byName[type], name, lang.value) ?? t('blocks.slotDefault')
const childIndent = (type: string): BlockTreeIndent => slotIndent(props.indent, slotNamesOf(type).length)
const labelOf = (block: BlockRow): string => blockTypeLabel(block, props.ctx.byName[block.type], lang.value)
const iconOf = (block: BlockRow): string => props.ctx.byName[block.type]?.icon ?? 'layout-grid'

const excerptOf = (block: BlockRow): string => blockExcerpt(block, props.ctx.byName[block.type])

const hasDirectError = (block: BlockRow): boolean => props.errorMessages.has(block.id)
const hasLimit = (block: BlockRow): boolean => !hasDirectError(block) && props.limitMessages.has(block.id)
const failedIds = computed(() => errorBearingIds(props.blocks, new Set(props.failedBlocks.keys())))
const hasNestedFailure = (block: BlockRow): boolean =>
  !props.failedBlocks.has(block.id) && failedIds.value.has(block.id)
const uploadingWithin = computed(() => errorBearingIds(props.blocks, new Set(props.uploadingIds)))
const isUploading = (block: BlockRow): boolean =>
  props.uploadingIds.has(block.id) || (collapse.isCollapsed(block.id) && uploadingWithin.value.has(block.id))
const hasNestedGap = (block: BlockRow): boolean => !props.gapNames.has(block.id) && props.gapIds.has(block.id)
const hasNestedError = (block: BlockRow): boolean => !hasDirectError(block) && props.errorIds.has(block.id)

const rootEl = ref<HTMLElement | null>(null)

const stopFocusWatch = watch(
  () => props.focusRequest,
  (request) => {
    if (!props.root || !request) return
    const el = rootEl.value?.querySelector<HTMLElement>(`[data-block-id="${request.id}"] .block-tree__node-label`)
    if (!el) return
    el.focus()
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)
onUnmounted(stopFocusWatch)

function onRowMenu(id: string, action: string): void {
  if (action === 'duplicate') props.ctx.ops.duplicate(id)
  else if (action === 'copy') props.ctx.ops.copy(id)
  else if (action === 'paste') props.ctx.ops.pasteAfter(id)
  else if (action === 'hide' || action === 'show') props.ctx.ops.setHidden?.(id, action === 'hide')
  else if (action === 'remove') props.ctx.ops.remove(id)
}

function onMove(block: BlockRow, index: number, dir: -1 | 1): void {
  props.ctx.ops.move(block.id, dir)
  props.ctx.announce(t('blocks.moved', { label: labelOf(block), pos: index + dir + 1, total: props.blocks.length }))
}

const { listEl, dragIndex, dragOffset, showsGap, onHandleDown, onHandleMove, onHandleUp, onHandleCancel } =
  useBlockPointerDrag({
    disabled: () => (props.disabled ?? false) || (props.readonly ?? false),
    count: () => props.blocks.length,
    keys: () => props.blocks.map((block) => block.id),
    commit: (from, to) => {
      const block = props.blocks[from]
      if (!block) return
      props.ctx.ops.reorder(block.id, to)
      props.ctx.announce(t('blocks.moved', { label: labelOf(block), pos: to + 1, total: props.blocks.length }))
    },
  })

function onKeydown(event: KeyboardEvent): void {
  const target = event.target
  if (!props.root || !(target instanceof HTMLElement) || !target.classList.contains('block-tree__node-label')) return
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const stops = [...(rootEl.value?.querySelectorAll<HTMLElement>('.block-tree__root, .block-tree__node-label') ?? [])]
  const at = stops.indexOf(target)
  const node = target.closest<HTMLElement>('[data-block-id]')
  const expanded = target.getAttribute('aria-expanded')
  const id = node?.dataset.blockId
  let next: HTMLElement | null | undefined
  if (event.key === 'ArrowDown') next = stops[at + 1]
  else if (event.key === 'ArrowUp') next = stops[at - 1]
  else if (event.key === 'ArrowRight' && id && expanded !== null) {
    if (expanded === 'false') collapse.expand(id)
    else next = stops[at + 1]
  } else if (event.key === 'ArrowLeft') {
    if (id && expanded === 'true') collapse.collapse(id)
    else
      next = node?.parentElement
        ?.closest<HTMLElement>('[data-block-id]')
        ?.querySelector<HTMLElement>('.block-tree__node-label')
  } else return
  event.preventDefault()
  next?.focus()
}
</script>

<template>
  <div ref="rootEl" class="block-tree" @keydown="onKeydown">
    <div v-if="root" class="block-tree__head">
      <h2 class="block-tree__title">{{ t('blocks.structureTitle') }}</h2>
      <KestrelUiFieldHelp :name="t('blocks.structureTitle')" side="bottom">{{
        t('blocks.structureHelp')
      }}</KestrelUiFieldHelp>
      <BlockTreeAdd v-if="!readonly" variant="header" :ctx="ctx" :disabled="disabled" />
    </div>

    <KestrelUiButton
      v-if="root"
      variant="bare"
      class="block-tree__row block-tree__root"
      :class="{ 'block-tree__row--selected': selectedId === null }"
      :aria-pressed="selectedId === null"
      @click="ctx.ops.select(null)"
    >
      <span class="block-tree__root-icon" aria-hidden="true"><KestrelUiIcon name="file-text" :size="16" /></span>
      <span class="block-tree__root-label">{{ rootLabel ?? t('blocks.page') }}</span>
    </KestrelUiButton>

    <p v-if="root && unmarkedFailures" class="block-tree__unmarked">
      {{
        t(unmarkedFailures === 1 ? 'blocks.renderFailedUnmarkedOne' : 'blocks.renderFailedUnmarked', {
          count: unmarkedFailures,
        })
      }}
    </p>

    <KestrelUiEmptyState
      v-if="root && !blocks.length"
      class="block-tree__empty"
      icon="layout-grid"
      :title="t('blocks.empty')"
    />

    <ul
      v-if="blocks.length"
      ref="listEl"
      class="block-tree__list"
      :class="{ 'block-tree__list--deep': indent.level > 2, 'block-tree__list--deepest': indent.level > 4 }"
      :style="indentStyle(indent)"
      :aria-label="slotTitle || undefined"
    >
      <li
        v-for="(block, i) in blocks"
        :key="block.id"
        class="block-tree__node"
        :class="{
          'block-tree__node--selected': selectedId === block.id,
          'block-tree__node--error': hasDirectError(block) || failedBlocks.has(block.id),
          'block-tree__node--limit': hasLimit(block),
          'block-tree__node--dragging': dragIndex === i,
          'is-dragging': dragIndex === i,
        }"
        :style="dragIndex === i ? { transform: `translateY(${dragOffset}px)` } : undefined"
        :data-type="block.type"
        :data-block-id="block.id"
        :aria-invalid="hasDirectError(block) ? 'true' : undefined"
      >
        <div v-if="showsGap(i)" class="block-tree__indicator is-drop-target" aria-hidden="true"></div>

        <BlockTreeRow
          :label="labelOf(block)"
          :excerpt="excerptOf(block)"
          :excerpt-full="blockExcerpt(block, ctx.byName[block.type], true)"
          :icon="iconOf(block)"
          :index="i"
          :total="blocks.length"
          :disabled="disabled"
          :readonly="readonly"
          :selected="selectedId === block.id"
          :hidden="block.hidden === true"
          :kept="ctx.keptBlocks?.get(block.id)"
          :hidden-by-parent="hiddenParent"
          :hideable="ctx.hideable && !readonly"
          :direct-error="hasDirectError(block)"
          :nested-error="hasNestedError(block)"
          :over-limit="hasLimit(block)"
          :limit-message="limitMessages.get(block.id)?.join('\n')"
          :failed-mark="failedBlocks.get(block.id)?.mark"
          :failed-message="failedBlocks.get(block.id)?.message"
          :nested-failure="hasNestedFailure(block)"
          :error-message="errorMessages.get(block.id)?.join('\n')"
          :mark-name="markNames.get(block.id)"
          :gap-name="gapNames.get(block.id)"
          :nested-gap="hasNestedGap(block)"
          :uploading="isUploading(block)"
          :collapsible="hasChildBlocks(block) || slotNamesOf(block.type).length > 1"
          :expanded="!collapse.isCollapsed(block.id)"
          @select="ctx.ops.select(block.id)"
          @toggle="collapse.toggle(block.id)"
          @move="(dir) => onMove(block, i, dir)"
          @menu="(action) => onRowMenu(block.id, action)"
          @pointerdown="onHandleDown(i, $event)"
          @pointermove="onHandleMove($event)"
          @pointerup="onHandleUp($event)"
          @pointercancel="onHandleCancel($event)"
        >
          <template v-if="slotNamesOf(block.type).length === 1 && !readonly" #add>
            <BlockTreeAdd
              :ctx="ctx"
              :disabled="disabled"
              :parent-id="block.id"
              :slot-name="slotNamesOf(block.type)[0]"
              :label="t('blocks.addToBlock', { name: labelOf(block) })"
            />
          </template>
        </BlockTreeRow>

        <div
          v-if="i === blocks.length - 1 && showsGap(blocks.length)"
          class="block-tree__indicator block-tree__indicator--after is-drop-target"
          aria-hidden="true"
        ></div>

        <div v-if="slotNamesOf(block.type).length && !collapse.isCollapsed(block.id)" class="block-tree__slots">
          <template v-for="name in slotNamesOf(block.type)" :key="name">
            <BlockTreeSlot
              v-if="slotNamesOf(block.type).length > 1"
              :label="slotLabelOf(block.type, name)"
              :indent="titleIndent(childIndent(block.type))"
              :ctx="ctx"
              :disabled="disabled"
              :readonly="readonly"
              :parent-id="block.id"
              :slot-name="name"
            />
            <BlockTree
              :blocks="(block.slots?.[name] as BlockRow[]) ?? []"
              :selected-id="selectedId"
              :error-ids="errorIds"
              :error-messages="errorMessages"
              :mark-names="markNames"
              :gap-names="gapNames"
              :gap-ids="gapIds"
              :limit-messages="limitMessages"
              :failed-blocks="failedBlocks"
              :uploading-ids="uploadingIds"
              :ctx="ctx"
              :disabled="disabled"
              :readonly="readonly"
              :indent="childIndent(block.type)"
              :slot-title="slotNamesOf(block.type).length > 1 ? slotLabelOf(block.type, name) : labelOf(block)"
              :hidden-parent="hiddenParent || block.hidden === true"
            />
          </template>
        </div>
      </li>
    </ul>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    --block-tree-gutter: calc(var(--k-line) + var(--k-space-4) + 20px + var(--k-space-2));
    --block-tree-text-inset: calc(var(--block-tree-gutter) + var(--k-space-6));

    container: block-tree / inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__list,
    &__group {
      --block-tree-indent: calc(var(--block-tree-depth, 0) * 16px);
    }

    @container block-tree (max-width: 20rem) {
      &__list,
      &__group {
        --block-tree-indent: var(--block-tree-narrow, 0px);
      }

      &__list--deep .block-tree__row {
        gap: 0;
      }

      &__list--deepest {
        --block-tree-icon-room: 0px;

        .block-tree__type-icon {
          display: none;
        }
      }
    }

    &__root {
      @include mixins.focus-ring;
      width: 100%;
      min-width: 0;
      padding-block: 0;
      padding-inline-end: var(--k-line);
      background: transparent;
      font: inherit;
      font-weight: var(--k-weight-medium);
      text-align: left;
      color: var(--k-text);
      cursor: pointer;

      &.block-tree__row--selected {
        font-weight: var(--k-weight-semibold);
      }
    }

    &__root-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 20px;
      height: var(--k-h-target-min);
      color: var(--k-text-muted);
    }

    &__root-label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 0 var(--k-space-8) 0 var(--k-space-4);
    }

    &__head {
      @include mixins.bar-height;
      position: sticky;
      top: calc(-1 * var(--k-space-4));
      z-index: 5;
      display: flex;
      flex-shrink: 0;
      align-items: center;
      margin: calc(-1 * var(--k-space-4)) calc(-1 * var(--k-space-4)) 0;
      padding-inline: var(--k-space-12) var(--k-space-6);
      background: var(--k-bg-surface);
    }

    &__title {
      min-width: 0;
      margin: 0;
      overflow: hidden;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__head > .block-tree__add {
      margin-inline-start: auto;
    }

    &__head .block-tree__add-btn {
      min-block-size: var(--k-h-row);
      padding-block: 0;
    }

    &__empty {
      margin: var(--k-space-4);
    }

    &__unmarked {
      margin: 0;
      padding: 0 var(--k-space-6) var(--k-space-4) var(--block-tree-text-inset);
      color: var(--k-danger-text);
    }

    &__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
    }

    &__node {
      position: relative;
      display: flex;
      flex-direction: column;
    }

    &__node.is-dragging {
      z-index: 3;

      > .block-tree__row {
        translate: 0 calc(var(--k-h-row) / 2 + var(--k-space-8));
        outline: var(--k-line) solid var(--k-accent);
        outline-offset: calc(-1 * var(--k-line));
        background-color: var(--k-bg-surface);
        box-shadow: var(--k-shadow-drag);
        cursor: grabbing;
      }
    }

    &__indicator {
      position: absolute;
      z-index: 4;
      top: -1px;
      inset-inline: var(--block-tree-indent, 0px) 0;
      height: var(--k-line-strong);
      border-radius: var(--k-radius-full);
      background: var(--k-accent);
      box-shadow: 0 0 0 var(--k-line) var(--k-bg-surface);
      pointer-events: none;

      &--after {
        top: auto;
        bottom: -1px;
      }
    }

    &__sr-only {
      @include mixins.sr-only;
    }

    &__slots {
      display: flex;
      flex-direction: column;
    }
  }
}
</style>
