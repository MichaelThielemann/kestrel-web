<script setup lang="ts">
import { computed, inject, provide, readonly, ref, nextTick } from 'vue'
import UiIcon from '../ui/Icon.vue'
import FieldLayout from './Layout.vue'
import RepeaterRow from './RepeaterRow.vue'
import RepeaterRowNote from './RepeaterRowNote.vue'
import { useRepeater } from '../../composables/useRepeater'
import { fieldScopeKey } from '../../utils/editor-form-context'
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
const { rows, keys, addRow, removeRow, move, setCell, insertRow, duplicateRow } = useRepeater(model, subFields)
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

const rowsEl = ref<HTMLElement | null>(null)
const addEl = ref<{ focus: () => void } | null>(null)
const dragIndex = ref<number | null>(null)
const overIndex = ref<number | null>(null)
const liveMessage = ref('')

function say(msg: string) {
  liveMessage.value = msg === liveMessage.value ? `${msg}\u200B` : msg
}
const rowNotes = inject(rowNotesKey, null)
const scopeNotes = computed(() => (scope ? rowNotes?.value[scope] : undefined) ?? {})
useRowNoteAnnouncer(() => scopeNotes.value, say)
function announce(to: number) {
  say(t('field.repeater.moved', { n: to + 1, total: rows.value.length }))
}

function onDragStart(i: number, event: DragEvent) {
  if (props.disabled) return
  dragIndex.value = i
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(i))
  }
}

function onDragEnter(i: number) {
  if (dragIndex.value !== null) overIndex.value = i
}

function onDragLeave(event: DragEvent) {
  const related = event.relatedTarget instanceof Node ? event.relatedTarget : null
  if (event.currentTarget instanceof Element && !event.currentTarget.contains(related)) {
    overIndex.value = null
  }
}

function onDrop(i: number) {
  if (props.disabled || dragIndex.value === null) return
  if (dragIndex.value !== i) {
    move(dragIndex.value, i)
    void nextTick(() => announce(i))
  }
  dragIndex.value = null
  overIndex.value = null
}

function onDragEnd() {
  dragIndex.value = null
  overIndex.value = null
}

function moveRow(from: number, to: number) {
  move(from, to)
  void nextTick(() => {
    announce(to)
    const row = rowsEl.value?.querySelectorAll<HTMLElement>(':scope > .ui-repeater__row-wrap > .ui-repeater__row')[to]
    if (!row) return
    const dir = to < from ? 'up' : 'down'
    const btns = row.querySelectorAll<HTMLButtonElement>(':scope > .ui-repeater__actions > .ui-repeater__move')
    const dirBtn = dir === 'up' ? btns[0] : btns[1]
    ;(dirBtn && !dirBtn.disabled ? dirBtn : row.querySelector<HTMLButtonElement>(':scope > .ui-repeater__actions > .ui-repeater__remove'))?.focus()
  })
}

function removeRowAt(i: number) {
  removeRow(i)
  say(t('field.repeater.removed', { n: i + 1, remaining: rows.value.length }))
  void nextTick(() => {
    const idx = Math.min(i, rows.value.length - 1)
    const row = idx >= 0
      ? rowsEl.value?.querySelectorAll<HTMLElement>(':scope > .ui-repeater__row-wrap > .ui-repeater__row')[idx]
      : undefined
    const next = row?.querySelector<HTMLButtonElement>(':scope > .ui-repeater__actions > .ui-repeater__remove')
    if (next) next.focus()
    else addEl.value?.focus()
  })
}

function duplicateRowAt(i: number) {
  if (atLimit.value) return
  duplicateRow(i)
  say(t('field.repeater.duplicated', { n: i + 1 }))
  void nextTick(() => {
    const row = rowsEl.value?.querySelectorAll<HTMLElement>(':scope > .ui-repeater__row-wrap > .ui-repeater__row')[i + 1]
    row?.querySelector<HTMLElement>('input, button:not([disabled]), [tabindex]:not([tabindex="-1"])')?.focus()
  })
}

function insertRowAt(at: number) {
  if (atLimit.value) return
  insertRow(at)
  say(t('field.repeater.inserted', { n: at + 1 }))
  void nextTick(() => {
    const row = rowsEl.value?.querySelectorAll<HTMLElement>(':scope > .ui-repeater__row-wrap > .ui-repeater__row')[at]
    row?.querySelector<HTMLElement>('input, button:not([disabled]), [tabindex]:not([tabindex="-1"])')?.focus()
  })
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
    <div v-if="rows.length" ref="rowsEl" class="ui-repeater__rows" @dragleave="onDragLeave">
      <template v-for="(row, i) in rows" :key="keys[i]">
        <div v-if="!viewOnly" class="ui-repeater__insert-zone" :class="{ 'ui-repeater__insert-zone--idle': atLimit }">
          <KestrelUiButton
            v-if="!atLimit"
            variant="icon"
            class="ui-repeater__insert"
            :aria-label="t('field.repeater.insert_label', { n: i + 1 })"
            :disabled="disabled"
            @click="insertRowAt(i)"
          >
            <UiIcon name="plus" :size="16" />
          </KestrelUiButton>
        </div>

        <div
          class="ui-repeater__row-wrap"
          :class="{ 'ui-repeater__row-wrap--over': overIndex === i && dragIndex !== i }"
          @dragenter="onDragEnter(i)"
          @dragover.prevent="onDragEnter(i)"
          @drop.prevent="onDrop(i)"
          @dragend="onDragEnd"
        >
          <RepeaterRow
            :index="i"
            :total="rows.length"
            :disabled="disabled"
            :duplicate-blocked="atLimit"
            :readonly="viewOnly"
            @dragstart="onDragStart(i, $event)"
            @move="(dir) => moveRow(i, i + dir)"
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

      <div v-if="!viewOnly" class="ui-repeater__insert-zone" :class="{ 'ui-repeater__insert-zone--idle': atLimit }">
        <KestrelUiButton
          v-if="!atLimit"
          variant="icon"
          class="ui-repeater__insert"
          :aria-label="t('field.repeater.insert_label', { n: rows.length + 1 })"
          :disabled="disabled"
          @click="insertRowAt(rows.length)"
        >
          <UiIcon name="plus" :size="16" />
        </KestrelUiButton>
      </div>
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
      @click="addRow"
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
      gap: var(--k-space-24);
    }

    &__rows {
      display: flex;
      flex-direction: column;
    }

    &__insert-zone {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 1.5rem;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        top: 50%;
        transform: translateY(-50%);
        height: 1px;
        background: var(--k-border);
        opacity: 0;
        transition: opacity 0.1s;
      }

      &:hover {
        &::before { opacity: 1; }
        .ui-repeater__insert { opacity: 1; }
      }

      &:focus-within {
        &::before { opacity: 1; }
        .ui-repeater__insert { opacity: 1; transition: none; }
      }

      &--idle::before { display: none; }
    }

    &__insert {
      @include mixins.focus-ring;
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1.75rem;
      height: 1.75rem;
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-surface);
      cursor: pointer;
      color: var(--k-text-secondary);
      opacity: 0;
      transition: opacity 0.1s;

      &:hover:not(:disabled) {
        background: var(--k-bg-canvas);
        color: var(--k-text);
      }

      &:disabled { cursor: default; }
    }

    @media (hover: none) {
      &__insert-zone::before { opacity: 1; }
      &__insert { opacity: 1; }
    }
    &__fields {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      min-inline-size: 0;
    }

    &__empty {
      flex-basis: 100%;
      padding-block: var(--k-space-16);
    }

    &__add {
      align-self: flex-start;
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

    @media (prefers-reduced-motion: reduce) {
      &__insert,
      &__insert-zone::before { transition: none; }
    }
  }
}
</style>
