<script setup lang="ts">
import { computed, ref, useId, watch, watchEffect } from 'vue'
import { useEditor, EditorContent } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import RichtextToolbar from './RichtextToolbar.vue'
import UiAlert from './Alert.vue'
import { resolveRichtextConfig, type RichtextConfig } from '../../utils/richtext-options'
import { countWords } from '../../utils/word-count'
import { buildRichtextExtensions } from '../../utils/richtext-extensions'
import { detectRichtextLoss, type RichtextLoss } from '../../utils/richtext-loss'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    readonly?: boolean
    locale?: string
    lang?: string
    ariaLabel?: string
    describedby?: string
    invalid?: boolean
    required?: boolean
    config?: RichtextConfig
    rebaseKey?: number
  }>(),
  { disabled: false },
)
const model = defineModel<string | null>()

const resolved = props.config ?? resolveRichtextConfig(undefined)
const { t } = useT()

let lastDoc: unknown = null
const loss = ref<RichtextLoss | null>(null)
const edited = ref(false)
const words = ref(0)
const lossId = useId()

const htmlOf = (e: { isEmpty: boolean; getHTML: () => string }): string => (e.isEmpty ? '' : e.getHTML())

function refreshLoss(e: { schema: Schema }, html: string | null | undefined): void {
  loss.value = detectRichtextLoss(e.schema, html)
  edited.value = false
}

const syncWords = (e: { getText: (options: { blockSeparator: string }) => string }): void => { words.value = countWords(e.getText({ blockSeparator: ' ' }), props.lang ?? props.locale) }

function forgetHistory(e: Editor): void {
  const { doc, selection, plugins } = e.state
  e.view.updateState(EditorState.create({ doc, selection, plugins }))
  lastDoc = e.state.doc
}

const editor = useEditor({
  content: model.value ?? '',
  editable: !props.disabled && !props.readonly,

  extensions: buildRichtextExtensions(resolved),
  onCreate: ({ editor }) => {
    lastDoc = editor.state.doc
    refreshLoss(editor, model.value)
    syncWords(editor)
  },
  onUpdate: ({ editor, transaction }) => {
    if (editor.state.doc === lastDoc) return
    lastDoc = editor.state.doc
    if (!transaction.docChanged) return
    edited.value = true
    syncWords(editor)
    model.value = htmlOf(editor)
  },
})

watch(model, (value) => {
  const e = editor.value
  if (!e) return
  const next = value ?? ''

  if (next !== htmlOf(e)) {
    refreshLoss(e, next)
    e.commands.setContent(next, { emitUpdate: false })
    forgetHistory(e)
    syncWords(e)
  }
})

watch(() => props.rebaseKey, () => {
  const e = editor.value
  if (!e) return
  refreshLoss(e, model.value)
  forgetHistory(e)
})

const lossFormats = computed(() => (loss.value?.formats ?? []).map((key) => {
  const label = t(key)
  return key.startsWith('richtext.heading') ? label.replace(/ /g, '\u00a0') : label
}).join(', '))
const LOSS_LINKS_SHOWN = 5
const lossLinks = computed(() => {
  const texts = [...new Set((loss.value?.links ?? []).filter((text) => text !== ''))]
  const shown = texts.slice(0, LOSS_LINKS_SHOWN).map((text) => t('richtext.loss.linkText', { text: text.length > 40 ? `${text.slice(0, 40)}…` : text }))
  return `${shown.join(', ')}${texts.length > LOSS_LINKS_SHOWN ? ', …' : ''}`
})
const lossTitleKey = computed(() => (loss.value?.formats.length || loss.value?.alignment ? 'richtext.loss.title' : 'richtext.loss.titleLinks'))
const lossDescribedby = computed(() => [props.describedby, loss.value ? lossId : undefined].filter(Boolean).join(' ') || undefined)

watch(() => props.disabled || props.readonly, (d) => editor.value?.setEditable(!d, false))

function setAttr(el: HTMLElement, name: string, value?: string) {
  if (value) el.setAttribute(name, value)
  else el.removeAttribute(name)
}
watchEffect(() => {
  const dom = editor.value?.view?.dom
  if (!dom) return
  dom.setAttribute('role', 'textbox')
  dom.setAttribute('aria-multiline', 'true')
  setAttr(dom, 'aria-label', props.ariaLabel)
  setAttr(dom, 'aria-describedby', lossDescribedby.value)
  setAttr(dom, 'aria-invalid', props.invalid ? 'true' : undefined)
  setAttr(dom, 'aria-required', props.required ? 'true' : undefined)
  setAttr(dom, 'lang', props.lang)
})
</script>

<template>
  <div class="ui-richtext">
    <UiAlert v-if="loss" :id="lossId" variant="warning" live="off" class="ui-richtext__loss">
      <template #title>{{ t(lossTitleKey) }}</template>
      <p v-if="loss.formats.length">{{ t(edited ? 'richtext.loss.formatsEdited' : 'richtext.loss.formats', { formats: lossFormats }) }}</p>
      <p v-if="loss.alignment">{{ t('richtext.loss.alignment') }}</p>
      <p v-if="loss.links.length">{{ t(loss.links.length === 1 ? 'richtext.loss.links_one' : 'richtext.loss.links_other', { links: lossLinks }) }}</p>
    </UiAlert>
    <p class="ui-richtext__count">{{ t(words === 1 ? 'richtext.words_one' : 'richtext.words_other', { n: words }) }}</p>
    <RichtextToolbar v-if="!readonly" :editor="editor" :locale="locale" :disabled="disabled" :config="resolved" />
    <EditorContent v-if="editor" :editor="editor" class="ui-richtext__content" />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-richtext {
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    transition: border-color var(--k-duration) var(--k-ease);

    @include mixins.hover {
      &:not(:focus-within) {
        border-color: var(--k-text-muted);
      }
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

    &__loss {
      margin: var(--k-space-6);

      p + p { margin-top: var(--k-space-6); }
    }

    &__count {
      margin: 0;
      padding: var(--k-space-4) var(--k-space-10) 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    &__content {
      .ProseMirror { white-space: pre-wrap; }
      .tiptap {
        padding: var(--k-space-6) var(--k-space-10);
        min-height: 128px;
        outline: none;

        :where(p, ul, ol, blockquote, pre, h1, h2, h3, h4, h5, h6) { margin: 0 0 var(--k-space-8); }
        :where(p, ul, ol, blockquote, pre, h1, h2, h3, h4, h5, h6):last-child { margin-bottom: 0; }
        ul, ol { padding-inline-start: var(--k-space-16); }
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
        strong, b { font-weight: var(--k-weight-bold); }
        em, i { font-style: italic; }
        code {
          font-family: var(--k-font-mono);
          font-size: 0.9em;
          background: var(--k-bg-canvas);
          padding: 0 var(--k-space-4);
          border-radius: var(--k-radius-sm);
        }
        pre code { background: none; padding: 0; }
        a { color: var(--k-accent); text-decoration: underline; }
        mark { background: var(--k-highlight); color: var(--k-text); }
        hr { border: 0; border-top: var(--k-line) solid var(--k-border); margin: var(--k-space-10) 0; }
      }
    }
  }
}
</style>
