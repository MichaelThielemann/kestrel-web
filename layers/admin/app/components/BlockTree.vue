<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { computed, ref, useId, watch } from 'vue'
import { blockExcerpt, type BlockRow, type BlockTreeCtx } from '../utils/block-tree'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { slotLabel } from '../utils/slot-label'
import BlockTree from './BlockTree.vue'
import BlockTreeRow from './BlockTreeRow.vue'
import BlockPicker from './BlockPicker.vue'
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

    parentId?: string | null
    slotName?: string | null
    slotTitle?: string | null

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

const picking = ref(false)
const addLabel = computed(() => (props.slotTitle ? t('blocks.addInto', { slot: props.slotTitle }) : t('blocks.add')))

function onRowMenu(id: string, action: string): void {
  if (action === 'duplicate') props.ctx.ops.duplicate(id)
  else if (action === 'copy') props.ctx.ops.copy(id)
  else if (action === 'paste') props.ctx.ops.pasteAfter(id)
  else if (action === 'remove') props.ctx.ops.remove(id)
}

function onMove(block: BlockRow, index: number, dir: -1 | 1): void {
  props.ctx.ops.move(block.id, dir)
  props.ctx.announce(t('blocks.moved', { label: labelOf(block), pos: index + dir + 1, total: props.blocks.length }))
}

function openPicker(): void {
  picking.value = true
  props.ctx.clipboard.refresh()
}
function pick(type: string): void {
  picking.value = false

  requestAnimationFrame(() => props.ctx.ops.add(props.parentId ?? null, props.slotName ?? null, type))
}
function pasteFromPicker(): void {
  picking.value = false
  props.ctx.clipboard.pasteInto(props.parentId ?? null, props.slotName ?? null)
}

const { listEl, dragIndex, dropGap, onHandleDown, onHandleMove, onHandleUp, onHandleCancel } = useBlockPointerDrag({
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
      <span class="block-tree__root-icon" aria-hidden="true"><KestrelUiIcon name="file-text" :size="14" /></span>
      <span class="block-tree__root-label">{{ t('blocks.page') }}</span>
    </KestrelUiButton>

    <p v-if="sectionLabel" class="block-tree__section">
      <span class="block-tree__section-icon" aria-hidden="true"><KestrelUiIcon name="list" :size="14" /></span>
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
        }"
        :data-type="block.type"
        :data-block-id="block.id"
        :aria-invalid="hasDirectError(block) ? 'true' : undefined"
      >
        <div v-if="dropGap === i" class="block-tree__indicator" aria-hidden="true"></div>

        <BlockTreeRow
          :label="labelOf(block)"
          :excerpt="excerptOf(block)"
          :excerpt-full="blockExcerpt(block, ctx.byName[block.type], true)"
          :index="i"
          :total="blocks.length"
          :disabled="disabled"
          :readonly="readonly"
          :selected="selectedId === block.id"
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

        <div v-if="i === blocks.length - 1 && dropGap === blocks.length" class="block-tree__indicator block-tree__indicator--after" aria-hidden="true"></div>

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
            />
          </div>
        </div>
      </li>
    </ul>

    <p v-if="blocks.length" :id="moveHintId" class="block-tree__sr-only">{{ t('blocks.moveHint') }}</p>

    <div v-if="!readonly" class="block-tree__add">
      <KestrelUiButton
        variant="bare"
        class="block-tree__add-btn"
        :class="{ 'block-tree__add-btn--active': picking }"
        :disabled="disabled"
        aria-haspopup="dialog"
        :aria-expanded="picking"
        @click="openPicker"
      >
        <KestrelUiIcon name="plus" :size="15" />
        <span>{{ addLabel }}</span>
      </KestrelUiButton>

      <BlockPicker
        :open="picking"
        :types="ctx.allowedTypes"
        :lang="lang"
        :disabled="disabled"
        :paste-count="ctx.clipboard.count"
        :aliased-blocks="ctx.aliasedBlocks"
        @update:open="picking = $event"
        @pick="pick"
        @paste="pasteFromPicker"
        @jump="ctx.ops.jumpTo"
      />
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-tree {
    --block-tree-gutter: calc(1rem + var(--space-1));
    --block-tree-text-inset: calc(var(--block-tree-gutter) + 3px + var(--space-2));

    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    font-size: var(--text-sm);

    &__root {
      @include mixins.focus-ring;
      display: flex;
      align-items: center;
      gap: var(--space-1);
      width: 100%;
      min-width: 0;
      padding: 0;
      border: 0;
      background: transparent;
      font: inherit;
      font-weight: var(--weight-medium);
      text-align: left;
      color: var(--color-text-muted);
      cursor: pointer;
    }

    &__root-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 1rem;
      height: 1.5rem;
      color: var(--color-text-subtle);
    }

    &__root-label {
      @include mixins.accent-slot;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: var(--space-1) var(--space-2);
    }

    &__root:hover .block-tree__root-label {
      background: var(--color-hover);
    }

    &__root--selected .block-tree__root-label {
      @include mixins.selected-accent;
      color: var(--color-text);
    }

    &__section {
      display: flex;
      align-items: center;
      gap: var(--space-1);
      margin: 0;
      color: var(--color-text-muted);
      font-weight: var(--weight-medium);
    }
    &__section-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 1rem;
      height: 1.5rem;
    }
    &__section-text {
      padding: var(--space-1) var(--space-2);
      border-inline-start: 3px solid transparent;
    }

    &__empty {
      margin: 0;
      padding: var(--space-1) var(--space-2);
      padding-inline-start: var(--block-tree-text-inset);
      color: var(--color-text-muted);
    }

    &__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    &__node {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
    }
    &__node--dragging {
      opacity: 0.5;
    }

    &__indicator {
      position: absolute;
      z-index: 1;
      top: -3px;
      left: 0;
      right: 0;
      height: 2px;
      border-radius: var(--radius-full);
      background: var(--color-primary);
      pointer-events: none;

      &--after {
        top: auto;
        bottom: -3px;
      }
    }

    &__sr-only {
      @include mixins.sr-only;
    }

    &__slots {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);

      margin: 2px 0 var(--space-1) var(--space-1);
      padding-left: var(--space-2);
      border-left: 1px solid var(--color-border);
    }
    &__slot {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    &__slot-label {
      overflow: hidden;
      padding: 0 var(--space-2);
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--text-xs);
      font-weight: var(--weight-medium);
      color: var(--color-text-muted);
    }

    &__add {
      position: relative;
      margin-top: 2px;
    }
    &__add-btn {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
      width: 100%;
      padding: var(--space-1) var(--space-2);
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-muted);
      font: inherit;
      font-size: var(--text-sm);
      text-align: left;
      cursor: pointer;
      min-width: 0;
      transition:
        background-color var(--motion-fast) var(--ease-standard),
        color var(--motion-fast) var(--ease-standard);

      &:hover:not(:disabled) {
        background: var(--color-hover);
        color: var(--color-text);
      }
      &:focus-visible {
        outline: 2px solid var(--color-focus);
        outline-offset: -2px;
      }
      > svg {
        flex-shrink: 0;
        margin-top: 0.1875rem;
      }
      &:disabled {
        opacity: 0.5;
        cursor: default;
      }
    }

    &__add-btn--active,
    &__add-btn--active:hover:not(:disabled) {
      background: var(--color-primary-solid);
      color: var(--color-on-primary);
    }
  }
}
</style>
