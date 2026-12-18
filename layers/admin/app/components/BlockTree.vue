<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { ref, useId, watch } from 'vue'
import { blockExcerpt, type BlockRow, type BlockTreeCtx } from '../utils/block-tree'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { slotLabel } from '../utils/slot-label'
import BlockTree from './BlockTree.vue'
import BlockTreeRow from './BlockTreeRow.vue'
import BlockTreeAdd from './BlockTreeAdd.vue'
import { useBlockPointerDrag } from '#kestrel-admin/composables/useBlockPointerDrag'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    blocks: BlockRow[]
    selectedId: string | null

    errorIds?: Set<string>

    errorMessages?: Map<string, string[]>
    ctx: BlockTreeCtx
    disabled?: boolean
    readonly?: boolean

    rootLabel?: string
    parentId?: string | null
    slotName?: string | null
    slotTitle?: string | null
    hiddenParent?: boolean

    root?: boolean

    sectionLabel?: string

    focusRequest?: { id: string } | null
  }>(),
  { errorIds: () => new Set<string>(), errorMessages: () => new Map<string, string[]>(), sectionLabel: '', focusRequest: null },
)

const { t, lang } = useT()

const slotNamesOf = (type: string): string[] => props.ctx.byName[type]?.slots ?? []
const slotLabelOf = (type: string, name: string): string => slotLabel(props.ctx.byName[type], name, lang.value) ?? t('blocks.slotDefault')
const labelOf = (block: BlockRow): string => resolveLocalized(props.ctx.byName[block.type]?.label, lang.value) ?? humanizeFieldName(block.type)

const excerptOf = (block: BlockRow): string => blockExcerpt(block, props.ctx.byName[block.type])

const hasDirectError = (block: BlockRow): boolean => props.errorMessages.has(block.id)
const hasNestedError = (block: BlockRow): boolean => !hasDirectError(block) && props.errorIds.has(block.id)

const moveHintId = `${useId()}-move-hint`

const rootEl = ref<HTMLElement | null>(null)

watch(() => props.focusRequest, (request) => {
  if (!props.root || !request) return
  const el = rootEl.value?.querySelector<HTMLElement>(`[data-block-id="${request.id}"] .block-tree__node-label`)
  if (!el) return
  el.focus()
  if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })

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

const { listEl, dragIndex, dropGap, dragOffset, onHandleDown, onHandleMove, onHandleUp, onHandleCancel } = useBlockPointerDrag({
  disabled: () => (props.disabled ?? false) || (props.readonly ?? false),
  count: () => props.blocks.length,
  commit: (from, to) => {
    const block = props.blocks[from]
    if (!block) return
    props.ctx.ops.reorder(block.id, to)
    props.ctx.announce(t('blocks.moved', { label: labelOf(block), pos: to + 1, total: props.blocks.length }))
  },
})
</script>

<template>
  <div ref="rootEl" class="block-tree">
    <KestrelUiButton
      v-if="root"
      variant="bare"
      class="block-tree__root"
      :class="{ 'block-tree__root--selected': selectedId === null }"
      :aria-pressed="selectedId === null"
      @click="ctx.ops.select(null)"
    >
      <span class="block-tree__root-icon" aria-hidden="true"><KestrelUiIcon name="file-text" :size="16" /></span>
      <span class="block-tree__root-label">{{ rootLabel ?? t('blocks.page') }}</span>
    </KestrelUiButton>

    <p v-if="sectionLabel" class="block-tree__section">
      <span class="block-tree__section-icon" aria-hidden="true"><KestrelUiIcon name="list" :size="16" /></span>
      <span class="block-tree__section-text">{{ sectionLabel }}</span>
    </p>

    <p v-if="root && !blocks.length" class="block-tree__empty">{{ t('blocks.empty') }}</p>

    <ul ref="listEl" class="block-tree__list">
      <li
        v-for="(block, i) in blocks"
        :key="block.id"
        class="block-tree__node"
        :class="{
          'block-tree__node--selected': selectedId === block.id,
          'block-tree__node--error': hasDirectError(block),
          'block-tree__node--dragging': dragIndex === i,
          'is-dragging': dragIndex === i,
        }"
        :style="dragIndex === i ? { transform: `translateY(${dragOffset}px)` } : undefined"
        :data-type="block.type"
        :data-block-id="block.id"
        :aria-invalid="hasDirectError(block) ? 'true' : undefined"
      >
        <div v-if="dropGap === i" class="block-tree__indicator is-drop-target" aria-hidden="true"></div>

        <BlockTreeRow
          :label="labelOf(block)"
          :excerpt="excerptOf(block)"
          :excerpt-full="blockExcerpt(block, ctx.byName[block.type], true)"
          :index="i"
          :total="blocks.length"
          :disabled="disabled"
          :readonly="readonly"
          :selected="selectedId === block.id"
          :hidden="block.hidden === true"
          :kept="ctx.keptIds?.has(block.id) === true"
          :hidden-by-parent="hiddenParent"
          :hideable="ctx.hideable && !readonly"
          :direct-error="hasDirectError(block)"
          :nested-error="hasNestedError(block)"
          :error-message="errorMessages.get(block.id)?.join('\n')"
          :move-hint-id="moveHintId"
          @select="ctx.ops.select(block.id)"
          @move="(dir) => onMove(block, i, dir)"
          @menu="(action) => onRowMenu(block.id, action)"
          @pointerdown="onHandleDown(i, $event)"
          @pointermove="onHandleMove($event)"
          @pointerup="onHandleUp($event)"
          @pointercancel="onHandleCancel($event)"
        />

        <div v-if="i === blocks.length - 1 && dropGap === blocks.length" class="block-tree__indicator block-tree__indicator--after is-drop-target" aria-hidden="true"></div>

        <div v-if="slotNamesOf(block.type).length" class="block-tree__slots">
          <div v-for="name in slotNamesOf(block.type)" :key="name" class="block-tree__slot">
            <span class="block-tree__slot-label" :title="slotLabelOf(block.type, name)">{{ slotLabelOf(block.type, name) }}</span>
            <BlockTree
              :blocks="(block.slots?.[name] as BlockRow[]) ?? []"
              :selected-id="selectedId"
              :error-ids="errorIds"
              :error-messages="errorMessages"
              :ctx="ctx"
              :disabled="disabled"
              :readonly="readonly"
              :parent-id="block.id"
              :slot-name="name"
              :slot-title="slotLabelOf(block.type, name)"
              :hidden-parent="hiddenParent || block.hidden === true"
            />
          </div>
        </div>
      </li>
    </ul>

    <p v-if="blocks.length" :id="moveHintId" class="block-tree__sr-only">{{ t('blocks.moveHint') }}</p>

    <BlockTreeAdd v-if="!readonly" :ctx="ctx" :disabled="disabled" :parent-id="parentId" :slot-name="slotName" :slot-title="slotTitle" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    --block-tree-gutter: calc(20px + var(--k-space-2) + var(--k-line));
    --block-tree-text-inset: calc(var(--block-tree-gutter) + var(--k-space-6));

    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__root {
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      width: 100%;
      min-width: 0;
      min-height: var(--k-h-row);
      padding: 0 0 0 var(--k-line);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      font: inherit;
      font-weight: var(--k-weight-medium);
      text-align: left;
      color: var(--k-text);
      cursor: pointer;
    }

    &__root-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 20px;
      height: var(--k-h-target-min);
      color: var(--k-text-secondary);
    }

    &__root-label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: var(--k-space-4) var(--k-space-8) var(--k-space-4) var(--k-space-10);
      border-radius: var(--k-radius-md);
      transition: background-color var(--k-duration) var(--k-ease);
    }

    &__root {
      @include mixins.hover {
        .block-tree__root-label {
          background: var(--k-bg-subtle);
        }
      }
    }

    &__root[aria-pressed='true'] .block-tree__root-label {
      background: var(--k-accent-tint);
      box-shadow: inset 4px 0 0 var(--k-accent);
      font-weight: var(--k-weight-semibold);
    }

    &__root[aria-pressed='true'] {
      @include mixins.hover {
        .block-tree__root-label {
          background: var(--k-accent-tint-hover);
        }
      }
    }

    &__section {
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      min-height: var(--k-h-row);
      margin: 0;
      padding-inline-start: var(--k-line);
      color: var(--k-text-secondary);
      font-weight: var(--k-weight-medium);
    }

    &__section-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 20px;
      height: var(--k-h-target-min);
    }

    &__section-text {
      padding: var(--k-space-4) var(--k-space-6);
    }

    &__empty {
      margin: 0;
      padding: var(--k-space-4) var(--k-space-6);
      padding-inline-start: var(--block-tree-text-inset);
      color: var(--k-text-secondary);
    }

    &__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
    }

    &__node {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
    }

    &__node.is-dragging {
      z-index: 2;

      > .block-tree__row {
        border-color: var(--k-accent);
        background: var(--k-bg-surface);
        box-shadow: var(--k-shadow-drag);
        cursor: grabbing;
      }
    }

    &__indicator {
      position: absolute;
      z-index: 1;
      top: -4px;
      left: 0;
      right: 0;
      height: 4px;
      border-radius: var(--k-radius-sm);
      pointer-events: none;

      &--after {
        top: auto;
        bottom: -4px;
      }
    }

    &__indicator.is-drop-target {
      border: var(--k-line-strong) dashed var(--k-accent);
      background: var(--k-accent-tint);
    }

    &__sr-only {
      @include mixins.sr-only;
    }

    &__slots {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      margin: var(--k-space-2) 0 var(--k-space-4) var(--k-space-8);
      padding-left: calc(var(--k-space-8) - var(--k-line));
      border-left: var(--k-line) solid var(--k-border);
    }

    &__slot {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
    }

    &__slot-label {
      overflow: hidden;
      padding: 0 var(--k-space-6);
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text-secondary);
    }
  }
}
</style>
