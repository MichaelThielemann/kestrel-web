<script setup lang="ts">
import { computed, nextTick, ref, useId, watch, watchEffect } from 'vue'
import { useEditor, EditorContent } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/vue-3'
import type { Node as ProseNode, Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import RichtextToolbar from './RichtextToolbar.vue'
import UiRemovalNotice from './RemovalNotice.vue'
import { resolveRichtextConfig, type RichtextConfig } from '../../utils/richtext-options'
import { countWords } from '../../utils/word-count'
import { buildRichtextExtensions } from '../../utils/richtext-extensions'
import { valueHtml } from '../../utils/richtext/after-last-block'
import { editableHtml, PARSE_STORED } from '../../utils/richtext/stored-html'
import { keepsWords, NO_LOSS } from '../../utils/richtext/gone-content'
import type { RemovedText } from '../../utils/richtext/removed-texts'
import { cleaningLoss } from '../../utils/richtext/cleaned-content'
import { storedNote } from '../../utils/richtext/stored-note'
import { detectRichtextLoss, stillLost, type RichtextLoss } from '../../utils/richtext-loss'
import { CopyAsLines, PasteAsEntered } from '../../utils/richtext/paste-as-entered'
import { pasteNote } from '../../utils/richtext/paste-note'
import type { PasteLoss } from '../../utils/richtext/pasted-html'
import type { DisplayText } from '../../utils/display-text'
import { useRichtextFullscreen, type PanelHandle } from '#kestrel-admin/composables/useRichtextFullscreen'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    id?: string
    disabled?: boolean
    readonly?: boolean
    locale?: string
    lang?: string
    ariaLabel?: string
    describedby?: string
    invalid?: boolean
    warning?: boolean
    required?: boolean
    config?: RichtextConfig
    rebaseKey?: number
    removed?: (value: string) => RemovedText | undefined
    held?: { after?: string }
    blocks?: boolean
  }>(),
  { disabled: false, blocks: true },
)
const model = defineModel<string | null>()
const note = defineModel<DisplayText | null>('note', { default: null })
const emit = defineEmits<{ words: [count: number] }>()

const resolved = props.config ?? resolveRichtextConfig(undefined)
const { t } = useT()

let lastDoc: unknown = null
let opened: { doc: ProseNode; html: string } | null = null
let shown = ''
let replaces: RemovedText | undefined
let lost: RichtextLoss | null = null
const loss = ref<RichtextLoss | null>(null)
const edited = ref(false)
const reworded = ref(false)
const lossId = useId()
const root = ref<HTMLElement | null>(null)
const toolbar = ref<PanelHandle | null>(null)

function takeAsStored(e: { schema: Schema; state: { doc: ProseNode } }, html: string | null | undefined): void {
  shown = html ?? ''
  opened = shown === '' ? null : { doc: e.state.doc, html: shown }
  replaces = props.removed?.(shown)
  lost = replaces?.loss ?? detectRichtextLoss(e.schema, html)
  loss.value = lost
  edited.value = replaces !== undefined
  reworded.value = replaces?.keepsWords === false
}

const syncWords = (e: { getText: (options: { blockSeparator: string }) => string }): void => {
  emit('words', countWords(e.getText({ blockSeparator: ' ' }), props.lang ?? props.locale))
}

function forgetHistory(e: Editor): void {
  const { doc, selection, plugins } = e.state
  e.view.updateState(EditorState.create({ doc, selection, plugins }))
  lastDoc = e.state.doc
}

let lastLost: PasteLoss | null = null
async function notePaste(lost: PasteLoss | null): Promise<void> {
  lastLost = lost
  note.value = null
  if (!lost) return
  await nextTick()
  if (lastLost === lost) note.value = pasteNote(t, lost)
}

const editor = useEditor({
  content: editableHtml(model.value ?? ''),
  parseOptions: PARSE_STORED,
  editable: !props.disabled && !props.readonly,
  enablePasteRules: ['link'],

  extensions: [
    ...buildRichtextExtensions(resolved),
    CopyAsLines,
    PasteAsEntered.configure({
      onLoss: (lost) => {
        void notePaste(lost)
      },
    }),
  ],
  onCreate: ({ editor }) => {
    lastDoc = editor.state.doc
    takeAsStored(editor, model.value)
    syncWords(editor)
  },
  onUpdate: ({ editor, transaction }) => {
    if (editor.state.doc === lastDoc) return
    lastDoc = editor.state.doc
    if (!transaction.docChanged) return
    const unchanged = opened?.doc.eq(editor.state.doc) === true
    edited.value = !unchanged || replaces !== undefined
    syncWords(editor)
    shown = unchanged && opened ? opened.html : valueHtml(editor)
    if (lost) {
      const before = replaces?.before ?? opened?.html ?? ''
      loss.value = unchanged ? lost : stillLost(lost, before, shown)
      reworded.value = !keepsWords(before, shown)
    }
    model.value = shown
  },
})

watch(model, (value) => {
  const e = editor.value
  if (!e) return
  const next = value ?? ''

  if (next !== shown && next !== valueHtml(e)) {
    e.commands.setContent(editableHtml(next), { emitUpdate: false, parseOptions: PARSE_STORED })
    forgetHistory(e)
    takeAsStored(e, next)
    syncWords(e)
  }
})

watch(
  () => props.rebaseKey,
  () => {
    const e = editor.value
    if (!e) return
    forgetHistory(e)
    takeAsStored(e, model.value)
  },
)

const cleaning = computed(() => (props.held && loss.value ? (cleaningLoss(opened?.html ?? '') ?? NO_LOSS) : null))
const removal = computed(() => {
  if (!loss.value) return null
  const state = props.readonly ? 'viewed' : edited.value ? (reworded.value ? 'reworded' : 'edited') : 'stored'
  return storedNote(
    t,
    loss.value,
    state,
    cleaning.value ? { cleaning: cleaning.value, ...props.held } : undefined,
    props.blocks,
  )
})
const lossDescribedby = computed(
  () => [props.describedby, loss.value ? lossId : undefined].filter(Boolean).join(' ') || undefined,
)

watch(
  () => props.disabled || props.readonly,
  (d) => editor.value?.setEditable(!d, false),
)

const {
  fullscreen,
  host,
  insideDialog,
  heldHeight,
  teleported,
  toggleFullscreen,
  leaveFullscreen,
  onFullscreenEscape,
  onHostEscape,
} = useRichtextFullscreen(root, toolbar, editor)
function rewrite(html: string): boolean {
  const e = editor.value
  if (!e || lost) return false
  const before = e.state.doc
  e.commands.setContent(editableHtml(html), { parseOptions: PARSE_STORED })
  return !e.state.doc.eq(before)
}
defineExpose({ leaveFullscreen, rewrite })

function setAttr(el: HTMLElement, name: string, value?: string) {
  if (value) el.setAttribute(name, value)
  else el.removeAttribute(name)
}
watchEffect(() => {
  const dom = editor.value?.view?.dom
  if (!dom) return
  dom.setAttribute('role', 'textbox')
  dom.setAttribute('aria-multiline', 'true')
  setAttr(dom, 'id', props.id)
  setAttr(dom, 'aria-label', props.ariaLabel)
  setAttr(dom, 'aria-describedby', lossDescribedby.value)
  setAttr(dom, 'aria-invalid', props.invalid ? 'true' : undefined)
  setAttr(dom, 'aria-required', props.required ? 'true' : undefined)
  setAttr(dom, 'lang', props.lang)
})
</script>

<template>
  <div
    ref="root"
    class="ui-richtext"
    :class="{ 'ui-richtext--held': fullscreen }"
    :data-warning="warning || undefined"
    :style="fullscreen && heldHeight !== null ? { minHeight: `${heldHeight}px` } : undefined"
  >
    <Teleport :to="host" :disabled="!teleported">
      <div class="ui-richtext__frame">
        <UiRemovalNotice
          v-if="removal"
          :id="lossId"
          class="ui-richtext__loss"
          :heading="removal.title"
          :text="removal.text"
          :harmless="readonly"
        />
        <RichtextToolbar
          v-if="!readonly"
          ref="toolbar"
          :editor="editor"
          :locale="locale"
          :disabled="disabled"
          :config="resolved"
          :fullscreen="fullscreen"
          @toggle-fullscreen="toggleFullscreen"
        />
        <EditorContent v-if="editor" :editor="editor" class="ui-richtext__content" />
      </div>
    </Teleport>
    <KestrelUiDialog
      v-if="fullscreen"
      :open="fullscreen"
      :title="ariaLabel || t('richtext.fullscreenTitle')"
      size="screen"
      :nested="insideDialog"
      @update:open="
        (open) => {
          fullscreen = open
        }
      "
      @open-auto-focus="(event) => event.preventDefault()"
      @escape-key-down="onFullscreenEscape"
    >
      <template v-if="$slots.fullscreenStatus" #status><slot name="fullscreenStatus" /></template>
      <div ref="host" class="ui-richtext__host" @keydown.esc="onHostEscape" />
      <KestrelUiField class="ui-richtext__note" :note="note" />
    </KestrelUiDialog>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/code';
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-richtext {
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    transition: border-color var(--k-duration) var(--k-ease);

    @include mixins.hover {
      &:not(:focus-within, [data-warning]) {
        border-color: var(--k-text-muted);
      }
    }
    &[data-warning] {
      @include mixins.warning-frame;
    }

    &:has(.tiptap:focus-visible) {
      border-color: var(--k-accent);
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: var(--k-focus-offset);
    }

    &:has(.tiptap[aria-invalid='true']) {
      border-color: var(--k-danger);
      box-shadow: inset 0 0 0 var(--k-line) var(--k-danger);
    }

    &:has(.tiptap[contenteditable='false']) {
      border-color: var(--k-border);
      background: var(--k-bg-subtle);
    }

    &--held {
      border-style: dashed;
    }

    &__frame {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }

    &__host {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      min-height: 0;

      > .ui-richtext__frame {
        flex: 1 1 auto;
        border: var(--k-line) solid var(--k-border-strong);
        border-radius: var(--k-radius-md);
        background: var(--k-bg-surface);
      }

      &:has(.tiptap:focus-visible) > .ui-richtext__frame {
        border-color: var(--k-accent);
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }

      .ui-richtext__content {
        flex: 1 1 auto;
        min-height: 0;
        overflow: auto;
      }

      .ui-richtext__content .tiptap {
        min-height: 100%;
        max-inline-size: 75ch;
        margin-inline: auto;
        box-sizing: content-box;
      }
    }

    &__note .ui-note-line {
      margin-block-start: var(--k-space-8);
    }

    &__loss {
      margin: var(--k-space-6);
    }

    &__content {
      .ProseMirror {
        white-space: pre-wrap;
      }
      .tiptap {
        padding: var(--k-space-6) var(--k-space-10);
        min-height: 128px;
        outline: none;

        :where(p, ul, ol, blockquote, pre, h1, h2, h3, h4, h5, h6) {
          margin: 0 0 var(--k-space-8);
        }
        :where(p, ul, ol, blockquote, pre, h1, h2, h3, h4, h5, h6):last-child {
          margin-bottom: 0;
        }
        ul,
        ol {
          padding-inline-start: var(--k-space-16);
        }
        blockquote {
          border-inline-start: var(--k-line-strong) solid var(--k-border-strong);
          padding-inline-start: var(--k-space-8);
          color: var(--k-text-secondary);
        }
        pre {
          background: var(--k-bg-canvas);
          padding: var(--k-space-8);
          border-radius: var(--k-radius-sm);
          overflow-x: auto;
        }
        strong,
        b {
          font-weight: var(--k-weight-bold);
        }
        em,
        i {
          font-style: italic;
        }
        code {
          font-family: var(--k-font-mono);
          @include code.code-surface;
        }
        pre code {
          background: none;
          padding: 0;
        }
        a {
          color: var(--k-accent);
          text-decoration: underline;
        }
        mark {
          background: var(--k-highlight);
          color: var(--k-text);
        }
        hr {
          border: 0;
          border-top: var(--k-line) solid var(--k-border);
          margin: var(--k-space-10) 0;
        }
      }
    }
  }
}
</style>
