<script setup lang="ts">
import { computed, inject, onBeforeUnmount, provide, readonly, ref, nextTick, useId, watch } from 'vue'
import FieldLayout from './Layout.vue'
import UiInsertDivider from '../ui/InsertDivider.vue'
import RepeaterRow from './RepeaterRow.vue'
import RepeaterRowNote from './RepeaterRowNote.vue'
import { useMediaNames } from '../../composables/useMediaNames'
import { useRepeater, type RowsReplaced } from '../../composables/useRepeater'
import { useRepeaterFocus } from '../../composables/useRepeaterFocus'
import { useRowDisclosure } from '../../composables/useRowDisclosure'
import { useRowRemoval } from '../../composables/useRowRemoval'
import { useRowReorder } from '../../composables/useRowReorder'
import { editorFormContextKey, fieldPlaceKey, fieldScopeKey } from '../../utils/editor-form-context'
import { copyRowMemory, rowMemoryKey, rowPathKey, rowsReplacedKey } from '../../utils/row-memory'
import { rowHeading, rowSummary } from '../../utils/row-title'
import { rowNotesKey } from '../../utils/row-notes'
import { quietRowText, quietText, rowGapText } from '../../utils/row-gaps'
import { strayLabel } from '../../utils/stray-note'
import type { StrayValue } from '../../utils/stray-values'
import { useHintRemoval } from '../../composables/useHintRemoval'
import { useStrayLookup } from '../../composables/useStrayLookup'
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
const scope = inject(fieldScopeKey, null) ?? props.fieldKey
if (scope) provide(fieldScopeKey, scope)
const path = `${inject(rowPathKey, null) ?? scope ?? ''}/${props.fieldKey ?? props.name}`
const memory = inject(rowMemoryKey, null)
const saved = memory?.get(path)
const form = inject(editorFormContextKey, null)
const {
  rows,
  keys,
  nextKey,
  atStart,
  addRow,
  removeRow,
  restoreRow,
  move,
  setCell,
  insertRow,
  duplicateRow,
  onReplaced,
} = useRepeater(model, subFields, saved, form?.ownStep, () => memory?.get(path))
const { t, lang } = useT()
const viewOnly = useViewOnly()
const hintId = `${useId()}-repeater-hint`

const max = computed(() => entryLimits(props.field).max)
const limit = computed(() => limitState(rows.value.length, max.value))
const atLimit = computed(() => limit.value.full || limit.value.over)
const counter = computed(() => {
  if (viewOnly.value) return undefined
  if (max.value !== undefined)
    return t(`field.repeater.count_of_${pluralRule(lang.value, max.value)}`, { n: rows.value.length, max: max.value })
  return rows.value.length
    ? t(`field.repeater.count_${pluralRule(lang.value, rows.value.length)}`, { n: rows.value.length })
    : undefined
})
const limitNote = computed(() => {
  if (viewOnly.value || max.value === undefined) return undefined
  return limit.value.full
    ? t(`field.repeater.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value })
    : undefined
})

const { rowAlert, rowScalarErrors, rowNestedErrors } = useRepeaterRowErrors(() => props.rowErrors)
const gaps = useRepeaterRowErrors(() => props.rowGaps)
const rowScalarGaps = (i: number) =>
  Object.fromEntries(Object.entries(gaps.rowScalarErrors(i)).map(([name, message]) => [name, quietText(t, message)]))

const { rowsEl, ...focus } = useRepeaterFocus(keys)
const addEl = ref<{ focus: () => void } | null>(null)
const liveMessage = ref('')

const disclosure = useRowDisclosure(keys, {
  rowErrors: () => props.rowErrors,
  restores: () => form?.restores?.value,
  restored: (i) => void nextTick(() => focus.reveal(i)),
  remembered: saved?.open,
})
const around = inject(rowsReplacedKey, null)
const replacements = ref(0)
const replaced = computed(() => `${around?.value ?? ''}.${replacements.value}`)
provide(rowsReplacedKey, replaced)
const removal = useRowRemoval({
  keys: () => keys.value,
  stale: () => `${props.locale}|${form?.restores?.value ?? 0}|${replaced.value}`,
  full: () => atLimit.value,
})
const copiedFrom = new Map(saved?.copies)
function holdFocus() {
  const held = focus.held()
  if (!held) return
  void nextTick(() => {
    if (held.el.isConnected) return held.el.focus()
    const origin = copiedFrom.get(held.key)
    focusHead(origin !== undefined && keys.value.includes(origin) ? keys.value.indexOf(origin) : held.at)
  })
}
onReplaced((change) => {
  holdFocus()
  replacements.value++
  disclosure.replaced(change)
  remember(change.known ? undefined : change)
})
function remember(change?: Pick<RowsReplaced, 'added' | 'changed'>) {
  const known = memory?.get(path)
  const guessed = [...new Set([...(known?.guessed ?? []), ...(change?.changed ?? [])])]
  const brought = [...(known?.brought ?? []), ...(change?.added ?? [])]
  memory?.set(path, {
    stored: { rows: rows.value, keys: keys.value },
    ...known,
    rows: rows.value,
    keys: keys.value,
    guessed,
    brought,
    copies: copiedFrom,
    next: nextKey(),
    open: disclosure.openKeys(),
  })
}
remember(atStart)
watch([rows, keys], () => remember())
onBeforeUnmount(() => remember())
const collapsible = computed(() => rows.value.length > 3)
const headers = computed(() =>
  rows.value.map((row) => ({
    lead: rowHeading(subFields.value, row, lang.value),
    summary: rowSummary(subFields.value, row),
  })),
)
const { names: fileNames } = useMediaNames(() =>
  [
    ...new Set(
      headers.value
        .flatMap(({ lead, summary }) => [lead, summary])
        .flatMap((part) => (part?.kind === 'media' ? part.ids : [])),
    ),
  ].sort(),
)

function say(msg: string) {
  liveMessage.value = msg === liveMessage.value ? `${msg}\u200B` : msg
}
const rowNotes = inject(rowNotesKey, null)
const scopeNotes = computed(() => (scope ? rowNotes?.value[scope] : undefined) ?? {})
useRowNoteAnnouncer(() => scopeNotes.value, say)

const lookup = useStrayLookup()
const place = computed(() => lookup.placeOf(props.fieldKey ?? props.name))
provide(fieldPlaceKey, () => place.value)
const strays = computed(() => rows.value.map((_, i) => lookup.straysAt([...place.value, i])))
const removeHinted = useHintRemoval(say)
function removeStray(i: number, stray: StrayValue) {
  removeHinted(
    strayLabel(t, stray),
    () => lookup.remove(stray),
    () => focus.toggle(i),
  )
}

function announceMoved(to: number) {
  say(t('field.repeater.moved', { n: to + 1, total: rows.value.length, row: focus.naming(to).name }))
}

function addButton(f: { class?: string; 'aria-invalid'?: 'true'; 'aria-describedby'?: string }) {
  return {
    icon: 'plus' as const,
    class: ['ui-repeater__add', atLimit.value ? undefined : f.class],
    disabled: props.disabled,
    'aria-disabled': atLimit.value || undefined,
    'aria-invalid': limit.value.over ? undefined : f['aria-invalid'],
    'aria-describedby': f['aria-describedby'],
  }
}

function focusControl(key: number, control: 'grip' | 'up' | 'down') {
  void nextTick(() => focus.control(keys.value.indexOf(key), control))
}

const order = useRowReorder({
  keys,
  list: rowsEl,
  disabled: () => !!props.disabled || viewOnly.value,
  say: (message, key, at) =>
    say(
      t(`sortList.${message}`, {
        label: focus.naming(keys.value.indexOf(key)).name,
        pos: at + 1,
        total: rows.value.length,
      }),
    ),
  move,
  dragged: (from, to) => {
    move(from, to)
    void nextTick(() => announceMoved(to))
  },
  focusGrip: (key) => focusControl(key, 'grip'),
})

function moveRow(from: number, to: number) {
  const key = keys.value[from]!
  move(from, to)
  void nextTick(() => {
    announceMoved(to)
    focus.control(keys.value.indexOf(key), to < from ? 'up' : 'down')
  })
}

function sayEnd(i: number, dir: -1 | 1) {
  say(t(dir < 0 ? 'field.repeater.first_row' : 'field.repeater.last_row', { n: i + 1, row: focus.naming(i).name }))
}

function focusHead(i: number) {
  const next = rows.value.length > 0 ? focus.toggle(Math.min(i, rows.value.length - 1)) : undefined
  if (next) next.focus()
  else addEl.value?.focus()
}

function removeRowAt(i: number) {
  const row = rows.value[i]!
  const key = keys.value[i]!
  const { title } = focus.naming(i)
  const message = (remaining: number) =>
    title
      ? t('field.repeater.removed_named', { n: i + 1, title })
      : t('field.repeater.removed', { n: i + 1, remaining })
  removal.offer(
    i,
    message,
    () => removeRow(i),
    (at) => {
      restoreRow(at, row, key)
      disclosure.show(key)
      void nextTick(() => focusHead(keys.value.indexOf(key)))
    },
  )
  void nextTick(() => focusHead(i))
}

function openNewRow(at: number, then: (at: number) => void = focus.body) {
  disclosure.show(keys.value[at]!)
  void nextTick(() => then(at))
}

function addNewRow() {
  if (atLimit.value) return
  addRow()
  openNewRow(rows.value.length - 1)
}

function duplicateRowAt(i: number) {
  if (atLimit.value) return
  const { name } = focus.naming(i)
  duplicateRow(i)
  copiedFrom.set(keys.value[i + 1]!, keys.value[i]!)
  if (memory) copyRowMemory(memory, `${path}#${keys.value[i]}`, `${path}#${keys.value[i + 1]}`)
  say(t('field.repeater.duplicated', { n: i + 1, row: name }))
  openNewRow(i + 1, focusHead)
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
    :warning="gap"
    :note="limitNote"
    :counter="counter"
    :counter-warning="limit.over"
    :required="!!field.required"
  >
    <template #default="f">
      <div v-if="rows.length" class="ui-repeater__list">
        <div v-if="collapsible" class="ui-repeater__all">
          <KestrelUiButton size="sm" variant="ghost" @click="disclosure.expandAll">{{
            t('field.repeater.expand_all')
          }}</KestrelUiButton>
          <KestrelUiButton size="sm" variant="ghost" @click="disclosure.collapseAll">{{
            t('field.repeater.collapse_all')
          }}</KestrelUiButton>
        </div>

        <p v-if="rows.length > 1 && !viewOnly" :id="hintId" class="ui-repeater__hint">{{ t('sortList.keyHint') }}</p>
        <div ref="rowsEl" class="ui-repeater__rows">
          <div
            v-for="(i, position) in order.shown.value"
            :key="keys[i]"
            class="ui-repeater__row-wrap"
            :data-key="keys[i]"
          >
            <UiInsertDivider
              v-if="!viewOnly"
              :label="t('field.repeater.insert_label', { n: position + 1 })"
              :idle="atLimit"
              :still="order.drag.dragIndex.value !== null"
              :disabled="disabled"
              @insert="insertRowAt(i)"
            />
            <RepeaterRow
              :path="`${path}#${keys[i]}`"
              :index="i"
              :position="position"
              :total="rows.length"
              :lead="headers[i]!.lead"
              :summary="headers[i]!.summary"
              :file-names="fileNames"
              :locale="locale"
              :open="disclosure.isOpen(keys[i]!)"
              :hint-id="hintId"
              :error="!!rowErrors?.[i]"
              :problem="rowGapText(rowErrors?.[i], subFields, t, lang)"
              :gap-text="quietRowText(rowGaps?.[i], subFields, t, lang) || undefined"
              :notes="scopeNotes[i]"
              :disabled="disabled"
              :duplicate-blocked="atLimit"
              :readonly="viewOnly"
              :lifted="order.lift.liftedKey.value === keys[i]"
              :dragging="order.drag.dragIndex.value === i"
              :drop-before="order.drag.showsGap(i)"
              :drop-after="i === rows.length - 1 && order.drag.showsGap(rows.length)"
              :style="
                order.drag.dragIndex.value === i
                  ? { transform: `translateY(${order.drag.dragOffset.value}px)` }
                  : undefined
              "
              @toggle="disclosure.toggle(keys[i]!)"
              @reveal="disclosure.show(keys[i]!)"
              @grip-keydown="order.lift.onGripKeydown(keys[i]!, $event)"
              @grip-blur="order.lift.onGripBlur"
              @pointerdown="order.drag.onHandleDown(i, $event)"
              @pointermove="order.drag.onHandleMove"
              @pointerup="order.drag.onHandleUp"
              @pointercancel="order.drag.onHandleCancel"
              @move="(dir) => moveRow(i, i + dir)"
              @end="(dir) => sayEnd(i, dir)"
              @duplicate="duplicateRowAt(i)"
              @remove="removeRowAt(i)"
            >
              <div class="ui-repeater__fields">
                <KestrelUiAlert v-if="rowAlert(i)" variant="error" class="ui-repeater__row-error">
                  {{ rowAlert(i) }}
                </KestrelUiAlert>
                <KestrelStrayValues
                  v-if="strays[i]?.length"
                  :parts="strays[i]"
                  :disabled="disabled"
                  @remove="(stray) => removeStray(i, stray)"
                />
                <RepeaterRowNote :notes="scopeNotes[i]">
                  <FieldLayout
                    :layout="subLayout"
                    :fields="renderedSubFields"
                    :values="readonly(rows[i]!)"
                    :errors="rowScalarErrors(i)"
                    :gaps="rowScalarGaps(i)"
                    :row-gaps="gaps.rowNestedErrors(i)"
                    :row-errors="rowNestedErrors(i)"
                    :locale="locale"
                    :disabled="disabled"
                    @update="(key, value) => setCell(i, key, value)"
                  />
                </RepeaterRowNote>
              </div>
            </RepeaterRow>
          </div>
        </div>
      </div>

      <KestrelUiEmptyText v-if="viewOnly && !rows.length" class="ui-repeater__none">{{
        t('field.repeater.none')
      }}</KestrelUiEmptyText>
      <KestrelUiEmptyState
        v-else-if="!rows.length"
        class="ui-repeater__empty"
        :class="f.class"
        :title="t('field.repeater.empty')"
      >
        <template #action
          ><KestrelUiButton ref="addEl" v-bind="addButton(f)" @click="addNewRow">{{
            t('field.repeater.add')
          }}</KestrelUiButton></template
        >
      </KestrelUiEmptyState>
      <KestrelUiButton v-else-if="!viewOnly" ref="addEl" v-bind="addButton(f)" @click="addNewRow">{{
        t('field.repeater.add')
      }}</KestrelUiButton>
      <span class="ui-repeater__live" aria-live="polite">{{ liveMessage }}</span>
    </template>
  </KestrelUiFieldset>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__list {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      min-inline-size: 0;
      container: sort-list / inline-size;
    }

    &:not(.ui-repeater--readonly) > .ui-repeater__list > .ui-repeater__rows {
      margin-block-start: calc(var(--k-space-4) * -1);
    }
    &--readonly > .ui-repeater__list > .ui-repeater__rows {
      gap: var(--k-space-4);
    }

    &__rows {
      display: flex;
      flex-direction: column;
      overflow-anchor: none;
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

    &__add {
      align-self: stretch;
    }

    &[data-invalid='true'] > .ui-repeater__empty.ui-empty {
      @include mixins.invalid-frame($shadow: false);
    }
    > .ui-repeater__add[aria-invalid='true'] {
      @include mixins.invalid-frame($focus: true);
    }
    > .ui-repeater__add.is-warning {
      @include mixins.warning-frame;
    }
    &__empty.ui-empty.is-warning {
      @include mixins.warning-frame($shadow: false);
    }

    &__live,
    &__hint {
      @include mixins.sr-only;
    }
  }
}
</style>
