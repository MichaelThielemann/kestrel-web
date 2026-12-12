<script setup lang="ts">
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { BlockTreeCtx } from '../utils/block-tree'
import { blockDisplayName, collectAliasedBlocks, errorBearingIds, firstMatchingId, findInTree } from '../utils/block-tree'
import { useBlockAliases } from '../composables/useBlockAliases'
import { boundaryCast } from '#kestrel/cast'
import { blocksWithImages } from '#kestrel-admin/composables/useBlocks'
import { useBlockClipboard } from '#kestrel-admin/composables/useBlockClipboard'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useBlockTree } from '#kestrel-admin/composables/useBlockTree'
import { useEditorFormContext } from '#kestrel-admin/utils/editor-form-context'
import { useInvalidInputNotice } from '#kestrel-admin/composables/useInvalidInputNotice'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

const { t, lang } = useT()
const ctx = useEditorFormContext()
const { values, setField, saving, locale, blocksField } = ctx
const readOnly = computed(() => saving.value || !ctx.canWrite.value)

const byName = computed<Record<string, SerializedBlock>>(() => Object.fromEntries(blocksWithImages.map((b) => [b.name, b])))
const allowedTypes = computed(() => blocksWithImages)

const key = blocksField.value
const content = computed<unknown[]>({
  get: () => boundaryCast<unknown[] | undefined>(values[key], 'json') ?? [],
  set: (v) => setField(key, v),
})
const bodyLocalized = computed(() => ctx.fields.value[key]?.localized === true)
const aliasBinding = useBlockAliases({ fields: ctx.fields.value, values, locale, setField })
const tree = useBlockTree(
  content,
  byName,
  undefined,
  (v, coalesceAs) => setField(key, v, coalesceAs),
  aliasBinding?.aliases,
  aliasBinding?.setAliases,
)
const { selectedId, selectedBlock } = tree
useInvalidInputNotice(selectedId, ctx)

const { collections } = useCollections()
const hideable = computed(() => collections.value.find((c) => c.name === ctx.pageFieldsBindings.value.collection)?.blocks?.hideable === true)

const toast = useToast()
const clipboard = useBlockClipboard(tree, { t, toast, hideable: () => hideable.value })

const canvasNodes = computed(() => boundaryCast<BlockNode[]>(tree.blocks.value, 'json'))

const fieldsPane = ref<HTMLElement | null>(null)
const focusRequest = ref<{ id: string } | null>(null)

const liveMessage = ref('')
function announce(message: string): void {
  liveMessage.value = message === liveMessage.value ? `${message}\u200B` : message
}

function addAndFocus(parentId: string | null, slotName: string | null, type: string): void {
  tree.add(parentId, slotName, type)
  let attempts = 0
  const tryFocus = () => {
    const candidates = [...(fieldsPane.value?.querySelectorAll<HTMLElement>('input:not([type="hidden"]), textarea, select, [contenteditable="true"]') ?? [])]

    const first = candidates.find((el) => !el.closest('.ui-rt-toolbar'))
    if (first) first.focus()
    else if (++attempts < 60) requestAnimationFrame(tryFocus)
  }
  void nextTick(tryFocus)
}

function setHidden(id: string, hidden: boolean): void {
  const block = findInTree(tree.blocks.value, id)?.block
  if (!block || !ctx.canWrite.value || (hidden && !hideable.value)) return
  tree.setHidden(id, hidden)
  announce(t(hidden ? 'blocks.hiddenAnnounce' : 'blocks.shownAnnounce', { name: blockDisplayName(block, byName.value[block.type], lang.value) }))
}

function jumpTo(id: string): void {
  tree.select(id)
  focusRequest.value = { id }
}

const treeCtx: BlockTreeCtx = {
  byName: byName.value,
  allowedTypes: allowedTypes.value,
  get aliasedBlocks() { return aliasBinding ? collectAliasedBlocks(tree.blocks.value) : [] },
  get hideable() { return hideable.value },
  ops: {
    select: tree.select,
    add: addAndFocus,
    remove: tree.remove,
    move: tree.move,
    reorder: tree.reorder,
    duplicate: (id) => {
      const { droppedAliases } = tree.duplicate(id)
      if (droppedAliases.length) toast.info(t('blocks.aliasNotCopied', { aliases: droppedAliases.map((alias) => t('blocks.aliasQuote', { alias })).join(', ') }))
    },
    copy: (id) => { void clipboard.copy(id) },
    pasteAfter: (id) => { void clipboard.pasteAfter(id) },
    jumpTo,
    setHidden,
  },
  clipboard: {
    get count() { return clipboard.clipboardCount.value },
    refresh: clipboard.refreshLocal,
    pasteInto: (parentId, slotName) => { void clipboard.pasteInto(parentId, slotName) },
  },
  announce,
}

const directErrorIds = computed(() => new Set(ctx.blockErrors.value.keys()))
const errorIds = computed(() => errorBearingIds(tree.blocks.value, directErrorIds.value))
const errorMessages = computed(() => new Map([...ctx.blockErrors.value].map(([id, list]) => [id, list.map((e) => e.message)])))

ctx.registerRevealError(() => {
  const flagged = firstMatchingId(tree.blocks.value, directErrorIds.value)
  if (flagged) {
    tree.select(flagged)
    focusRequest.value = { id: flagged }
  } else if (selectedId.value) tree.select(null)
})

function onTreeKeydown(e: KeyboardEvent): void {
  if (!(e.metaKey || e.ctrlKey)) return
  const k = e.key.toLowerCase()
  if (k !== 'c' && k !== 'v') return
  if (k === 'v' && !ctx.canWrite.value) return
  const el = e.target instanceof HTMLElement ? e.target : null
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
  e.preventDefault()
  if (k === 'c') {
    if (selectedId.value) void clipboard.copy(selectedId.value)
  } else {
    void clipboard.pasteAfter(selectedId.value)
  }
}
</script>

<template>
  <div class="editor3">
    <nav class="editor3__tree" :aria-label="t('blocks.treeLabel')" @keydown="onTreeKeydown">
      <KestrelBlockTree
        root
        :section-label="t('blocks.treeLabel')"
        :blocks="tree.blocks.value"
        :selected-id="selectedId"
        :error-ids="errorIds"
        :error-messages="errorMessages"
        :ctx="treeCtx"
        :disabled="saving"
        :readonly="!ctx.canWrite.value"
        :focus-request="focusRequest"
      />
      <span class="editor3__live" aria-live="polite">{{ liveMessage }}</span>
    </nav>

    <KestrelBlocksPreviewPane :content="canvasNodes" :selected-id="selectedId" @select="tree.select" />

    <section ref="fieldsPane" class="editor3__fields" :aria-label="t('blocks.fieldsLabel')">

      <KestrelBlockFields
        v-if="selectedBlock"
        :key="selectedBlock.id"
        :block="selectedBlock"
        :def="byName[selectedBlock.type]"
        :locale="locale"
        :aliasable="aliasBinding !== null"
        :hideable="hideable"
        :localized="bodyLocalized"
        :disabled="readOnly"
        :errors="ctx.blockErrors.value.get(selectedBlock.id)"
        @update="(k, v) => selectedId && tree.setProp(selectedId, k, v)"
        @update-alias="(v) => selectedId && tree.setAlias(selectedId, v)"
        @update-hidden="(v) => selectedId && setHidden(selectedId, v)"
      />
      <template v-else>
        <p class="editor3__pane-label">{{ t('blocks.pageFields') }}</p>
        <KestrelPageFieldsPane v-bind="ctx.pageFieldsBindings.value" v-on="ctx.pageFieldsHandlers" />
      </template>
    </section>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .editor3 {
    display: grid;
    grid-template-columns: minmax(0, 17rem) minmax(0, 1fr) minmax(0, 22rem);
    gap: var(--space-2);
    flex: 1 1 auto;
    min-height: 0;

    @media (max-width: 1100px) {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: max-content;

      overflow-x: hidden;
      overflow-y: auto;
      .editor3__tree,
      .editor3__preview,
      .editor3__fields {
        overflow: visible;
        min-width: 0;
      }
    }

    &__pane-label {
      margin: 0;
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
      color: var(--color-text-muted);
    }

    &__tree,
    &__fields,
    &__preview {
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      padding: var(--space-3);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
    }

    &__tree {
      --text-base: 0.875rem;
      --text-sm: 0.8125rem;
      --text-lg: 1rem;
      --text-xl: 1.125rem;
      --space-3: 0.5rem;
      --space-4: 0.75rem;
      --space-5: 1rem;
      font-size: var(--text-base);
      line-height: 1.4;
    }
    &__preview {
      background: var(--color-bg);
    }

    &__live {
      @include mixins.sr-only;
    }
  }
}
</style>
