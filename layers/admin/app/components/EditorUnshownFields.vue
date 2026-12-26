<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue'
import type { LimitPlace } from '../composables/useEditFormValidation'
import type { MissingPlace } from '../composables/useMissingReferences'
import { useUnshownFields, type UnshownAction } from '../composables/useUnshownFields'
import { useEditorFormContext } from '../utils/editor-form-context'

const props = defineProps<{ names: readonly string[], places: readonly MissingPlace[], limits: readonly LimitPlace[] }>()

const { groups, pending, fix, actions } = useUnshownFields(useEditorFormContext(), { names: () => props.names, places: () => props.places, limits: () => props.limits })

const box = useTemplateRef<HTMLElement>('box')
async function run(action: UnshownAction) {
  action.run()
  await nextTick()
  const next = actions.value.findLast(({ field }) => field === action.field)
  const button = next && box.value?.querySelector<HTMLElement>(`[data-action="${CSS.escape(next.key)}"] button`)
  ;(button ?? box.value?.querySelector<HTMLElement>('.editor__unshown-lead'))?.focus()
}
</script>

<template>
  <div ref="box" class="editor__limits" role="status" aria-live="polite">
    <KestrelUiAlert v-if="groups.length || pending.length" :variant="groups.length ? 'warning' : 'info'" live="off" class="editor__unshown">
      <template v-for="group in groups" :key="group.key">
        <p class="editor__unshown-lead" tabindex="-1" :data-stops-save="group.stops || undefined">{{ group.lead }}</p>
        <ul v-if="group.lines.length" class="editor__unshown-fields">
          <li v-for="line in group.lines" :key="line.key" :data-field-key="line.field" class="editor__unshown-field"><span tabindex="-1">{{ line.text }}</span></li>
          <li v-if="group.more" class="editor__unshown-field">{{ group.more }}</li>
        </ul>
      </template>
      <p v-for="text in pending" :key="text" class="editor__unshown-pending">{{ text }}</p>
      <KestrelUiFixLine v-if="fix" :fix="fix" />
      <template v-if="actions.length" #actions>
        <span v-for="action in actions" :key="action.key" :data-action="action.key">
          <KestrelUiButton type="button" variant="secondary" size="sm" wrap @click="run(action)">{{ action.text }}</KestrelUiButton>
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
}
</style>
