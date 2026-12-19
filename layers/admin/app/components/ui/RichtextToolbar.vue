<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted, useId } from 'vue'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuItemIndicator } from 'reka-ui'
import type { Editor } from '@tiptap/vue-3'
import UiButton from './Button.vue'
import UiIcon from './Icon.vue'
import UiSelect from './Select.vue'
import UiTooltip from './Tooltip.vue'
import UiTextInput from './TextInput.vue'
import LinkInternalPicker from '../field/LinkInternalPicker.vue'
import type { IconName } from '../../utils/icons'
import { resolveRichtextConfig, type RichtextConfig } from '../../utils/richtext-options'
import { richtextLinkHref, parseRichtextLinkHref } from '#kestrel-core/app/utils/richtext-links'
import type { RichtextFormat } from '#kestrel-core/app/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { isAllowedLinkHref } from '../../utils/richtext/link-url'
import { hiddenFromRow } from '../../utils/row-fit'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ editor: Editor | undefined; locale?: string; disabled?: boolean; config?: RichtextConfig }>()
const cfg = computed(() => props.config ?? resolveRichtextConfig(undefined))

interface Item {
  name: string
  label: string
  icon: IconName
  run: (e: Editor) => void
  active?: (e: Editor) => boolean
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
])

const BLOCK_OPTIONS = computed(() => [
  { label: t('richtext.paragraph'), value: 'p' },
  ...cfg.value.headings.map((level) => ({ label: t(`richtext.heading${level}`), value: `h${level}` })),
])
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
  focusPanel(() => internalPanel.value, '[role="combobox"], input')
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

interface ToolbarItem {
  key: string
  label: string
  icon: IconName
  toggle: boolean
  active: boolean
  expanded?: boolean
  controls?: string
  run: () => void
}

const ORDER = ['bold', 'italic', 'link', 'bulletList', 'orderedList', 'underline', 'strike', 'code', 'highlight', 'subscript', 'superscript', 'blockquote', 'codeBlock', 'horizontalRule', 'clear', 'linkInternal']

const items = computed((): ToolbarItem[] => {
  void tick.value
  const e = props.editor
  if (!e) return []
  const byName = new Map<string, ToolbarItem>()
  for (const item of [...MARKS.value, ...BLOCKS.value]) {
    if (cfg.value.formats.has(item.name)) byName.set(item.name, { key: item.name, label: item.label, icon: item.icon, toggle: item.active !== undefined, active: item.active?.(e) ?? false, run: () => item.run(e) })
  }
  for (const item of EXTRA.value) byName.set(item.name, { key: item.name, label: item.label, icon: item.icon, toggle: false, active: false, run: () => item.run(e) })
  if (cfg.value.formats.has('link')) {
    byName.set('link', { key: 'link', label: t('richtext.link'), icon: 'link', toggle: true, active: inLink.value, expanded: linkOpen.value, controls: linkPanelId, run: toggleLink })
    byName.set('linkInternal', { key: 'linkInternal', label: t('richtext.linkInternal'), icon: 'link-2', toggle: true, active: inInternalLink.value, expanded: linkInternalOpen.value, controls: internalPanelId, run: toggleInternalLink })
  }
  return ORDER.flatMap((name) => byName.get(name) ?? [])
})

const row = ref<HTMLElement | null>(null)
const strip = ref<HTMLElement | null>(null)
const blockBox = ref<HTMLElement | null>(null)
const hidden = ref<readonly string[]>([])
const hiddenSet = computed(() => new Set(hidden.value))
const overflowItems = computed(() => items.value.filter((item) => hiddenSet.value.has(item.key)))
const moreActive = computed(() => overflowItems.value.some((item) => item.expanded === true))
const blockLabel = computed(() => BLOCK_OPTIONS.value.find((option) => option.value === blockValue.value)?.label ?? '')
const blockCut = ref(false)
const blockShort = computed(() => (blockValue.value === 'p' ? BLOCK_OPTIONS.value[0]!.label : blockValue.value.toUpperCase()))
const { target: portalTarget } = useAdminPortal()
let observer: ResizeObserver | null = null
let chosenFromMenu = false

function fit() {
  const el = row.value
  const list = strip.value
  if (!el || !list) return
  const style = getComputedStyle(el)
  const gap = Number.parseFloat(style.columnGap) || 0
  const unit = Number.parseFloat(getComputedStyle(list).getPropertyValue('--k-h-control-sm')) || 26
  const room = el.clientWidth - (blockBox.value?.offsetWidth ?? 0) - (blockBox.value ? gap : 0)
  const rtl = style.direction === 'rtl'
  const origin = list.getBoundingClientRect()
  const boxes = Array.from(list.querySelectorAll<HTMLElement>('[data-item]'), (item) => {
    const box = item.getBoundingClientRect()
    return { id: item.dataset.item ?? '', right: rtl ? origin.right - box.left : box.right - origin.left }
  })
  const shown = blockBox.value?.querySelector<HTMLElement>('.ui-rt-toolbar__block-value > span')
  blockCut.value = shown ? shown.scrollWidth > shown.clientWidth : false
  const next = hiddenFromRow(boxes, room, unit + gap)
  if (next.join('\n') !== hidden.value.join('\n')) hidden.value = next
}

function observe() {
  observer?.disconnect()
  if (typeof ResizeObserver === 'undefined' || !row.value) return
  observer = new ResizeObserver(fit)
  observer.observe(row.value)
  if (blockBox.value) observer.observe(blockBox.value)
  for (const item of strip.value?.querySelectorAll('[data-item]') ?? []) observer.observe(item)
}

onMounted(() => {
  fit()
  observe()
})
onUnmounted(() => {
  observer?.disconnect()
  observer = null
})
const stopFit = watch(() => [items.value.map((item) => item.key).join(), blockValue.value], async () => {
  await nextTick()
  fit()
  observe()
})
onUnmounted(stopFit)

function choose(item: ToolbarItem) {
  chosenFromMenu = true
  item.run()
}

function onMenuClosed(event: Event) {
  if (chosenFromMenu) event.preventDefault()
  chosenFromMenu = false
}
</script>

<template>
  <div v-if="editor" class="ui-rt-toolbar" :data-rev="tick">
    <div ref="row" class="ui-rt-toolbar__row">
      <UiTooltip v-if="BLOCK_OPTIONS.length > 1" side="bottom" :disabled="!blockCut">
      <span ref="blockBox" class="ui-rt-toolbar__block">
        <UiSelect
          :model-value="blockValue"
          :options="BLOCK_OPTIONS"
          :aria-label="t('richtext.blockType')"
          :disabled="disabled"
          @update:model-value="onBlock"
        />
        <span class="ui-rt-toolbar__block-value" aria-hidden="true"><span>{{ blockShort }}</span></span>
      </span>
      <template #content>{{ blockLabel }}</template>
      </UiTooltip>

      <div ref="strip" class="ui-rt-toolbar__strip">
        <UiButton
          v-for="item in items" :key="item.key"
          type="button" size="sm" variant="ghost"
          :class="{ 'rt-on': item.active }"
          :data-item="item.key"
          :data-overflow="hiddenSet.has(item.key) || undefined"
          :inert="hiddenSet.has(item.key) || undefined"
          :aria-hidden="hiddenSet.has(item.key) || undefined"
          :aria-label="item.label"
          :aria-pressed="item.toggle ? (item.active ? 'true' : 'false') : undefined"
          :aria-expanded="item.expanded === undefined ? undefined : item.expanded ? 'true' : 'false'"
          :aria-controls="item.controls"
          :disabled="disabled"
          @click="item.run()"
        ><UiIcon :name="item.icon" :size="16" /></UiButton>
      </div>

      <DropdownMenuRoot v-if="overflowItems.length > 0">
        <DropdownMenuTrigger as-child>
          <button type="button" class="ui-button ui-button--ghost ui-button--sm ui-rt-toolbar__more" :class="{ 'rt-on': moreActive }" :aria-expanded="moreActive ? 'true' : undefined" :aria-label="t('richtext.moreFormatting')" :disabled="disabled">
            <UiIcon name="more-horizontal" :size="16" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuPortal :to="portalTarget">
          <DropdownMenuContent class="ui-menu" align="end" :side-offset="4" :collision-padding="8" @close-auto-focus="onMenuClosed">
            <template v-for="item in overflowItems" :key="item.key">
              <DropdownMenuCheckboxItem v-if="item.toggle" :model-value="item.active" class="ui-menu__item ui-menu__item--choice" @select="choose(item)">
                <UiIcon :name="item.icon" :size="16" />
                <span>{{ item.label }}</span>
                <span class="ui-menu__tick" aria-hidden="true"><DropdownMenuItemIndicator><UiIcon name="check" :size="16" /></DropdownMenuItemIndicator></span>
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem v-else class="ui-menu__item ui-menu__item--choice" @select="choose(item)">
                <UiIcon :name="item.icon" :size="16" />
                <span>{{ item.label }}</span>
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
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
      <p v-if="linkRefused" :id="linkErrorId" class="ui-field__error ui-rt-toolbar__link-error" role="alert">{{ t('richtext.linkSchemeRefused') }}</p>
    </div>

    <div v-if="linkInternalOpen" :id="internalPanelId" ref="internalPanel" class="ui-rt-toolbar__link ui-rt-toolbar__link--internal" role="group" :aria-label="t('richtext.linkInternal')" @keydown.esc="closePanelOnEscape">
      <p class="ui-rt-toolbar__link-title">{{ t('richtext.linkInternal') }}</p>
      <LinkInternalPicker v-model:collection="pickCollection" v-model:record-id="pickRecordId" :locale="locale ?? 'en'" />
      <UiButton type="button" size="sm" variant="primary" :disabled="pickRecordId == null" @click="applyInternalLink">{{ t('richtext.apply') }}</UiButton>
      <UiButton v-if="inLink" type="button" size="sm" variant="danger-ghost" icon="trash" @click="removeLink">{{ t('richtext.removeLink') }}</UiButton>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-rt-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-4) var(--k-space-8);
    padding: var(--k-space-2);
    border-bottom: var(--k-line) solid var(--k-border);

    &__row {
      display: flex;
      flex: 1 1 100%;
      align-items: center;
      gap: var(--k-space-2);
      min-inline-size: 0;
    }

    &__block {
      position: relative;
      display: block;
      flex: 0 0 auto;
      inline-size: calc(var(--k-space-24) * 3 + var(--k-space-20));

      .ui-select__field {
        color: transparent;
        min-block-size: var(--k-h-control-sm);

        option {
          color: var(--k-text);
        }

        &:disabled + .ui-select__icon {
          color: var(--k-disabled-text);
        }
      }
    }

    &__block-value {
      position: absolute;
      inset-block: 0;
      inset-inline: var(--k-space-6) calc(var(--k-space-6) + var(--k-icon-sm));
      display: flex;
      align-items: center;
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      pointer-events: none;
      > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    &__block:has(select:disabled) .ui-rt-toolbar__block-value {
      color: var(--k-disabled-text);
    }

    @media (forced-colors: active) {
      &__block-value { display: none; }
      &__block .ui-select__field { color: CanvasText; }
    }

    &__strip {
      display: flex;
      flex: 1 1 0;
      gap: var(--k-space-2);
      min-inline-size: 0;
      overflow: clip;
      overflow-clip-margin: var(--k-space-4);

      > .ui-button.ui-button {
        flex: 0 0 auto;
        min-inline-size: var(--k-h-control-sm);
        padding-inline: var(--k-space-4);
      }

      > [data-overflow] {
        opacity: 0;
        pointer-events: none;
      }
    }

    &__more.ui-button.ui-button {
      flex: 0 0 auto;
      min-inline-size: var(--k-h-control-sm);
      padding-inline: var(--k-space-4);
    }

    &__link {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-6);
      flex-basis: 100%;
      align-items: center;
      min-inline-size: 0;

      > .ui-input-wrap {
        flex: 1 1 8rem;
        min-inline-size: 0;
      }

      > .ui-link-internal {
        flex: 1 1 100%;
        min-inline-size: 0;
      }
    }

    &__link-title {
      flex: 1 1 100%;
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }

    &__link-error {
      flex: 1 1 100%;
      margin: 0;
    }

    &__strip .ui-button.rt-on:not(.ui-button--disabled),
    &__more.ui-button.rt-on:not(:disabled) {
      background: var(--k-accent-tint);
      box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-accent);
      color: var(--k-accent);

      @include mixins.hover {
        background: var(--k-accent-tint-hover);
      }
      .ui-icon {
        color: var(--k-accent);
      }
    }
  }
}
</style>
