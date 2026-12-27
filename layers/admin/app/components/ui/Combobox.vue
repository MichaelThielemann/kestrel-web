<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import { computed, ref, watch, nextTick, useId } from 'vue'
import UiBadge from './Badge.vue'
import UiButton from './Button.vue'
import UiIcon from './Icon.vue'
import UiBreakableText from './BreakableText.vue'
import ComboboxList from './ComboboxList.vue'
import { PopoverRoot, PopoverAnchor, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import type { FieldOption } from '../../utils/field-component'
import type { DisplayText } from '../../utils/display-text'
import { reorder } from '../../utils/reorder'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { noticeIcon } from '../../utils/notice-icon'
import { useDragReorder } from '#kestrel-admin/composables/useDragReorder'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    options: FieldOption[]
    selected: FieldOption[]
    multiple?: boolean
    loading?: boolean
    loadFailed?: boolean
    loadError?: DisplayText | null
    placeholder?: string
    disabled?: boolean
    inputId?: string
    ariaLabel?: string
    invalid?: boolean
    warning?: boolean
    describedby?: string
    required?: boolean
    clearable?: boolean
    contentClass?: string
    breakNames?: boolean
    textLang?: string
    limit?: string
  }>(),
  {
    multiple: false,
    loading: false,
    loadFailed: false,
    disabled: false,
    invalid: false,
    warning: false,
    required: false,
    clearable: true,
    breakNames: false,
  },
)

const model = defineModel<string | string[] | null>()
const emit = defineEmits<{ search: [term: string]; retry: [] }>()

const { t } = useT()
const viewOnly = useViewOnly()
const { target: portalTarget } = useAdminPortal()

const open = ref(false)
const query = ref('')
const list = ref<{ focus: () => void } | null>(null)

const chosen = computed<string[]>(() =>
  Array.isArray(model.value) ? model.value : typeof model.value === 'string' ? [model.value] : [],
)
const current = computed(() =>
  !props.multiple && typeof model.value === 'string'
    ? (props.selected.find((s) => s.value === model.value) ??
      props.options.find((o) => o.value === model.value) ?? { value: model.value, label: model.value })
    : undefined,
)

const loadErrorId = useId()
const triggerDescribedby = computed(
  () => [props.describedby, props.loadFailed ? loadErrorId : undefined].filter(Boolean).join(' ') || undefined,
)
const showsPlaceholder = computed(
  () => !current.value || (current.value.placeholder === true && !current.value.missing),
)
const triggerText = computed(
  () => current.value?.label ?? (props.multiple && props.selected.length ? '' : (props.placeholder ?? '')),
)

watch(open, (isOpen) => {
  query.value = ''
  if (isOpen) emit('search', '')
})
watch(query, (term) => {
  if (open.value) emit('search', term)
})

function pick(value: string) {
  if (!props.multiple) {
    model.value = value
    open.value = false
    return
  }
  model.value = chosen.value.includes(value) ? chosen.value.filter((v) => v !== value) : [...chosen.value, value]
}

function clear() {
  model.value = props.multiple ? [] : null
}

function focusSearch(event: Event) {
  event.preventDefault()
  void nextTick(() => list.value?.focus())
}

function openFromKey(event: KeyboardEvent) {
  if (props.disabled || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
  event.preventDefault()
  open.value = true
}

function removeChip(id: string) {
  if (Array.isArray(model.value)) model.value = model.value.filter((v) => v !== id)
}

const chips = ref<HTMLElement | null>(null)
const liveMessage = ref('')

const listStatus = computed(() => {
  if (props.loadFailed) return t('combobox.load_failed')
  if (!open.value) return ''
  if (props.loading) return t('combobox.loading')
  return props.options.length === 0 ? t('combobox.no_results') : ''
})
watch(
  listStatus,
  (message) => {
    if (message) liveMessage.value = message
  },
  { immediate: true },
)

watch(
  () => props.limit,
  (limit) => {
    if (open.value) liveMessage.value = limit ?? ''
  },
)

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
    dirBtn?.focus()
  })
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverAnchor as-child>
      <div
        class="ui-combobox__anchor"
        :data-multiple="multiple || undefined"
        :data-warning="warning || undefined"
        :data-invalid="invalid || undefined"
      >
        <ul
          v-if="multiple && selected.length"
          ref="chips"
          class="ui-combobox__chips"
          role="list"
          @dragleave="onDragLeave"
        >
          <li
            v-for="(s, i) in selected"
            :key="s.value"
            class="ui-combobox__chip"
            :class="{ 'is-drop-target': overIndex === i && dragIndex !== i, 'is-dragging': dragIndex === i }"
            :draggable="!disabled"
            @dragstart="onDragStart(i, $event)"
            @dragenter="onDragEnter(i)"
            @dragover.prevent="onDragEnter(i)"
            @drop.prevent="onDrop(i)"
            @dragend="onDragEnd"
          >
            <button
              v-if="!viewOnly"
              type="button"
              draggable="false"
              class="ui-combobox__chip-move"
              :aria-label="t('combobox.move_earlier', { label: s.label })"
              :disabled="disabled"
              :aria-disabled="i === 0 ? 'true' : undefined"
              @click="moveChip(i, i - 1)"
            >
              <UiIcon name="chevron-left" :size="14" />
            </button>
            <span :class="{ 'ui-combobox__placeholder': s.placeholder && !s.missing }" :lang="textLang">{{
              s.label
            }}</span>
            <UiBadge v-if="s.hint">{{ s.hint }}</UiBadge>
            <button
              v-if="!viewOnly"
              type="button"
              draggable="false"
              class="ui-combobox__chip-move"
              :aria-label="t('combobox.move_later', { label: s.label })"
              :disabled="disabled"
              :aria-disabled="i === selected.length - 1 ? 'true' : undefined"
              @click="moveChip(i, i + 1)"
            >
              <UiIcon name="chevron-right" :size="14" />
            </button>
            <button
              v-if="!viewOnly"
              type="button"
              draggable="false"
              class="ui-combobox__chip-remove"
              :aria-label="t('combobox.remove', { label: s.label })"
              :disabled="disabled"
              @click="removeChip(s.value)"
            >
              <UiIcon name="x" :size="14" />
            </button>
          </li>
        </ul>
        <PopoverTrigger as-child>
          <button
            :id="inputId"
            type="button"
            role="combobox"
            class="ui-combobox__trigger"
            :disabled="disabled"
            :aria-label="ariaLabel"
            :aria-invalid="invalid || undefined"
            :aria-required="required || undefined"
            :aria-describedby="triggerDescribedby"
            @keydown="openFromKey"
          >
            <span class="ui-combobox__value" :class="{ 'ui-combobox__value--placeholder': showsPlaceholder }"
              ><UiBreakableText :text="triggerText" :breaks="breakNames" /><template v-if="current?.detail"
                >{{ ' ' }}<span class="ui-combobox__detail">{{ current.detail }}</span></template
              ></span
            >
            <UiBadge v-if="current?.hint" class="ui-combobox__hint">{{ current.hint }}</UiBadge>
            <UiIcon name="chevron-down" :size="14" class="ui-combobox__chevron" />
          </button>
        </PopoverTrigger>
        <button
          v-if="clearable && !multiple && !viewOnly && typeof model === 'string'"
          type="button"
          class="ui-combobox__icon"
          :disabled="disabled"
          :aria-label="t('combobox.clear')"
          @click="clear"
        >
          <UiIcon name="x" :size="14" />
        </button>
        <slot name="suffix" />
      </div>
    </PopoverAnchor>

    <PopoverPortal :to="portalTarget">
      <PopoverContent
        class="ui-combobox__content"
        :class="contentClass"
        align="start"
        :side-offset="POPUP_GAP"
        :collision-padding="8"
        :aria-label="t('combobox.options')"
        @open-auto-focus="focusSearch"
      >
        <ComboboxList
          ref="list"
          v-model:query="query"
          :options="options"
          :chosen="chosen"
          :multiple="multiple"
          :loading="loading"
          :load-failed="loadFailed"
          :load-error="loadError"
          :count="chosen.length"
          :break-names="breakNames"
          :text-lang="textLang"
          :limit="limit"
          @pick="pick"
          @clear="clear"
          @retry="emit('retry')"
        />
      </PopoverContent>
    </PopoverPortal>

    <div v-if="loadFailed" :id="loadErrorId" class="ui-combobox__error">
      <UiIcon :name="noticeIcon.error" :size="14" />
      <KestrelUiMessageLines :text="loadError ?? t('combobox.load_failed')" />
      <UiButton type="button" size="sm" variant="secondary" class="ui-combobox__retry" @click="emit('retry')">{{
        t('common.retry')
      }}</UiButton>
    </div>
    <span class="ui-combobox__live" aria-live="polite">{{ liveMessage }}</span>
  </PopoverRoot>
</template>

<style lang="scss">
@use '../../assets/scss/combobox';
@use '../../assets/scss/scope' as *;

#{$root} {
  @include combobox.ui-combobox;
}
</style>
