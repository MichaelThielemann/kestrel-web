<script setup lang="ts">
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { BlockTreeCtx } from '../utils/block-tree'
import {
  blockDisplayName,
  blockTypeLabel,
  collectAliasedBlocks,
  errorBearingIds,
  firstMatchingId,
  findInTree,
} from '../utils/block-tree'
import { collectionLabel } from '../utils/referrer-label'
import { KEPT_HINTS } from '../utils/conflict-blocks'
import type { FailedBlockText } from '../utils/render-failure'
import DeliveryRetry from './DeliveryRetry.vue'
import { useBlockAliases } from '../composables/useBlockAliases'
import { boundaryCast } from '#kestrel/cast'
import { blocksWithImages } from '#kestrel-admin/composables/useBlocks'
import { useBlockClipboard } from '#kestrel-admin/composables/useBlockClipboard'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useBlockTree } from '#kestrel-admin/composables/useBlockTree'
import { useBlockSource } from '#kestrel-admin/composables/useBlockSource'
import { useEditorFormContext } from '#kestrel-admin/utils/editor-form-context'
import { useEditorPanelView } from '#kestrel-admin/composables/useEditorPanelView'
import { refusedControl } from '../utils/go-to-place'
import { afterToastsPainted, revealAboveToasts } from '../utils/reveal-above-toasts'
import { revealInvalid } from '../utils/reveal'
import { useT } from '#kestrel-admin/composables/useT'
import { blockMarkTexts } from '../utils/row-gaps'
import { markedBlocks, perBlock } from '../utils/form-marks'
import type { BlockMarks } from '../composables/useEditFormValidation'
import { useToast } from '#kestrel-admin/composables/useToast'

const { t, lang } = useT()
const ctx = useEditorFormContext()
const { values, setField, saving, locale, blocksField } = ctx
const readOnly = computed(() => saving.value || !ctx.canWrite.value)

const byName = computed<Record<string, SerializedBlock>>(() =>
  Object.fromEntries(blocksWithImages.map((b) => [b.name, b])),
)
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
  ctx.blockAdded,
)
const { selectedId, selectedBlock } = tree
const blockSource = useBlockSource(ctx, key, byName, selectedBlock, content)
const selectedKept = computed(() =>
  selectedBlock.value ? ctx.keptBlocks?.value.get(selectedBlock.value.id) : undefined,
)

const { collections } = useCollections()
const ownCollection = computed(() => collections.value.find((c) => c.name === ctx.pageFieldsBindings.value.collection))
const hideable = computed(() => ownCollection.value?.blocks?.hideable === true)
const recordLabel = computed(() =>
  collectionLabel(ownCollection.value, ctx.pageFieldsBindings.value.collection, lang.value),
)

const toast = useToast()
const clipboard = useBlockClipboard(tree, { t, toast, hideable: () => hideable.value })

const selectedLabel = computed(() =>
  selectedBlock.value
    ? blockTypeLabel(selectedBlock.value, byName.value[selectedBlock.value.type], lang.value)
    : undefined,
)
const canvasNodes = computed(() => boundaryCast<BlockNode[]>(tree.blocks.value, 'json'))

const panel = useEditorPanelView(selectedId)
const viewOptions = computed(() => [
  { value: 'structure', label: t('blocks.viewStructure'), icon: 'list' as const },
  ctx.canWrite.value
    ? { value: 'fields', label: t('blocks.viewFields'), icon: 'pencil' as const }
    : { value: 'fields', label: t('blocks.viewFieldsReadOnly'), icon: 'file-text' as const },
])

function onViewChange(next: string | string[] | null | undefined): void {
  if (next === 'structure') panel.showStructure()
  else if (next === 'fields') panel.showFields()
}

function select(id: string | null): void {
  tree.select(id)
  if (!panel.isPhone.value) return
  panel.showFields()
  focusFieldsTitle()
}

function focusFieldsTitle(): void {
  void nextTick(() =>
    fieldsPane.value?.querySelector<HTMLElement>('.block-fields__title, .editor3__pane-label')?.focus(),
  )
}

const selectedPosition = computed(() => {
  if (!selectedId.value || !ctx.canWrite.value) return undefined
  const found = findInTree(tree.blocks.value, selectedId.value)
  return found ? { canUp: found.index > 0, canDown: found.index < found.siblings.length - 1 } : undefined
})

function moveSelected(dir: -1 | 1): void {
  const id = selectedId.value
  const found = id ? findInTree(tree.blocks.value, id) : null
  if (!id || !found) return
  tree.move(id, dir)
  const block = found.block
  treeCtx.announce(
    t('blocks.moved', {
      label: blockDisplayName(block, byName.value[block.type], lang.value),
      pos: found.index + dir + 1,
      total: found.siblings.length,
    }),
  )
}

const fieldsPane = ref<HTMLElement | null>(null)
const focusRequest = ref<{ id: string } | null>(null)

const liveMessage = ref('')
function announce(message: string): void {
  liveMessage.value = message === liveMessage.value ? `${message}\u200B` : message
}

function addAndFocus(parentId: string | null, slotName: string | null, type: string): void {
  tree.add(parentId, slotName, type)
  panel.showFields()
  let attempts = 0
  const tryFocus = () => {
    const candidates = [
      ...(fieldsPane.value?.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]), textarea, button[role="combobox"], [contenteditable="true"]',
      ) ?? []),
    ]

    const first = candidates.find((el) => !el.closest('.ui-rt-toolbar'))
    if (first) first.focus()
    else if (++attempts < 60) requestAnimationFrame(tryFocus)
  }
  void nextTick(tryFocus)
}

function removeBlock(id: string): void {
  tree.remove(id)
  const next = selectedId.value
  if (next && !panel.isPhone.value) focusRequest.value = { id: next }
  else
    void nextTick(() =>
      fieldsPane.value?.querySelector<HTMLElement>('.block-fields__title, .editor3__pane-label')?.focus(),
    )
}

function setHidden(id: string, hidden: boolean): void {
  const block = findInTree(tree.blocks.value, id)?.block
  if (!block || !ctx.canWrite.value || (hidden && !hideable.value)) return
  tree.setHidden(id, hidden)
  announce(
    t(hidden ? 'blocks.hiddenAnnounce' : 'blocks.shownAnnounce', {
      name: blockDisplayName(block, byName.value[block.type], lang.value),
    }),
  )
}

function insertMissing(): void {
  const { inserted, firstId } = blockSource.insertMissing()
  if (inserted === 0) return
  announce(
    t(inserted === 1 ? 'translationSource.blocksInserted' : 'translationSource.blocksInsertedPlural', { n: inserted }),
  )
  if (firstId) jumpTo(firstId)
}

function jumpTo(id: string): void {
  tree.select(id)
  panel.showStructure()
  focusRequest.value = { id }
}

function duplicateBlock(id: string): void {
  const { droppedAliases } = tree.duplicate(id)
  if (droppedAliases.length)
    toast.info(
      t('blocks.aliasNotCopied', {
        aliases: droppedAliases.map((alias) => t('blocks.aliasQuote', { alias })).join(', '),
      }),
    )
}

const treeCtx: BlockTreeCtx = {
  byName: byName.value,
  allowedTypes: allowedTypes.value,
  get aliasedBlocks() {
    return aliasBinding ? collectAliasedBlocks(tree.blocks.value) : []
  },
  get hideable() {
    return hideable.value
  },
  get keptBlocks() {
    return ctx.keptBlocks?.value
  },
  ops: {
    select,
    add: addAndFocus,
    remove: removeBlock,
    move: tree.move,
    reorder: tree.reorder,
    duplicate: duplicateBlock,
    copy: (id) => {
      void clipboard.copy(id)
    },
    pasteAfter: (id) => {
      void clipboard.pasteAfter(id)
    },
    jumpTo,
    setHidden,
  },
  clipboard: {
    get count() {
      return clipboard.clipboardCount.value
    },
    refresh: clipboard.refreshLocal,
    pasteInto: (parentId, slotName) => {
      void clipboard.pasteInto(parentId, slotName)
    },
  },
  announce,
}

const goneTypes = computed(() =>
  (ctx.canWrite.value ? (ctx.strays?.value ?? []) : []).flatMap(({ block, kind }) =>
    kind === 'type' && block !== null ? [block] : [],
  ),
)
const refusedGone = computed(() => goneTypes.value.filter((id) => ctx.refusedGone?.value.has(id)))
const directErrorIds = computed(() => new Set([...markedBlocks(ctx.blockErrors.value), ...refusedGone.value]))
const errorIds = computed(() => errorBearingIds(tree.blocks.value, directErrorIds.value))
type MarkTexts = ReturnType<typeof blockMarkTexts>
const textsOf = (list: BlockMarks, id: string) =>
  blockMarkTexts(list, byName.value[findInTree(tree.blocks.value, id)?.block.type ?? '']?.fields ?? {}, t, lang.value)
const namesByBlock = (texts: ReadonlyMap<string, MarkTexts>) =>
  new Map([...texts].flatMap(([id, { name }]) => (name === undefined ? [] : [[id, name] as const])))
const markTexts = computed(() => perBlock(ctx.blockErrors.value, textsOf))
const errorMessages = computed(
  () =>
    new Map([
      ...refusedGone.value.map((id): [string, string[]] => [id, [t('stray.type.text')]]),
      ...[...markTexts.value].map(([id, texts]): [string, string[]] => [id, texts.lines]),
    ]),
)
const markNames = computed(
  () =>
    new Map([...goneTypes.value.map((id) => [id, t('stray.type.text')] as const), ...namesByBlock(markTexts.value)]),
)
const gapNames = computed(() => namesByBlock(perBlock(ctx.blockGaps?.value ?? new Map<string, BlockMarks>(), textsOf)))
const gapIds = computed(() => errorBearingIds(tree.blocks.value, new Set(gapNames.value.keys())))
const limitMessages = computed(
  () =>
    new Map([
      ...[...(ctx.limitBlocks?.value ?? [])].map(([id, list]): [string, string[]] => [id, [...new Set(list)]]),
      ...goneTypes.value.map((id): [string, string[]] => [id, [t('stray.type.text')]]),
    ]),
)

const uploadingIds = computed(() => ctx.uploads?.uploadingBlocks.value ?? new Set<string>())
const failedBlocks = computed(() => ctx.failedBlocks?.value ?? new Map<string, FailedBlockText>())
const selectedFailure = computed(() =>
  selectedId.value === null ? undefined : failedBlocks.value.get(selectedId.value),
)

const stopRevealLimit = watch(
  () => ctx.blockReveal?.value,
  (request) => {
    if (!request) return
    if (request.inStructure) {
      jumpTo(request.id)
      return
    }
    tree.select(request.id || null)
    if (panel.isPhone.value) panel.showFields()
    if (request.id) focusRequest.value = { id: request.id }
  },
)
onUnmounted(stopRevealLimit)

ctx.registerRevealError(
  () => {
    const flagged = firstMatchingId(tree.blocks.value, directErrorIds.value)
    if (flagged) {
      tree.select(flagged)
      if (panel.isPhone.value) panel.showFields()
      void revealFieldError(flagged)
      return
    }
    const failed = Object.values(ctx.errors).some(Boolean)
    if (!failed && selectedId.value && limitMessages.value.has(selectedId.value)) return
    if (selectedId.value) tree.select(null)
    if (!failed) return
    if (panel.isPhone.value) panel.showFields()
    void revealFieldError(null)
  },
  () => {
    const flagged = firstMatchingId(tree.blocks.value, directErrorIds.value)
    return flagged !== null && (flagged !== selectedId.value || (panel.isPhone.value && panel.view.value !== 'fields'))
  },
)

async function revealFieldError(id: string | null): Promise<void> {
  await nextTick()
  if (fieldsPane.value) revealInvalid(fieldsPane.value)
  await nextTick()
  afterToastsPainted(() => {
    const target = fieldsPane.value && refusedControl(fieldsPane.value)
    if (!target) {
      if (id && !panel.isPhone.value) focusRequest.value = { id }
      return
    }
    target.focus({ preventScroll: true })
    void revealAboveToasts(target)
  })
}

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
  <div
    class="editor3"
    :class="{ 'editor3--phone': panel.isPhone.value }"
    :data-view="panel.isPhone.value ? panel.view.value : undefined"
  >
    <div v-if="panel.isPhone.value" class="editor3__switch">
      <KestrelUiButtonGroup
        :model-value="panel.view.value"
        :options="viewOptions"
        :aria-label="t('blocks.viewSwitch')"
        @update:model-value="onViewChange"
      />
    </div>
    <nav
      v-show="!panel.isPhone.value || panel.view.value === 'structure'"
      class="editor3__tree"
      :aria-label="t('blocks.treeLabel')"
      @keydown="onTreeKeydown"
    >
      <KestrelBlockTree
        root
        :root-label="recordLabel"
        :blocks="tree.blocks.value"
        :selected-id="selectedId"
        :error-ids="errorIds"
        :error-messages="errorMessages"
        :mark-names="markNames"
        :gap-names="gapNames"
        :gap-ids="gapIds"
        :limit-messages="limitMessages"
        :failed-blocks="failedBlocks"
        :uploading-ids="uploadingIds"
        :unmarked-failures="ctx.unmarkedFailures?.value"
        :ctx="treeCtx"
        :disabled="saving"
        :readonly="!ctx.canWrite.value"
        :focus-request="focusRequest"
      />
      <KestrelBlocksSource
        v-if="blockSource.source.value && blockSource.sourceOnly.value.length"
        :locale="blockSource.source.value.locale"
        :blocks="blockSource.sourceOnly.value"
        :can-copy="ctx.canWrite.value"
        :locked="saving"
        @copy="insertMissing"
      />
      <span class="editor3__live" aria-live="polite">{{ liveMessage }}</span>
    </nav>

    <KestrelBlocksPreviewPane
      v-show="!panel.isPhone.value || panel.view.value === 'structure'"
      :content="canvasNodes"
      :selected-id="selectedId"
      :selected-label="selectedLabel"
      @select="select"
    />

    <section
      v-show="!panel.isPhone.value || panel.view.value === 'fields'"
      ref="fieldsPane"
      class="editor3__fields"
      :aria-label="t('blocks.fieldsLabel')"
    >
      <KestrelBlockFields
        v-if="selectedBlock"
        :key="selectedBlock.id"
        :block="selectedBlock"
        :def="byName[selectedBlock.type]"
        :locale="locale"
        :aliasable="aliasBinding !== null"
        :hideable="hideable"
        :localized="bodyLocalized"
        :source="blockSource.counterpart.value"
        :disabled="readOnly"
        :errors="ctx.blockErrors.value.get(selectedBlock.id)"
        :gaps="ctx.blockGaps?.value.get(selectedBlock.id)"
        :position="selectedPosition"
        @update="(k, v) => selectedId && tree.setProp(selectedId, k, v)"
        @update-alias="(v) => selectedId && tree.setAlias(selectedId, v)"
        @update-hidden="(v) => selectedId && setHidden(selectedId, v)"
        @move="moveSelected"
        @duplicate="selectedId && duplicateBlock(selectedId)"
        @remove="selectedId && removeBlock(selectedId)"
      >
        <template v-if="selectedKept || selectedFailure" #notice>
          <KestrelUiAlert v-if="selectedFailure" variant="error" live="off" class="editor3__kept">
            <div class="editor3__failure">
              <p>
                {{ selectedFailure.message
                }}<template v-if="selectedFailure.where">{{ ' ' }}{{ selectedFailure.where }}</template>
              </p>
              <KestrelUiFixLine v-if="selectedFailure.fix" :fix="selectedFailure.fix" />
              <DeliveryRetry
                v-if="selectedFailure.render"
                :collection="ctx.pageFieldsBindings.value.collection"
                :record-id="ctx.pageFieldsBindings.value.id"
                @retried="ctx.followRetry?.()"
                @focus-lost="focusFieldsTitle"
              />
            </div>
          </KestrelUiAlert>
          <KestrelUiAlert v-if="selectedKept" variant="warning" class="editor3__kept">{{
            t(KEPT_HINTS[selectedKept])
          }}</KestrelUiAlert>
        </template>
      </KestrelBlockFields>
      <template v-else>
        <p class="editor3__pane-label" tabindex="-1">{{ recordLabel }}</p>
        <KestrelPageFieldsPane
          class="editor3__pane-body"
          v-bind="ctx.pageFieldsBindings.value"
          v-on="ctx.pageFieldsHandlers"
        />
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
    grid-template-columns: var(--k-w-structure) minmax(0, 1fr) var(--k-w-inspector);
    flex: 1 1 auto;
    min-height: 0;
    background: var(--k-bg-surface);

    &__tree,
    &__fields,
    &__preview {
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      scroll-padding-block: calc(var(--k-focus-width) + var(--k-focus-offset));
      display: flex;
      flex-direction: column;
      background: var(--k-bg-surface);
    }

    &__tree {
      scroll-padding-block-start: calc(var(--k-h-panel-head) + var(--k-focus-width) + var(--k-focus-offset));
      gap: var(--k-space-8);
      padding: var(--k-space-4);
      border-inline-end: var(--k-line) solid var(--k-border);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__preview {
      gap: var(--k-space-8);
      background: var(--k-bg-canvas);
    }

    &__fields {
      container-type: inline-size;
      overflow: hidden;
      border-inline-start: var(--k-line) solid var(--k-border);
    }

    &__failure {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }

    &__pane-label {
      @include mixins.focus-ring;
      @include mixins.bar-height;
      display: flex;
      align-items: center;
      position: sticky;
      inset-block-start: var(--editor-head-top, 0px);
      z-index: 1;
      flex: 0 0 auto;
      margin: 0;
      padding-inline: var(--editor-pane-inset, var(--k-space-10));
      background: var(--k-bg-surface);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text);
    }

    &__pane-body {
      flex: 1 1 auto;
      min-block-size: 0;
      overflow-y: auto;
      scroll-padding-block: calc(var(--k-focus-width) + var(--k-focus-offset));
      padding: var(--k-space-8) var(--editor-pane-inset, var(--k-space-10)) var(--k-space-16);
    }

    &__switch {
      padding: var(--k-space-8) var(--k-space-12);
      border-bottom: var(--k-line) solid var(--k-border);

      .ui-btngroup {
        display: flex;
      }
      .ui-btngroup__item {
        flex: 1 1 0;
        justify-content: center;
      }
    }

    &__live {
      @include mixins.sr-only;
    }

    @media (max-width: 999px) {
      grid-template-columns: var(--k-w-structure) minmax(0, 1fr);
      grid-template-rows: max-content max-content;
      grid-auto-rows: max-content;
      align-content: start;
      overflow-x: hidden;
      overflow-y: auto;
      scroll-padding-block: calc(var(--k-h-panel-head) + var(--k-focus-width) + var(--k-focus-offset))
        calc(var(--k-focus-width) + var(--k-focus-offset));

      &:has(.block-fields-toolbar) {
        scroll-padding-block-start: calc(
          var(--k-h-panel-head) + var(--k-h-control-sm) + var(--k-space-6) + 2 * var(--k-line) + var(--k-focus-width) +
            var(--k-focus-offset)
        );
      }

      .editor3__tree,
      .editor3__fields {
        min-height: auto;
        overflow: visible;
      }
      .editor3__fields {
        grid-column: 2;
        grid-row: 1;
        border-inline-start: 0;
      }
      .block-fields__body,
      .editor3__pane-body {
        overflow: visible;
      }
      .editor3__preview {
        grid-column: 1 / -1;
        min-height: 32rem;
        overflow: visible;
        border-top: var(--k-line) solid var(--k-border);
      }
    }

    &--phone {
      --editor-pane-inset: var(--k-space-12);
      --editor-head-top: calc(2 * var(--k-space-8) + var(--k-h-control) + var(--k-line));
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: none;
      align-content: start;

      .editor3__tree,
      .editor3__fields,
      .editor3__preview {
        grid-column: 1;
        grid-row: auto;
        min-height: 0;
        border-inline: 0;
      }
      .editor3__preview {
        padding: 0;
      }
      .editor3__preview-toggle {
        margin: var(--k-space-8) var(--editor-pane-inset) 0;

        &:last-child {
          margin-block-end: var(--k-space-8);
        }
      }
      .block-tree__head {
        position: static;
      }
    }
  }
}
</style>
