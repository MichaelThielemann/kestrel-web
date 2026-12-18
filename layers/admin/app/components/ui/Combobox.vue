<script setup lang="ts">
import { computed, ref, watch, nextTick, useId } from 'vue'
import UiBadge from './Badge.vue'
import UiIcon from './Icon.vue'
import {
  ComboboxRoot, ComboboxAnchor, ComboboxInput, ComboboxTrigger, ComboboxCancel,
  ComboboxPortal, ComboboxContent, ComboboxViewport, ComboboxItem, ComboboxItemIndicator,
} from 'reka-ui'
import type { FieldOption } from '../../utils/field-component'
import { reorder } from '../../utils/reorder'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useDragReorder } from '#kestrel-admin/composables/useDragReorder'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    options: FieldOption[]
    selected: FieldOption[]
    multiple?: boolean
    loading?: boolean
    loadFailed?: boolean
    placeholder?: string
    disabled?: boolean
    inputId?: string
    invalid?: boolean
    describedby?: string
    required?: boolean
  }>(),
  { multiple: false, loading: false, loadFailed: false, disabled: false, invalid: false, required: false },
)

const model = defineModel<string | string[] | null>()
const emit = defineEmits<{ search: [term: string] }>()

const query = ref('')
const { target: portalTarget } = useAdminPortal()

const rootModel = computed<string | string[] | undefined>({
  get: () => (props.multiple
    ? (Array.isArray(model.value) ? model.value : [])
    : (typeof model.value === 'string' ? model.value : undefined)),
  set: (v) => { model.value = props.multiple ? ((v) ?? []) : (typeof v === 'string' ? v : null) },
})

function labelFor(id: string): string {
  return props.selected.find((s) => s.value === id)?.label
    ?? props.options.find((o) => o.value === id)?.label
    ?? id
}
const displayValue = (id: unknown) => (typeof id === 'string' ? labelFor(id) : '')

const currentLabel = computed(() => (!props.multiple && typeof model.value === 'string' ? labelFor(model.value) : null))

const hintId = useId()
const loadErrorId = useId()
const searching = ref(false)
const currentPlaceholder = computed(() => !props.multiple && !searching.value && typeof model.value === 'string'
  && props.selected.find((s) => s.value === model.value)?.placeholder === true)
const currentHint = computed(() => {
  if (props.multiple || searching.value || typeof model.value !== 'string') return undefined
  const id = model.value
  return (props.selected.find((s) => s.value === id) ?? props.options.find((o) => o.value === id))?.hint
})
const inputDescribedby = computed(() => [props.describedby, currentHint.value ? hintId : undefined, props.loadFailed ? loadErrorId : undefined].filter(Boolean).join(' ') || undefined)

watch(currentLabel, (lbl) => {
  searching.value = false
  if (lbl != null) query.value = lbl
})

function onInput(term: string) {
  query.value = term
  searching.value = term !== currentLabel.value
  if (!searching.value) return
  emit('search', term)
}

function onFocus() {
  if (!query.value.trim()) emit('search', '')
}
function focusInput() {
  const el = input.value?.$el
  if (el instanceof HTMLElement) el.focus()
}
function removeChip(id: string) {
  if (Array.isArray(model.value)) model.value = model.value.filter((v) => v !== id)
}

const { t } = useT()

const chips = ref<HTMLElement | null>(null)
const input = ref<{ $el?: unknown } | null>(null)
const liveMessage = ref('')

watch(() => props.loadFailed, (failed) => {
  if (failed) liveMessage.value = t('combobox.load_failed')
}, { immediate: true })

function announceMove(label: string, to: number) {
  liveMessage.value = t('combobox.moved', { label, pos: to + 1, total: props.selected.length })
}

const { dragIndex, overIndex, onDragStart, onDragEnter, onDragLeave, onDrop, onDragEnd } = useDragReorder({
  disabled: () => props.disabled || !Array.isArray(model.value),
  commit: (from, to) => {
    if (!Array.isArray(model.value)) return
    const label = props.selected[from]?.label ?? ''
    model.value = reorder(model.value, from, to)
    void nextTick(() => announceMove(label, to))
  },
})

function moveChip(from: number, to: number) {
  if (props.disabled || !Array.isArray(model.value) || to < 0 || to >= model.value.length) return
  const dir = to < from ? 'earlier' : 'later'
  const label = props.selected[from]?.label ?? ''
  model.value = reorder(model.value, from, to)

  void nextTick(() => {
    announceMove(label, to)
    const chipChild = chips.value?.children[to]
    const chip = chipChild instanceof HTMLElement ? chipChild : undefined
    if (!chip) return
    const moveBtns = chip.querySelectorAll<HTMLButtonElement>('.ui-combobox__chip-move')
    const dirBtn = dir === 'earlier' ? moveBtns[0] : moveBtns[1]
    ;(dirBtn && !dirBtn.disabled ? dirBtn : chip.querySelector<HTMLButtonElement>('.ui-combobox__chip-remove'))?.focus()
  })
}
</script>

<template>
  <ComboboxRoot
    v-model="rootModel"
    :multiple="multiple"
    :disabled="disabled"
    ignore-filter
    reset-model-value-on-clear
    :open-on-click="true"
    :open-on-focus="true"
    class="ui-combobox"
  >
    <ComboboxAnchor class="ui-combobox__anchor" :data-multiple="multiple || undefined" :aria-invalid="invalid || undefined">
      <ul v-if="multiple && selected.length" ref="chips" class="ui-combobox__chips" role="list" @dragleave="onDragLeave">
        <li
          v-for="(s, i) in selected"
          :key="s.value"
          class="ui-combobox__chip"
          :class="{ 'ui-combobox__chip--over': overIndex === i && dragIndex !== i }"
          :draggable="!disabled"
          @dragstart="onDragStart(i, $event)"
          @dragenter="onDragEnter(i)"
          @dragover.prevent="onDragEnter(i)"
          @drop.prevent="onDrop(i)"
          @dragend="onDragEnd"
        >
          <button
            type="button"
            draggable="false"
            class="ui-combobox__chip-move"
            :aria-label="t('combobox.move_earlier', { label: s.label })"
            :disabled="disabled || i === 0"
            @click="moveChip(i, i - 1)"
          ><UiIcon name="chevron-left" :size="14" /></button>
          <span :class="{ 'ui-combobox__placeholder': s.placeholder }">{{ s.label }}</span>
          <UiBadge v-if="s.hint">{{ s.hint }}</UiBadge>
          <button
            type="button"
            draggable="false"
            class="ui-combobox__chip-move"
            :aria-label="t('combobox.move_later', { label: s.label })"
            :disabled="disabled || i === selected.length - 1"
            @click="moveChip(i, i + 1)"
          ><UiIcon name="chevron-right" :size="14" /></button>
          <button
            type="button"
            draggable="false"
            class="ui-combobox__chip-remove"
            :aria-label="t('combobox.remove', { label: s.label })"
            :disabled="disabled"
            @click="removeChip(s.value)"
          ><UiIcon name="x" :size="14" /></button>
        </li>
      </ul>
      <ComboboxInput
        :id="inputId"
        ref="input"
        class="ui-combobox__input"
        :class="{ 'ui-combobox__input--placeholder': currentPlaceholder }"
        :model-value="query"
        :placeholder="placeholder"
        :display-value="multiple ? undefined : displayValue"
        :disabled="disabled"
        :aria-invalid="invalid || undefined"
        :aria-describedby="inputDescribedby"
        :required="required || undefined"
        @update:model-value="onInput"
        @focus="onFocus"
      />
      <UiBadge v-if="currentHint" :id="hintId" class="ui-combobox__hint" @click="focusInput">{{ currentHint }}</UiBadge>
      <ComboboxCancel v-if="!multiple" class="ui-combobox__icon" :aria-label="t('combobox.clear')"><UiIcon name="x" :size="14" /></ComboboxCancel>
      <slot name="suffix" />
      <ComboboxTrigger class="ui-combobox__icon" :aria-label="t('combobox.toggle_options')"><UiIcon name="chevron-down" :size="14" /></ComboboxTrigger>
    </ComboboxAnchor>

    <ComboboxPortal :to="portalTarget">
      <ComboboxContent class="ui-combobox__content" position="popper" :side-offset="4" :collision-padding="8">
        <ComboboxViewport class="ui-combobox__viewport">
          <p v-if="loading" class="ui-combobox__note">{{ t('combobox.loading') }}</p>
          <p v-else-if="loadFailed" class="ui-combobox__note ui-combobox__note--error">{{ t('combobox.load_failed') }}</p>
          <p v-else-if="!options.length" class="ui-combobox__note">{{ t('combobox.no_results') }}</p>
          <ComboboxItem
            v-for="o in options"
            :key="o.value"
            :value="o.value"
            class="ui-combobox__item"
            :aria-label="o.hint ? `${o.label}, ${o.hint}` : undefined"
          >
            <span class="ui-combobox__option">
              <span>{{ o.label }}</span>
              <UiBadge v-if="o.hint">{{ o.hint }}</UiBadge>
            </span>
            <ComboboxItemIndicator class="ui-combobox__check"><UiIcon name="check" :size="14" /></ComboboxItemIndicator>
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxPortal>

    <p v-if="loadFailed" :id="loadErrorId" class="ui-combobox__error">{{ t('combobox.load_failed') }}</p>
    <span class="ui-combobox__live" aria-live="polite">{{ liveMessage }}</span>
  </ComboboxRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-combobox {
    &__anchor {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 0;
      min-height: var(--k-h-control);
      padding-block: var(--k-space-6);
      padding-inline: var(--k-space-10) var(--k-space-4);
      border: 1px solid var(--k-border-strong);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);

      &:focus-within { outline: var(--k-focus-width) solid var(--k-focus-ring); outline-offset: calc(-1 * var(--k-focus-width)); }
      &[aria-invalid='true'] { border-color: var(--k-danger); }

      &[data-multiple] { flex-wrap: wrap; gap: var(--k-space-6); }
    }
    &__chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-4);
      list-style: none;
      margin: 0;
      padding: 0;
    }
    &__chip {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
      padding: 0 var(--k-space-4) 0 var(--k-space-6);
      background: var(--k-bg-canvas);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-sm);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__chip-remove {
      @include mixins.focus-ring;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 1.5rem;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: 1;
    }
    &__chip-move {
      @include mixins.focus-ring;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 1.5rem;
      border: 0;
      background: transparent;
      cursor: pointer;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: 1;

      opacity: 0;
      max-width: 0;
      padding: 0;
      overflow: hidden;

      transition: max-width 0.1s, padding 0.1s;

      &:disabled { cursor: default; }
    }
    &__live { @include mixins.sr-only; }
    &__chip {
      &:hover,
      &:focus-within {
        .ui-combobox__chip-move:not(:disabled) {
          opacity: 1;
          max-width: 1.5rem;
          padding: 0 var(--k-space-4);
        }
      }
    }
    @media (hover: none) {
      &__chip-move:not(:disabled) {
        opacity: 1;
        max-width: 1.5rem;
        padding: 0 var(--k-space-4);
      }
    }
    &__chip--over {
      outline: 2px solid var(--k-accent);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
    &__input {
      flex: 1;
      min-width: 6rem;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      padding: 0;
      text-overflow: ellipsis;
    }
    &__anchor:not([data-multiple]) .ui-combobox__input { min-inline-size: 4rem; }
    &__icon {
      @include mixins.control-icon;
      min-block-size: var(--k-h-target-min);
      min-inline-size: var(--k-h-target-min);
    }
    &__content {
      z-index: calc(var(--k-z-dropdown) + 1);
      width: var(--reka-combobox-trigger-width);
      max-height: 16rem;
      overflow: hidden;
      background: var(--k-bg-surface);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-md);
      box-shadow: var(--k-shadow-popover);
    }
    &__viewport {
      max-height: 16rem;
      overflow-y: auto;
      padding: var(--k-space-4);
    }
    &__placeholder,
    &__input--placeholder {
      color: var(--k-text-secondary);
    }
    &__error {
      margin-top: var(--k-space-4);
      color: var(--k-danger-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__note {
      padding: var(--k-space-6) var(--k-space-8);
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      &--error { color: var(--k-danger-text); }
    }
    &__item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-6);
      padding: var(--k-space-6) var(--k-space-8);
      border-radius: var(--k-radius-sm);
      cursor: pointer;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      &[data-highlighted] { background: var(--k-bg-subtle); outline: none; }
      &[data-state='checked'] { font-weight: var(--k-weight-medium); }
    }
    &__option {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-4) var(--k-space-6);
      min-inline-size: 0;
      overflow-wrap: break-word;
    }
    &__anchor .ui-combobox__hint {
      display: block;
      flex-shrink: 1;
      min-inline-size: 0;
      margin-inline: var(--k-space-6) var(--k-space-4);
      overflow: hidden;
      line-height: 1.25rem;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    &__check { color: var(--k-accent); }
  }
}
</style>
