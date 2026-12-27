<script setup lang="ts">
import { ref, computed, nextTick, useId, watch } from 'vue'
import { splitPathInput, joinFolder, displayFolderPath } from '../utils/library'
import { pluralRule } from '../utils/validation-text'
import { matchParts } from '../utils/match-parts'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ folder: string; folders: string[]; disabled?: boolean }>()
const emit = defineEmits<{ navigate: [string] }>()

const { t, lang } = useT()
const listId = useId()

const editing = ref(false)
const draft = ref('')
const editor = ref<HTMLElement | null>(null)
const editButton = ref<{ focus: () => void } | null>(null)

const segments = computed(() => {
  const out: { label: string; path: string }[] = []
  let acc = ''
  for (const s of props.folder.split('/').filter(Boolean)) {
    acc = acc ? `${acc}/${s}` : s
    out.push({ label: s, path: acc })
  }
  return out
})

const collapsed = computed(() => segments.value.length > 2)
const middle = computed(() =>
  collapsed.value ? segments.value.slice(0, -1).map((s) => ({ label: s.label, value: s.path })) : [],
)
const shown = computed(() => (collapsed.value ? segments.value.slice(-1) : segments.value))

const suggestions = computed(() => {
  if (!editing.value) return []
  const { parent, fragment } = splitPathInput(draft.value)
  const base = joinFolder(parent)
  const frag = fragment.toLowerCase()
  return props.folders.filter((path) => {
    const at = path.lastIndexOf('/')
    const inParent = (at === -1 ? '' : path.slice(0, at)) === base
    return (
      inParent &&
      path
        .slice(at + 1)
        .toLowerCase()
        .includes(frag)
    )
  })
})

const active = ref(-1)
const viaKeyboard = ref(false)
const fragment = computed(() => splitPathInput(draft.value).fragment)
const noMatch = computed(() => editing.value && suggestions.value.length === 0)
watch(draft, () => {
  active.value = -1
})
const optionId = (index: number) => `${listId}-option-${index}`
const activeId = computed(() => (active.value >= 0 ? optionId(active.value) : undefined))
const countText = computed(() => {
  const n = suggestions.value.length
  return n === 0
    ? t('mediaPath.noMatch')
    : t(pluralRule(lang.value, n) === 'one' ? 'mediaPath.suggestionCount_one' : 'mediaPath.suggestionCount', { n })
})

function move(step: 1 | -1) {
  const count = suggestions.value.length
  if (count === 0) return
  viaKeyboard.value = true
  const next = active.value + step
  active.value = next < 0 ? count - 1 : next >= count ? 0 : next
  void nextTick(() => document.getElementById(optionId(active.value))?.scrollIntoView?.({ block: 'nearest' }))
}
function accept() {
  const chosen = suggestions.value[active.value]
  commit(chosen ?? joinFolder(draft.value))
}

function startEdit() {
  draft.value = displayFolderPath(props.folder)
  editing.value = true
  void nextTick(() => editor.value?.querySelector('input')?.focus())
}
function stopEdit() {
  editing.value = false
  void nextTick(() => editButton.value?.focus())
}
function commit(path: string) {
  stopEdit()
  emit('navigate', path)
}
function cancel() {
  stopEdit()
}
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (!editing.value || (next instanceof Node && editor.value?.contains(next)) || !document.hasFocus()) return
  editing.value = false
}

function onSuggestionPointerMove(index: number) {
  active.value = index
  viaKeyboard.value = false
}
</script>

<template>
  <div class="media-pathbar">
    <template v-if="!editing">
      <nav class="media-pathbar__segments" :aria-label="t('mediaPath.navAriaLabel')">
        <KestrelMediaPathSegment
          icon="folder"
          class="media-pathbar__seg media-pathbar__seg--root"
          :class="{ 'media-pathbar__seg--short': segments.length > 0 }"
          :text="displayFolderPath(folder) || t('media.topLevel')"
          label-class="ui-button__hideable media-pathbar__root-label"
          :aria-current="segments.length ? undefined : 'location'"
          @click="emit('navigate', '')"
          >{{ t('media.topLevel') }}</KestrelMediaPathSegment
        >
        <template v-if="middle.length">
          <KestrelUiIcon name="chevron-right" :size="14" class="media-pathbar__sep" aria-hidden="true" />
          <KestrelUiActionMenu
            :items="middle"
            :label="t('mediaPath.middleAriaLabel')"
            @select="(path: string) => emit('navigate', path)"
          />
        </template>
        <template v-for="seg in shown" :key="seg.path">
          <KestrelUiIcon name="chevron-right" :size="14" class="media-pathbar__sep" aria-hidden="true" />
          <KestrelMediaPathSegment
            class="media-pathbar__seg"
            :text="displayFolderPath(folder)"
            :aria-current="seg.path === folder ? 'location' : undefined"
            @click="emit('navigate', seg.path)"
            >{{ seg.label }}</KestrelMediaPathSegment
          >
        </template>
      </nav>
      <KestrelUiButton
        ref="editButton"
        type="button"
        data-test="path-edit"
        variant="ghost"
        size="sm"
        icon="pencil"
        :disabled="disabled"
        :aria-label="t('mediaPath.editAriaLabel')"
        @click="startEdit"
      />
    </template>
    <div v-else ref="editor" class="media-pathbar__editor" @keydown.esc.stop="cancel" @focusout="onFocusOut">
      <KestrelUiTextInput
        v-model="draft"
        class="media-pathbar__input"
        slim
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        :aria-expanded="suggestions.length > 0"
        :aria-controls="suggestions.length ? listId : undefined"
        :aria-activedescendant="activeId"
        :aria-label="t('mediaPath.inputAriaLabel')"
        autocomplete="off"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="accept"
      />
      <span class="media-pathbar__live" role="status">{{ countText }}</span>
      <ul
        v-if="suggestions.length"
        :id="listId"
        class="media-pathbar__suggestions"
        :class="{ 'is-keyboard': viaKeyboard }"
        role="listbox"
        :aria-label="t('mediaPath.suggestionsLabel')"
        @mousedown.prevent
      >
        <li
          v-for="(s, i) in suggestions"
          :id="optionId(i)"
          :key="s"
          role="option"
          class="ui-combobox__item media-pathbar__suggestion"
          :data-active="i === active || undefined"
          :aria-selected="i === active"
          @pointermove="onSuggestionPointerMove(i)"
          @click="commit(s)"
        >
          <span class="ui-combobox__title"
            ><template v-for="(part, n) in matchParts(displayFolderPath(s), fragment)" :key="n"
              ><mark v-if="part.match" class="ui-combobox__match">{{ part.text }}</mark
              ><template v-else>{{ part.text }}</template></template
            ></span
          >
        </li>
      </ul>
      <p
        v-else-if="noMatch"
        class="media-pathbar__suggestions ui-combobox__note"
        data-test="path-no-match"
        @mousedown.prevent
      >
        {{ t('mediaPath.noMatch') }}
      </p>
    </div>
    <span v-if="$slots.end" class="media-pathbar__end"><slot name="end" /></span>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-pathbar {
  display: flex;
  align-items: center;
  gap: var(--k-space-6);
  position: relative;
  min-block-size: var(--k-h-control);

  &__editor :deep(.ui-input) {
    line-height: 1.5;
  }

  &__segments {
    display: flex;
    align-items: center;
    gap: 0;
    min-inline-size: 0;
  }

  & :deep(.media-pathbar__seg) {
    min-inline-size: var(--k-h-target-min);

    &:not([aria-current]) {
      flex-shrink: 1000;
    }

    .ui-button__label {
      display: flex;
      min-inline-size: 0;
    }
  }

  &__end {
    margin-inline-start: auto;
    white-space: nowrap;
  }

  @container (max-width: 48rem) {
    :deep(.media-pathbar__seg--short .media-pathbar__root-label) {
      @include mixins.sr-only;
    }
  }

  & :deep(.media-pathbar__seg--root) {
    min-inline-size: calc(var(--k-icon-sm) + 2 * var(--k-space-8) + 2 * var(--k-line));
  }

  & :deep(.media-pathbar__seg[aria-current]) {
    font-weight: var(--k-weight-semibold);
  }

  &__sep {
    flex: none;
    color: var(--k-text-muted);
  }

  &__input {
    min-width: 18rem;
  }

  &__suggestions {
    position: absolute;
    top: 100%;
    left: 0;
    z-index: var(--k-z-dropdown);
    list-style: none;
    margin: var(--k-space-4) 0 0;
    padding: var(--k-space-4);
    background: var(--k-bg-surface);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    min-width: 18rem;
    max-inline-size: min(32rem, 90vw);
    max-block-size: min(16rem, 50dvh);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-sizing: border-box;
    text-align: start;
    display: flex;
    flex-direction: column;
    gap: var(--k-line);

    &.is-keyboard :deep(.ui-combobox__item[data-active]) {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
  }

  &__suggestion {
    flex: none;
    padding-block: var(--k-space-4);
    overflow-wrap: anywhere;
    color: var(--k-text);
  }

  &__live {
    @include mixins.sr-only;
  }
}
</style>
