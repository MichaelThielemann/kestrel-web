<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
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
import { richtextToolbarFormats } from '../../utils/richtext-toolbar-formats'
import { measureToolbarRow } from '../../utils/row-fit'
import { useRichtextLink } from '#kestrel-admin/composables/useRichtextLink'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ editor: Editor | undefined; locale?: string; disabled?: boolean; config?: RichtextConfig; fullscreen?: boolean }>()
const emit = defineEmits<{ toggleFullscreen: [] }>()
const cfg = computed(() => props.config ?? resolveRichtextConfig(undefined))
const { t } = useT()

const FORMATS = computed(() => richtextToolbarFormats(t))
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

const {
  linkOpen, linkUrl, linkRefused, linkErrorId, linkInternalOpen, pickCollection, pickRecordId,
  linkPanelId, internalPanelId, internalTitleId, announcement, linkPanel, internalPanel,
  inLink, inInternalLink, toggleLink, applyLink, toggleInternalLink, applyInternalLink, removeLink,
  closePanelOnEscape, panelOpen, closePanels,
} = useRichtextLink(() => props.editor, tick)
defineExpose({ panelOpen, closePanels })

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
  for (const item of [...FORMATS.value.marks, ...FORMATS.value.blocks]) {
    if (cfg.value.formats.has(item.name)) byName.set(item.name, { key: item.name, label: item.label, icon: item.icon, toggle: item.active !== undefined, active: item.active?.(e) ?? false, run: () => item.run(e) })
  }
  for (const item of FORMATS.value.extra) byName.set(item.name, { key: item.name, label: item.label, icon: item.icon, toggle: false, active: false, run: () => item.run(e) })
  if (cfg.value.formats.has('link')) {
    byName.set('link', { key: 'link', label: t('richtext.link'), icon: 'link', toggle: true, active: inLink.value, expanded: linkOpen.value, controls: linkPanelId, run: toggleLink })
    byName.set('linkInternal', { key: 'linkInternal', label: t('richtext.linkInternal'), icon: 'link-2', toggle: true, active: inInternalLink.value, expanded: linkInternalOpen.value, controls: internalPanelId, run: toggleInternalLink })
  }
  return ORDER.flatMap((name) => byName.get(name) ?? [])
})

const row = ref<HTMLElement | null>(null)
const strip = ref<HTMLElement | null>(null)
const blockBox = () => row.value?.querySelector<HTMLElement>('.ui-rt-toolbar__block') ?? null
const hidden = ref<readonly string[]>([])
const hiddenSet = computed(() => new Set(hidden.value))
const overflowItems = computed(() => items.value.filter((item) => hiddenSet.value.has(item.key)))
const moreActive = computed(() => overflowItems.value.some((item) => item.active || item.expanded === true))
const blockLabel = computed(() => BLOCK_OPTIONS.value.find((option) => option.value === blockValue.value)?.label ?? '')
const blockCut = ref(false)
const { target: portalTarget } = useAdminPortal()
let observer: ResizeObserver | null = null
let chosenFromMenu = false

function fit() {
  const el = row.value
  const list = strip.value
  if (!el || !list) return
  const next = measureToolbarRow(el, list, blockBox(), props.fullscreen !== undefined)
  blockCut.value = next.blockCut
  if (next.hidden.join('\n') !== hidden.value.join('\n')) hidden.value = next.hidden
}

function observe() {
  observer?.disconnect()
  if (typeof ResizeObserver === 'undefined' || !row.value) return
  observer = new ResizeObserver(fit)
  observer.observe(row.value)
  const block = blockBox()
  if (block) observer.observe(block)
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
  <div v-if="editor" class="ui-rt-toolbar" :class="{ 'ui-rt-toolbar--fullscreen': fullscreen }" :data-rev="tick">
    <div ref="row" class="ui-rt-toolbar__row">
      <UiTooltip v-if="BLOCK_OPTIONS.length > 1" side="bottom" :disabled="!blockCut">
      <span class="ui-rt-toolbar__block">
        <UiSelect
          :model-value="blockValue"
          :options="BLOCK_OPTIONS"
          :aria-label="blockCut ? `${t('richtext.blockType')}: ${blockLabel}` : t('richtext.blockType')"
          :disabled="disabled"
          @update:model-value="onBlock"
        />
      </span>
      <template #content>{{ blockLabel }}</template>
      </UiTooltip>

      <div ref="strip" class="ui-rt-toolbar__strip">
        <UiButton
          v-for="item in items" :key="item.key"
          type="button" size="sm" variant="ghost"
          :class="{ 'rt-on': item.active || item.expanded === true }"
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
          <button type="button" class="ui-button ui-button--ghost ui-button--sm ui-rt-toolbar__more" :class="{ 'rt-on': moreActive }" :aria-label="t('richtext.moreFormatting')" :disabled="disabled">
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

      <UiButton
        v-if="fullscreen !== undefined"
        type="button" size="sm" variant="ghost"
        class="ui-rt-toolbar__fullscreen"
        :class="{ 'rt-on': fullscreen }"
        data-rt-fullscreen
        :aria-label="t('richtext.fullscreen')"
        :aria-pressed="fullscreen ? 'true' : 'false'"
        :disabled="disabled"
        @click="emit('toggleFullscreen')"
      ><UiIcon :name="fullscreen ? 'minimize' : 'maximize'" :size="16" /></UiButton>
    </div>

    <p class="ui-rt-toolbar__live" role="status">{{ announcement }}</p>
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

    <div v-if="linkInternalOpen" :id="internalPanelId" ref="internalPanel" class="ui-rt-toolbar__link ui-rt-toolbar__link--internal" role="group" :aria-labelledby="internalTitleId" @keydown.esc="closePanelOnEscape">
      <p :id="internalTitleId" class="ui-rt-toolbar__link-title">{{ t('richtext.linkInternal') }}</p>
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

    &--fullscreen {
      .ui-rt-toolbar__block { inline-size: calc(var(--k-space-24) * 5 + var(--k-space-20)); }
    }

    &__block {
      position: relative;
      display: block;
      flex: 0 0 auto;
      inline-size: calc(var(--k-space-24) * 3 + var(--k-space-20));
      padding-inline-end: var(--k-space-4);

      &::after {
        content: '';
        position: absolute;
        inset-block-start: var(--k-space-4);
        inset-inline-end: 0;
        inline-size: var(--k-line);
        block-size: calc(var(--k-space-16) + var(--k-space-2));
        background: var(--k-border);
      }

      .ui-select__field {
        min-block-size: var(--k-h-control-sm);
        block-size: var(--k-h-control-sm);
        gap: var(--k-space-4);
        padding: 0 var(--k-space-4) 0 var(--k-space-8);
        border: 0;
        background: transparent;
        font-weight: var(--k-weight-medium);

        &:hover:not(:disabled) {
          background: var(--k-bg-subtle);
        }
      }

      .ui-select__value {
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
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

        &:not(:disabled, .rt-on) {
          color: var(--k-text-secondary);
        }
      }

      > [data-overflow] {
        opacity: 0;
        pointer-events: none;
      }
    }

    &__more.ui-button.ui-button,
    &__fullscreen.ui-button.ui-button {
      flex: 0 0 auto;
      min-inline-size: var(--k-h-control-sm);
      padding-inline: var(--k-space-4);

      &:not(:disabled, .rt-on) {
        color: var(--k-text-secondary);
      }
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

    &__live {
      @include mixins.sr-only;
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
    &__more.ui-button.rt-on:not(:disabled),
    &__fullscreen.ui-button.rt-on:not(:disabled) {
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
