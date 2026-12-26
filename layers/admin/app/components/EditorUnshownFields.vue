<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { MEDIA_TARGET } from '#kestrel-core/held-references'
import type { LimitPlace } from '../composables/useEditFormValidation'
import type { MissingPlace } from '../composables/useMissingReferences'
import { useEditorFormContext } from '../utils/editor-form-context'
import { fixApart } from '../utils/media-type-text'
import { labelOf } from '../utils/hidden-place'
import { seesServerDetail } from '../utils/reason-text'
import { missingText } from '../utils/refusal-lines'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

interface Problem { cause: string, stops: boolean }

const props = defineProps<{ names: readonly string[], places: readonly MissingPlace[], limits: readonly LimitPlace[] }>()

const { t, lang } = useT()
const form = useEditorFormContext()
const held = ref(new Map<string, Problem & { value: unknown }>())

function problemOf(name: string): Problem | undefined {
  const place = props.places.find(({ key }) => key === `/${name}`)
  if (place) return { cause: missingText(t, place.kind === 'file' ? MEDIA_TARGET : ''), stops: place.blocking }
  const limit = props.limits.find(({ pointer }) => pointer === `/${name}`)
  const cause = form.errors[name] || limit?.message
  if (!cause) return held.value.get(name)
  return { cause: fixApart(t, [{ cause }]).problems[0]?.cause ?? cause, stops: !!form.errors[name] || limit?.blocking === true }
}

const rows = computed(() => props.names.flatMap((name) => {
  const problem = problemOf(name)
  if (!problem) return []
  const field = form.fields.value[name]
  const empty = form.values[name] === null || form.values[name] === undefined
  return [{ name, ...problem, label: labelOf(field, name, lang.value), emptied: empty && held.value.has(name), fixed: empty || field?.required === true }]
}))
const open = computed(() => rows.value.filter(({ emptied }) => !emptied))
const lead = computed(() => t(`editor.unshown.${open.value.some(({ stops }) => stops) ? 'refused' : 'lead'}_${pluralRule(lang.value, open.value.length || rows.value.length)}`))
const fix = computed(() => [
  ...(open.value.some(({ fixed }) => !fixed) ? [t('editor.unshown.fix')] : []),
  ...(open.value.some(({ fixed }) => fixed) ? [t(seesServerDetail() ? 'editor.unshown.fix.requiredAdmin' : 'editor.unshown.fix.required')] : []),
].join(' '))

function write(name: string, value: unknown) {
  const change = () => form.setField(name, value)
  if (form.ownStep) form.ownStep(change)
  else change()
}

function toggle({ name, emptied, cause, stops }: { name: string, emptied: boolean } & Problem) {
  if (emptied) return write(name, held.value.get(name)?.value)
  held.value = new Map(held.value).set(name, { cause, stops, value: form.values[name] })
  write(name, null)
}

onUnmounted(watch(() => form.baselineGeneration.value, () => { held.value = new Map() }))
</script>

<template>
  <div class="editor__limits" role="status" aria-live="polite">
    <KestrelUiAlert v-if="rows.length" :variant="open.length ? 'warning' : 'info'" live="off" class="editor__unshown">
      <p class="editor__unshown-lead">{{ lead }}</p>
      <ul class="editor__unshown-fields">
        <li v-for="row in rows" :key="row.name" :data-field-key="row.name" class="editor__unshown-field">
          <span class="editor__unshown-text">{{ row.label }}: {{ row.emptied ? t('editor.unshown.emptied') : row.cause }}</span>
          <KestrelUiButton v-if="row.emptied || !row.fixed" type="button" variant="secondary" size="sm" wrap @click="toggle(row)">{{ t(row.emptied ? 'editor.unshown.restore' : 'editor.unshown.empty', { field: row.label }) }}</KestrelUiButton>
        </li>
      </ul>
      <KestrelUiFixLine v-if="fix" :fix="fix" />
    </KestrelUiAlert>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor__unshown-lead,
  .editor__unshown-fields {
    margin: 0;
  }
  .editor__unshown-fields {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    margin-block: var(--k-space-4) var(--k-space-6);
    padding: 0;
    list-style: none;
  }
  .editor__unshown-field {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-4) var(--k-space-8);
  }
  .editor__unshown-text {
    overflow-wrap: anywhere;
  }
}
</style>
