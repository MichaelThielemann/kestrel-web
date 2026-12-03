<script setup lang="ts">
import { ref, computed, watch, nextTick, useId } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import UiButton from './Button.vue'
import UiIcon from './Icon.vue'
import UiSelect from './Select.vue'
import UiTextInput from './TextInput.vue'
import LinkInternalPicker from '../field/LinkInternalPicker.vue'
import type { IconName } from '../../utils/icons'
import { resolveRichtextConfig, type RichtextConfig } from '../../utils/richtext-options'
import { richtextLinkHref, parseRichtextLinkHref } from '#kestrel-core/app/utils/richtext-links'
import type { RichtextFormat } from '#kestrel-core/app/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { isAllowedLinkHref } from '../../utils/richtext-link-url'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ editor: Editor | undefined; locale?: string; disabled?: boolean; config?: RichtextConfig }>()
const cfg = computed(() => props.config ?? resolveRichtextConfig(undefined))

interface Item {
  name: string
  label: string
  icon: IconName
  run: (e: Editor) => void
  active?: (e: Editor) => boolean
  disabled?: (e: Editor) => boolean
}

interface FormatItem extends Item {
  name: RichtextFormat
}

const { t } = useT()

const MARKS = computed((): FormatItem[] => [
  { name: 'bold', label: t('richtext.bold'), icon: 'bold', run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive('bold') },
  { name: 'italic', label: t('richtext.italic'), icon: 'italic', run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive('italic') },
  { name: 'underline', label: t('richtext.underline'), icon: 'underline', run: (e) => e.chain().focus().toggleUnderline().run(), active: (e) => e.isActive('underline') },
  { name: 'strike', label: t('richtext.strikethrough'), icon: 'strikethrough', run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive('strike') },
  { name: 'code', label: t('richtext.inlineCode'), icon: 'code', run: (e) => e.chain().focus().toggleCode().run(), active: (e) => e.isActive('code') },
  { name: 'highlight', label: t('richtext.highlight'), icon: 'highlighter', run: (e) => e.chain().focus().toggleHighlight().run(), active: (e) => e.isActive('highlight') },
  { name: 'subscript', label: t('richtext.subscript'), icon: 'subscript', run: (e) => e.chain().focus().toggleSubscript().run(), active: (e) => e.isActive('subscript') },
  { name: 'superscript', label: t('richtext.superscript'), icon: 'superscript', run: (e) => e.chain().focus().toggleSuperscript().run(), active: (e) => e.isActive('superscript') },
])
const BLOCKS = computed((): FormatItem[] => [
  { name: 'bulletList', label: t('richtext.bulletList'), icon: 'list', run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive('bulletList') },
  { name: 'orderedList', label: t('richtext.orderedList'), icon: 'list-ordered', run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive('orderedList') },
  { name: 'blockquote', label: t('richtext.blockquote'), icon: 'quote', run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive('blockquote') },
  { name: 'codeBlock', label: t('richtext.codeBlock'), icon: 'square-code', run: (e) => e.chain().focus().toggleCodeBlock().run(), active: (e) => e.isActive('codeBlock') },
  { name: 'horizontalRule', label: t('richtext.horizontalRule'), icon: 'minus', run: (e) => e.chain().focus().setHorizontalRule().run() },
])
const EXTRA = computed((): Item[] => [
  { name: 'clear', label: t('richtext.clearFormatting'), icon: 'eraser', run: (e) => e.chain().focus().unsetAllMarks().clearNodes().unsetTextAlign().run() },
  { name: 'undo', label: t('richtext.undo'), icon: 'undo', run: (e) => e.chain().focus().undo().run(), disabled: (e) => !e.can().undo() },
  { name: 'redo', label: t('richtext.redo'), icon: 'redo', run: (e) => e.chain().focus().redo().run(), disabled: (e) => !e.can().redo() },
])

const BLOCK_OPTIONS = computed(() => [
  { label: t('richtext.paragraph'), value: 'p' },
  ...cfg.value.headings.map((level) => ({ label: t(`richtext.heading${level}`), value: `h${level}` })),
])
const marks = computed(() => MARKS.value.filter((item) => cfg.value.formats.has(item.name)))
const blocks = computed(() => BLOCKS.value.filter((item) => cfg.value.formats.has(item.name)))

const tick = ref(0)
watch(() => props.editor, (editor, _old, onCleanup) => {
  if (!editor) return
  const bump = () => { tick.value++ }
  editor.on('transaction', bump)
  onCleanup(() => { editor.off('transaction', bump) })
}, { immediate: true })

const blockValue = computed(() => {
  void tick.value
  const e = props.editor
  if (!e) return 'p'
  for (let l = 1; l <= 6; l++) if (e.isActive('heading', { level: l })) return `h${l}`
  return 'p'
})
function isHeadingLevel(n: number): n is 1 | 2 | 3 | 4 | 5 | 6 {
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6
}

function onBlock(v: string | null | undefined) {
  const e = props.editor
  if (!e || !v) return
  if (v === 'p') { e.chain().focus().setParagraph().run(); return }
  const level = Number(v[1])
  if (isHeadingLevel(level)) e.chain().focus().toggleHeading({ level }).run()
}

const linkOpen = ref(false)
const linkUrl = ref('')
const linkRefused = ref(false)
const linkErrorId = useId()
const linkInternalOpen = ref(false)
const pickCollection = ref<string | null>(null)
const pickRecordId = ref<string | null>(null)
const linkPanelId = useId()
const internalPanelId = useId()
const linkPanel = ref<HTMLElement | null>(null)
const internalPanel = ref<HTMLElement | null>(null)

function activeHref(): string | undefined {
  return boundaryCast<string | undefined>(props.editor!.getAttributes('link').href, 'host')
}

const inLink = computed(() => {
  void tick.value
  return props.editor?.isActive('link') === true
})
const inInternalLink = computed(() => {
  void tick.value
  return inLink.value && parseRichtextLinkHref(activeHref()) !== null
})

function focusPanel(panel: () => HTMLElement | null, selector: string) {
  void nextTick(() => panel()?.querySelector<HTMLElement>(selector)?.focus())
}

function openInternalPanel() {
  linkOpen.value = false
  const parsed = parseRichtextLinkHref(activeHref())
  pickCollection.value = parsed?.collection ?? null
  pickRecordId.value = parsed?.id ?? null
  linkInternalOpen.value = true
  focusPanel(() => internalPanel.value, 'select, input')
}

function toggleLink() {
  if (linkOpen.value) { linkOpen.value = false; return }
  const href = activeHref()
  if (props.editor!.isActive('link') && parseRichtextLinkHref(href)) { openInternalPanel(); return }
  linkInternalOpen.value = false
  linkUrl.value = href ?? ''
  linkRefused.value = false
  linkOpen.value = true
  focusPanel(() => linkPanel.value, 'input')
}
function applyLink() {
  const e = props.editor!
  const href = linkUrl.value.trim()
  if (href && !isAllowedLinkHref(href)) {
    linkRefused.value = true
    return
  }
  if (href) e.chain().focus().extendMarkRange('link').setLink({ href }).run()
  linkOpen.value = false
  linkUrl.value = ''
  linkRefused.value = false
}

function toggleInternalLink() {
  if (linkInternalOpen.value) { linkInternalOpen.value = false; return }
  openInternalPanel()
}
function applyInternalLink() {
  const e = props.editor!
  if (pickCollection.value && pickRecordId.value) {
    e.chain().focus().extendMarkRange('link').setLink({ href: richtextLinkHref(pickCollection.value, pickRecordId.value) }).run()
  }
  linkInternalOpen.value = false
  pickCollection.value = null
  pickRecordId.value = null
}

function removeLink() {
  props.editor!.chain().focus().extendMarkRange('link').unsetLink().run()
  linkOpen.value = false
  linkInternalOpen.value = false
  linkUrl.value = ''
  linkRefused.value = false
  pickCollection.value = null
  pickRecordId.value = null
}

function closePanelOnEscape(event: KeyboardEvent) {
  const target = event.target
  if (event.defaultPrevented || (target instanceof HTMLElement && target.getAttribute('aria-expanded') === 'true')) return
  linkOpen.value = false
  linkInternalOpen.value = false
  props.editor?.commands.focus()
}
</script>

<template>
  <div v-if="editor" class="ui-rt-toolbar" :data-rev="tick">
    <UiSelect
      v-if="BLOCK_OPTIONS.length > 1"
      class="ui-rt-toolbar__block"
      :model-value="blockValue"
      :options="BLOCK_OPTIONS"
      :aria-label="t('richtext.blockType')"
      :disabled="disabled"
      @update:model-value="onBlock"
    />

    <div v-if="marks.length" class="ui-rt-toolbar__group">
      <UiButton
        v-for="item in marks" :key="item.name"
        type="button" size="sm" variant="ghost"
        :class="{ 'rt-on': item.active!(editor) }"
        :aria-label="item.label"
        :aria-pressed="item.active!(editor) ? 'true' : 'false'"
        :disabled="disabled"
        @click="item.run(editor)"
      ><UiIcon :name="item.icon" :size="16" /></UiButton>
    </div>

    <div v-if="cfg.formats.has('link')" class="ui-rt-toolbar__group">
      <UiButton
        type="button" size="sm" variant="ghost"
        :class="{ 'rt-on': inLink }"
        :aria-label="t('richtext.link')"
        :aria-pressed="inLink ? 'true' : 'false'"
        :aria-expanded="linkOpen ? 'true' : 'false'"
        :aria-controls="linkPanelId"
        :disabled="disabled"
        @click="toggleLink"
      ><UiIcon name="link" :size="16" /></UiButton>
      <UiButton
        type="button" size="sm" variant="ghost"
        :class="{ 'rt-on': inInternalLink }"
        :aria-label="t('richtext.linkInternal')"
        :aria-pressed="inInternalLink ? 'true' : 'false'"
        :aria-expanded="linkInternalOpen ? 'true' : 'false'"
        :aria-controls="internalPanelId"
        :disabled="disabled"
        @click="toggleInternalLink"
      ><UiIcon name="link-2" :size="16" /></UiButton>
    </div>

    <div v-if="blocks.length" class="ui-rt-toolbar__group">
      <UiButton
        v-for="item in blocks" :key="item.name"
        type="button" size="sm" variant="ghost"
        :class="{ 'rt-on': item.active && item.active(editor) }"
        :aria-label="item.label"
        :aria-pressed="item.active ? (item.active(editor) ? 'true' : 'false') : undefined"
        :disabled="disabled"
        @click="item.run(editor)"
      ><UiIcon :name="item.icon" :size="16" /></UiButton>
    </div>

    <div class="ui-rt-toolbar__group">
      <UiButton
        v-for="item in EXTRA" :key="item.name"
        type="button" size="sm" variant="ghost"
        :aria-label="item.label"
        :disabled="disabled || (item.disabled ? item.disabled(editor) : false)"
        @click="item.run(editor)"
      ><UiIcon :name="item.icon" :size="16" /></UiButton>
    </div>

    <div v-if="linkOpen" :id="linkPanelId" ref="linkPanel" class="ui-rt-toolbar__link" @keydown.esc="closePanelOnEscape">
      <UiTextInput
        v-model="linkUrl"
        type="url"
        :placeholder="t('richtext.urlPlaceholder')"
        :aria-label="t('richtext.linkUrl')"
        :aria-invalid="linkRefused || undefined"
        :aria-describedby="linkRefused ? linkErrorId : undefined"
        @update:model-value="linkRefused = false"
        @keydown.enter.prevent="applyLink"
      />
      <UiButton type="button" size="sm" variant="primary" @click="applyLink">{{ t('richtext.apply') }}</UiButton>
      <UiButton v-if="inLink" type="button" size="sm" variant="danger-ghost" icon="trash" @click="removeLink">{{ t('richtext.removeLink') }}</UiButton>
      <p v-if="linkRefused" :id="linkErrorId" class="ui-rt-toolbar__link-error" role="alert">{{ t('richtext.linkSchemeRefused') }}</p>
    </div>

    <div v-if="linkInternalOpen" :id="internalPanelId" ref="internalPanel" class="ui-rt-toolbar__link ui-rt-toolbar__link--internal" @keydown.esc="closePanelOnEscape">
      <LinkInternalPicker v-model:collection="pickCollection" v-model:record-id="pickRecordId" :locale="locale ?? 'en'" />
      <UiButton type="button" size="sm" variant="primary" :disabled="pickRecordId == null" @click="applyInternalLink">{{ t('richtext.apply') }}</UiButton>
      <UiButton v-if="inLink" type="button" size="sm" variant="danger-ghost" icon="trash" @click="removeLink">{{ t('richtext.removeLink') }}</UiButton>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-rt-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border-bottom: 1px solid var(--color-border);

    &__group {
      display: inline-flex;
      gap: var(--space-1);
    }
    &__block {
      flex-basis: 100%;
    }
    &__link {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      flex-basis: 100%;
      align-items: center;
      min-inline-size: 0;

      > .ui-input-wrap {
        flex: 1 1 12rem;
        min-inline-size: 0;
      }

      > .ui-link-internal {
        flex: 1 1 100%;
        min-inline-size: 0;
      }
    }

    &__link-error {
      flex: 1 1 100%;
      margin: 0;
      font-size: var(--text-sm);
      color: var(--color-danger);
    }

    &__group .ui-button.rt-on:not(.ui-button--disabled) {
      background: var(--color-active, var(--color-surface-2));
      color: var(--color-text);

      &:hover:not(:disabled) {
        background: var(--color-active, var(--color-surface-2));
      }
      .ui-icon {
        color: var(--color-primary-text);
      }
    }
  }
}
</style>
