<script setup lang="ts">
import { computed, inject, provide, readonly, ref, nextTick } from 'vue'
import FieldLayout from './Layout.vue'
import RepeaterInsert from './RepeaterInsert.vue'
import RepeaterRow from './RepeaterRow.vue'
import RepeaterRowNote from './RepeaterRowNote.vue'
import { useRepeater } from '../../composables/useRepeater'
import { useRepeaterDrag } from '../../composables/useRepeaterDrag'
import { useRepeaterFocus } from '../../composables/useRepeaterFocus'
import { useRowDisclosure } from '../../composables/useRowDisclosure'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { rowSummary, rowTitle } from '../../utils/row-title'
import { rowNotesKey } from '../../utils/row-notes'
import { useRowNoteAnnouncer } from '../../composables/useRowNoteAnnouncer'
import type { FieldComponentProps } from '../../utils/field-component'
import { localizedSubFields } from '../../utils/field-lang'
import { useRepeaterRowErrors } from '../../composables/useRepeaterRowErrors'
import { fieldIs, type FieldDef, type LayoutNode } from '#kestrel-admin/types/kestrel'
import { entryLimits, limitState } from '#kestrel-admin/utils/kestrel'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
const props = defineProps<FieldComponentProps>()
const model = defineModel<Record<string, unknown>[] | null>()

const subFields = computed<Record<string, FieldDef>>(() => {
  const field = props.field
  return fieldIs(field, 'repeater') ? field.options.fields : {}
})

const subLayout = computed<LayoutNode[] | undefined>(() => {
  const field = props.field
  return fieldIs(field, 'repeater') ? field.options.fieldLayout : undefined
})
const renderedSubFields = computed(() => localizedSubFields(subFields.value, props.field.localized))
const { rows, keys, addRow, removeRow, move, setCell, insertRow, duplicateRow, onReplaced } = useRepeater(model, subFields)
const { t, lang } = useT()
const viewOnly = useViewOnly()

const max = computed(() => entryLimits(props.field).max)
const limit = computed(() => limitState(rows.value.length, max.value))
const atLimit = computed(() => limit.value.full || limit.value.over)
const counter = computed(() => (max.value !== undefined && !viewOnly.value ? t(`field.repeater.count_of_${pluralRule(lang.value, max.value)}`, { n: rows.value.length, max: max.value }) : undefined))
const warning = computed(() => {
  if (viewOnly.value || max.value === undefined) return undefined
  if (limit.value.over) return t('field.repeater.over_limit', { n: rows.value.length, max: max.value })
  return limit.value.full ? t(`field.repeater.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value }) : undefined
})

const scope = inject(fieldScopeKey, null) ?? props.fieldKey
if (scope) provide(fieldScopeKey, scope)
const { rowAlert, rowScalarErrors, rowNestedErrors } = useRepeaterRowErrors(() => props.rowErrors)

const { rowsEl, ...focus } = useRepeaterFocus()
const addEl = ref<{ focus: () => void } | null>(null)
const liveMessage = ref('')

const form = inject(editorFormContextKey, null)
const disclosure = useRowDisclosure(keys, {
  rowErrors: () => props.rowErrors,
  restores: () => form?.restores?.value,
  restored: (i) => void nextTick(() => focus.reveal(i)),
})
onReplaced(disclosure.replaced)
const collapsible = computed(() => rows.value.length > 3)

function say(msg: string) {
  liveMessage.value = msg === liveMessage.value ? `${msg}\u200B` : msg
}
const rowNotes = inject(rowNotesKey, null)
const scopeNotes = computed(() => (scope ? rowNotes?.value[scope] : undefined) ?? {})
useRowNoteAnnouncer(() => scopeNotes.value, say)
function announce(to: number) {
  say(t('field.repeater.moved', { n: to + 1, total: rows.value.length }))
}

const drag = useRepeaterDrag({
  disabled: () => props.disabled,
  drop: (from, to) => {
    move(from, to)
    void nextTick(() => announce(to))
  },
})

function moveRow(from: number, to: number) {
  move(from, to)
  void nextTick(() => {
    announce(to)
    focus.move(to, to < from ? 'up' : 'down')
  })
}

function sayEnd(i: number, dir: -1 | 1) {
  say(t(dir < 0 ? 'field.repeater.first_row' : 'field.repeater.last_row', { n: i + 1 }))
}

function removeRowAt(i: number) {
  removeRow(i)
  say(t('field.repeater.removed', { n: i + 1, remaining: rows.value.length }))
  void nextTick(() => {
    const next = rows.value.length > 0 ? focus.toggle(Math.min(i, rows.value.length - 1)) : undefined
    if (next) next.focus()
    else addEl.value?.focus()
  })
}

function openNewRow(at: number) {
  disclosure.show(keys.value[at]!)
  void nextTick(() => focus.body(at))
}

function addNewRow() {
  if (atLimit.value) return
  addRow()
  openNewRow(rows.value.length - 1)
}

function duplicateRowAt(i: number) {
  if (atLimit.value) return
  duplicateRow(i)
  say(t('field.repeater.duplicated', { n: i + 1 }))
  openNewRow(i + 1)
}

function insertRowAt(at: number) {
  if (atLimit.value) return
  insertRow(at)
  say(t('field.repeater.inserted', { n: at + 1 }))
  openNewRow(at)
}
</script>

<template>
  <KestrelUiFieldset
    class="ui-repeater"
    :class="{ 'ui-repeater--readonly': viewOnly }"
    :id="id"
    :label="name"
    :hint="hint"
    :error="error"
    :warning="warning"
    :counter="counter"
    :required="!!field.required"
  >
    <template #default="f">
    <div v-if="collapsible" class="ui-repeater__all">
      <KestrelUiButton size="sm" variant="ghost" @click="disclosure.expandAll">{{ t('field.repeater.expand_all') }}</KestrelUiButton>
      <KestrelUiButton size="sm" variant="ghost" @click="disclosure.collapseAll">{{ t('field.repeater.collapse_all') }}</KestrelUiButton>
    </div>

    <div v-if="rows.length" ref="rowsEl" class="ui-repeater__rows" @dragleave="drag.leave">
      <template v-for="(row, i) in rows" :key="keys[i]">
        <RepeaterInsert v-if="!viewOnly" :at="i + 1" :full="atLimit" :disabled="disabled" @insert="insertRowAt(i)" />

        <div
          class="ui-repeater__row-wrap"
          :class="{ 'ui-repeater__row-wrap--over': drag.overIndex.value === i && drag.dragIndex.value !== i }"
          @dragenter="drag.enter(i)"
          @dragover.prevent="drag.enter(i)"
          @drop.prevent="drag.drop(i)"
          @dragend="drag.end"
        >
          <RepeaterRow
            :index="i"
            :total="rows.length"
            :heading="rowTitle(subFields, row)"
            :summary="rowSummary(subFields, row)"
            :locale="locale"
            :open="disclosure.isOpen(keys[i]!)"
            :error="!!rowErrors?.[i]"
            :note="!!scopeNotes[i]"
            :disabled="disabled"
            :duplicate-blocked="atLimit"
            :readonly="viewOnly"
            @toggle="disclosure.toggle(keys[i]!)"
            @reveal="disclosure.show(keys[i]!)"
            @dragstart="drag.start(i, $event)"
            @move="(dir) => moveRow(i, i + dir)"
            @end="(dir) => sayEnd(i, dir)"
            @duplicate="duplicateRowAt(i)"
            @remove="removeRowAt(i)"
          >
            <div class="ui-repeater__fields">
              <KestrelUiAlert v-if="rowAlert(i)" variant="error" class="ui-repeater__row-error">
                {{ rowAlert(i) }}
              </KestrelUiAlert>
              <RepeaterRowNote :note="scopeNotes[i]">
                <FieldLayout
                  :layout="subLayout"
                  :fields="renderedSubFields"
                  :values="readonly(row)"
                  :errors="rowScalarErrors(i)"
                  :row-errors="rowNestedErrors(i)"
                  :locale="locale"
                  :disabled="disabled"
                  @update="(key, value) => setCell(i, key, value)"
                />
              </RepeaterRowNote>
            </div>
          </RepeaterRow>
        </div>
      </template>

      <RepeaterInsert v-if="!viewOnly" :at="rows.length + 1" :full="atLimit" :disabled="disabled" @insert="insertRowAt(rows.length)" />
    </div>

    <p v-if="viewOnly && !rows.length" class="ui-repeater__none">{{ t('field.repeater.none') }}</p>
    <KestrelUiEmptyState v-else-if="!rows.length" class="ui-repeater__empty" icon="list" :title="t('field.repeater.empty')" />

    <KestrelUiButton
      v-if="!viewOnly"
      ref="addEl"
      size="sm"
      icon="plus"
      class="ui-repeater__add"
      :disabled="disabled"
      :aria-disabled="atLimit || undefined"
      :aria-invalid="limit.over ? undefined : f['aria-invalid']"
      :aria-describedby="f['aria-describedby']"
      @click="addNewRow"
    >{{ t('field.repeater.add') }}</KestrelUiButton>
    <span class="ui-repeater__live" aria-live="polite">{{ liveMessage }}</span>
    </template>
  </KestrelUiFieldset>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__none {
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-muted);
    }
    &.ui-fieldset {
      gap: var(--k-space-8);
    }

    &--readonly > .ui-repeater__rows {
      gap: var(--k-space-4);
    }

    &__rows {
      display: flex;
      flex-direction: column;
    }

    &__all {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--k-space-4);
    }

    &__fields {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      min-inline-size: 0;
    }

    &__empty {
      flex-basis: 100%;
      padding-block: var(--k-space-16);
    }

    &__add {
      align-self: stretch;
    }

    &[data-invalid='true'] > .ui-repeater__empty.ui-empty {
      @include mixins.invalid-frame($shadow: false);
    }
    &__add[aria-invalid='true'] {
      @include mixins.invalid-frame($shadow: false, $focus: true);
    }

    &__live {
      @include mixins.sr-only;
    }
  }
}
</style>
