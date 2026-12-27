<script setup lang="ts">
import { nextTick, onUnmounted, ref, useTemplateRef } from 'vue'
import type { LimitPlace } from '../composables/useLimitPlaces'
import type { MissingPlace } from '../composables/useMissingReferences'
import { useUnshownFields, type UnshownAction } from '../composables/useUnshownFields'
import { useEditorFormContext } from '../utils/editor-form-context'

const props = defineProps<{
  names: readonly string[]
  places: readonly MissingPlace[]
  limits: readonly LimitPlace[]
}>()

const { groups, pending, fix, actions } = useUnshownFields(useEditorFormContext(), {
  names: () => props.names,
  places: () => props.places,
  limits: () => props.limits,
})

const DOUBLE_CLICK_MS = 500
const isHeld = ref(false)
let held: ReturnType<typeof setTimeout> | undefined
function holdPointer() {
  clearTimeout(held)
  isHeld.value = true
  held = setTimeout(() => {
    isHeld.value = false
  }, DOUBLE_CLICK_MS)
}
onUnmounted(() => clearTimeout(held))
function keepFocus(event: MouseEvent) {
  if (isHeld.value) event.preventDefault()
}

const box = useTemplateRef<HTMLElement>('box')
async function run(action: UnshownAction) {
  action.run()
  holdPointer()
  await nextTick()
  const next = actions.value.findLast(({ field, restores }) =>
    action.restores ? field === action.field : restores && (field ?? action.field) === action.field,
  )
  const button = next && box.value?.querySelector<HTMLElement>(`[data-action="${CSS.escape(next.key)}"] button`)
  ;(button ?? box.value?.querySelector<HTMLElement>('.editor__unshown-lead'))?.focus()
}
</script>

<template>
  <div
    ref="box"
    class="editor__limits"
    :class="{ 'editor__limits--held': isHeld, 'editor__limits--quiet': !groups.length && !pending.length }"
    role="status"
    aria-live="polite"
    @mousedown="keepFocus"
  >
    <KestrelUiAlert
      v-if="groups.length || pending.length"
      :variant="groups.length ? 'warning' : 'info'"
      live="off"
      class="editor__unshown"
    >
      <template v-for="group in groups" :key="group.key">
        <p class="editor__unshown-lead" tabindex="-1" :data-stops-save="group.stops || undefined">{{ group.lead }}</p>
        <ul v-if="group.lines.length" class="editor__unshown-fields">
          <li v-for="line in group.lines" :key="line.key" :data-field-key="line.field" class="editor__unshown-field">
            <span tabindex="-1">{{ line.text }}</span>
          </li>
          <li v-if="group.more" class="editor__unshown-field">{{ group.more }}</li>
        </ul>
      </template>
      <p v-for="text in pending" :key="text" class="editor__unshown-pending">{{ text }}</p>
      <KestrelUiFixLine v-if="fix" :fix="fix" />
      <template v-if="actions.length" #actions>
        <span v-for="action in actions" :key="action.key" :data-action="action.key">
          <KestrelUiButton type="button" variant="secondary" size="sm" wrap @click="run(action)">{{
            action.text
          }}</KestrelUiButton>
        </span>
      </template>
    </KestrelUiAlert>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor__unshown-lead,
  .editor__unshown-pending,
  .editor__unshown-fields {
    margin: 0;
  }
  .editor__unshown-pending + .editor__unshown-pending,
  .editor__unshown-lead + .fix-line,
  .editor__unshown-pending + .fix-line {
    margin-block-start: var(--k-space-4);
  }
  .editor__unshown-fields + .editor__unshown-lead,
  .editor__unshown-lead + .editor__unshown-pending,
  .editor__unshown-fields + .editor__unshown-pending {
    margin-block-start: var(--k-space-8);
  }
  .editor__unshown-lead:focus {
    border-radius: var(--k-radius-sm);
    outline: var(--k-focus-width) solid var(--k-focus-ring);
    outline-offset: var(--k-focus-offset);
  }
  .editor__unshown-fields {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    margin-block: var(--k-space-4);
    padding: 0;
    list-style: none;
  }
  .editor__unshown-field {
    overflow-wrap: anywhere;
  }
  .editor__limits--held [data-action] {
    pointer-events: none;
  }
}
</style>
