<script setup lang="ts">
import { computed, ref, useId, watch, watchEffect } from 'vue'
import { useEditor, EditorContent } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import RichtextToolbar from './RichtextToolbar.vue'
import UiAlert from './Alert.vue'
import { resolveRichtextConfig, type RichtextConfig } from '../../utils/richtext-options'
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
const lossId = useId()

const htmlOf = (e: { isEmpty: boolean; getHTML: () => string }): string => (e.isEmpty ? '' : e.getHTML())

function refreshLoss(e: { schema: Schema }, html: string | null | undefined): void {
  loss.value = detectRichtextLoss(e.schema, html)
  edited.value = false
}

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
  },
  onUpdate: ({ editor, transaction }) => {
    if (editor.state.doc === lastDoc) return
    lastDoc = editor.state.doc
    if (!transaction.docChanged) return
    edited.value = true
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
    <RichtextToolbar v-if="!readonly" :editor="editor" :locale="locale" :disabled="disabled" :config="resolved" />
    <EditorContent v-if="editor" :editor="editor" class="ui-richtext__content" />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-richtext {
    border: 1px solid var(--color-control-border, var(--color-border));
    border-radius: var(--radius-md);
    background: var(--color-surface);

    &__loss {
      margin: var(--space-2);

      p + p { margin-top: var(--space-2); }
    }

    &__content {
      .ProseMirror { white-space: pre-wrap; }
      .tiptap {
        padding: var(--space-2) var(--space-4);
        min-height: 8rem;
        outline: none;

        :where(p, ul, ol, blockquote, pre, h1, h2, h3, h4, h5, h6) { margin: 0 0 var(--space-3); }
        :where(p, ul, ol, blockquote, pre, h1, h2, h3, h4, h5, h6):last-child { margin-bottom: 0; }
        ul, ol { padding-inline-start: var(--space-5); }
        blockquote {
          border-inline-start: 3px solid var(--color-border);
          padding-inline-start: var(--space-3);
          color: var(--color-text-muted);
        }
        pre {
          background: var(--color-bg);
          padding: var(--space-3);
          border-radius: var(--radius-sm);
          overflow-x: auto;
        }
        strong, b { font-weight: var(--weight-bold); }
        em, i { font-style: italic; }
        code {
          font-family: ui-monospace, monospace;
          font-size: 0.9em;
          background: var(--color-bg);
          padding: 0 var(--space-1);
          border-radius: var(--radius-sm);
        }
        pre code { background: none; padding: 0; }
        a { color: var(--color-primary-text); }
        mark { background: var(--color-highlight); color: var(--color-on-highlight); }
        hr { border: 0; border-top: 1px solid var(--color-border); margin: var(--space-4) 0; }
      }
    }
  }
}
</style>
