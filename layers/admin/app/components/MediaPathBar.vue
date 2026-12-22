<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import { splitPathInput, joinFolder, displayFolderPath } from '../utils/library'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ folder: string; folders: string[] }>()
const emit = defineEmits<{ navigate: [string] }>()

const { t } = useT()

const editing = ref(false)
const draft = ref('')
const editor = ref<HTMLElement | null>(null)
const editButton = ref<{ focus: () => void } | null>(null)

const segments = computed(() => {
  const out: { label: string; path: string }[] = []
  let acc = ''
  for (const s of props.folder.split('/').filter(Boolean)) { acc = acc ? `${acc}/${s}` : s; out.push({ label: s, path: acc }) }
  return out
})

const suggestions = computed(() => {
  if (!editing.value) return []
  const { parent, fragment } = splitPathInput(draft.value)
  const base = joinFolder(parent)
  const frag = fragment.toLowerCase()
  return props.folders.filter((path) => {
    const at = path.lastIndexOf('/')
    const inParent = (at === -1 ? '' : path.slice(0, at)) === base
    return inParent && path.slice(at + 1).toLowerCase().includes(frag)
  })
})

function startEdit() {
  draft.value = displayFolderPath(props.folder)
  editing.value = true
  void nextTick(() => editor.value?.querySelector('input')?.focus())
}
function stopEdit() {
  editing.value = false
  void nextTick(() => editButton.value?.focus())
}
function commit(path: string) { stopEdit(); emit('navigate', path) }
function cancel() { stopEdit() }
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (!editing.value || (next instanceof Node && editor.value?.contains(next)) || !document.hasFocus()) return
  editing.value = false
}
</script>

<template>
  <div class="media-pathbar">
    <template v-if="!editing">
      <nav class="media-pathbar__segments" :aria-label="t('mediaPath.navAriaLabel')">
        <KestrelUiButton type="button" variant="ghost" size="sm" icon="folder" class="media-pathbar__seg media-pathbar__seg--root" :aria-current="segments.length ? undefined : 'location'" @click="emit('navigate', '')">{{ t('media.topLevel') }}</KestrelUiButton>
        <template v-for="(seg, i) in segments" :key="seg.path">
          <KestrelUiIcon name="chevron-right" :size="14" class="media-pathbar__sep" aria-hidden="true" />
          <KestrelUiButton type="button" variant="ghost" size="sm" class="media-pathbar__seg" :aria-current="i === segments.length - 1 ? 'location' : undefined" @click="emit('navigate', seg.path)">{{ seg.label }}</KestrelUiButton>
        </template>
      </nav>
      <KestrelUiButton ref="editButton" type="button" data-test="path-edit" variant="ghost" size="sm" icon="pencil" :aria-label="t('mediaPath.editAriaLabel')" @click="startEdit" />
    </template>
    <div v-else ref="editor" class="media-pathbar__editor" @keydown.esc.stop="cancel" @focusout="onFocusOut">
      <KestrelUiTextInput
        v-model="draft"
        class="media-pathbar__input"
        slim
        :aria-label="t('mediaPath.inputAriaLabel')"
        @keydown.enter.prevent="commit(joinFolder(draft))"
      />
      <ul v-if="suggestions.length" class="media-pathbar__suggestions" @mousedown.prevent>
        <li v-for="s in suggestions" :key="s">
          <KestrelUiButton variant="bare" class="media-pathbar__suggestion" @click="commit(s)">{{ displayFolderPath(s) }}</KestrelUiButton>
        </li>
      </ul>
    </div>
    <span v-if="$slots.end" class="media-pathbar__end"><slot name="end" /></span>
  </div>
</template>

<style lang="scss" scoped>
.media-pathbar {
  display: flex;
  align-items: center;
  gap: var(--k-space-6);
  position: relative;
  min-block-size: calc(var(--k-text-md) * 1.5 + var(--k-space-4) * 2 + 2px);

  &__editor :deep(.ui-input) {
    line-height: 1.5;
  }

  &__segments {
    display: flex;
    align-items: center;
    gap: 0;
    flex-wrap: wrap;
  }

  &__end {
    margin-inline-start: auto;
    white-space: nowrap;
  }

  &__seg[aria-current] {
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
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    min-width: 18rem;
  }

  &__suggestion {
    display: block;
    width: 100%;
    text-align: left;
    padding: var(--k-space-4) var(--k-space-6);
    border-radius: var(--k-radius-sm);

    @media (hover: hover) {
      &:hover {
        background: var(--k-bg-subtle);
      }
    }
  }
}
</style>
