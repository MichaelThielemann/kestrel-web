<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { MEDIA_TARGET } from '#kestrel-core/held-references'
import type { LimitPlace } from '../composables/useEditFormValidation'
import type { MissingPlace } from '../composables/useMissingReferences'
import { useEditorFormContext } from '../utils/editor-form-context'
import { fixApart } from '../utils/media-type-text'
import { labelOf } from '../utils/hidden-place'
import { liesIn } from '../utils/notice-place'
import { seesServerDetail } from '../utils/reason-text'
import { missingText } from '../utils/refusal-lines'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

interface Problem { where: string, cause: string, stops: boolean }
interface Line { key: string, text: string, leadsTo?: string }

const REFERENCE_TYPES = ['media', 'relation', 'repeater']

const props = defineProps<{ names: readonly string[], places: readonly MissingPlace[], limits: readonly LimitPlace[] }>()

const { t, lang } = useT()
const form = useEditorFormContext()
const held = ref(new Map<string, { value: unknown, problems: Problem[] }>())

const causeOf = (text: string) => fixApart(t, [{ cause: text }]).problems[0]?.cause ?? text

function problemsOf(name: string, label: string): Problem[] {
  const found = [
    ...props.places.filter(({ key }) => liesIn(key, name)).map(({ where, kind, blocking }) => ({ where, cause: missingText(t, kind === 'file' ? MEDIA_TARGET : ''), stops: blocking })),
    ...props.limits.filter(({ field }) => field === name).map(({ where, message, blocking }) => ({ where, cause: causeOf(message), stops: blocking })),
  ]
  const refused = REFERENCE_TYPES.includes(form.fields.value[name]?.type ?? '') ? form.errors[name] : undefined
  if (found.length > 0 || !refused) return found.length > 0 ? found : (held.value.get(name)?.problems ?? [])
  return [{ where: label, cause: causeOf(refused), stops: true }]
}

const fields = computed(() => props.names.flatMap((name) => {
  const field = form.fields.value[name]
  const label = labelOf(field, name, lang.value)
  const problems = problemsOf(name, label)
  if (problems.length === 0) return []
  const empty = form.values[name] === null || form.values[name] === undefined
  const emptied = empty && held.value.has(name)
  const stops = problems.some((problem) => problem.stops)
  return [{ name, label, problems, stops, emptied, kept: empty || field?.required === true || (field?.single !== true && !stops) }]
}))
const open = computed(() => fields.value.filter(({ emptied }) => !emptied))
const lines = computed(() => fields.value.flatMap(({ name, label, problems, emptied, kept }): Line[] =>
  emptied ? [{ key: name, text: `${label}: ${t('editor.unshown.emptied')}` }] : problems.map(({ where, cause }, at) => ({ key: `${name}/${at}`, text: `${where}: ${cause}`, ...(kept ? { leadsTo: name } : {}) }))))
const actions = computed(() => fields.value.filter(({ emptied, kept }) => emptied || !kept))

const lead = computed(() => {
  const kind = open.value.some(({ stops }) => stops) ? 'refused' : 'lead'
  return t(`editor.unshown.${kind}_${pluralRule(lang.value, open.value.length || fields.value.length)}`)
})
const fix = computed(() => {
  const kept = open.value.filter((field) => field.kept)
  const names = new Intl.ListFormat(lang.value, { type: 'conjunction' }).format(kept.map(({ label }) => t('editor.limit.fieldName', { name: label })))
  const kind = seesServerDetail() ? 'keptAdmin' : 'kept'
  return [
    ...(kept.length < open.value.length ? [t('editor.unshown.fix')] : []),
    ...(kept.length > 0 ? [t(`editor.unshown.fix.${kind}_${pluralRule(lang.value, kept.length)}`, { fields: names })] : []),
  ].join(' ')
})

function toggle({ name, emptied, problems }: { name: string, emptied: boolean, problems: Problem[] }) {
  const value = emptied ? held.value.get(name)?.value : null
  if (!emptied) held.value = new Map(held.value).set(name, { value: form.values[name], problems })
  const change = () => form.setField(name, value)
  if (form.ownStep) form.ownStep(change)
  else change()
}

onUnmounted(watch(() => form.baselineGeneration.value, () => { held.value = new Map() }))
</script>

<template>
  <div class="editor__limits" role="status" aria-live="polite">
    <KestrelUiAlert v-if="fields.length" :variant="open.length ? 'warning' : 'info'" live="off" class="editor__unshown">
      <p class="editor__unshown-lead">{{ lead }}</p>
      <ul class="editor__unshown-fields">
        <li v-for="line in lines" :key="line.key" :data-field-key="line.leadsTo" class="editor__unshown-field"><span :tabindex="line.leadsTo && -1">{{ line.text }}</span></li>
      </ul>
      <KestrelUiFixLine v-if="fix" :fix="fix" />
      <template v-if="actions.length" #actions>
        <span v-for="field in actions" :key="field.name" :data-field-key="field.name">
          <KestrelUiButton type="button" variant="secondary" size="sm" wrap @click="toggle(field)">{{ t(field.emptied ? 'editor.unshown.restore' : 'editor.unshown.empty', { field: field.label }) }}</KestrelUiButton>
        </span>
      </template>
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
