<script setup lang="ts">
import { countMessage } from '../../utils/count-message'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import UiBadge from './Badge.vue'
import UiComboboxDetail from './ComboboxDetail.vue'
import UiSpinner from './Spinner.vue'
import UiButton from './Button.vue'
import UiIcon from './Icon.vue'
import UiNoteLine from './NoteLine.vue'
import UiBreakableText from './BreakableText.vue'
import type { FieldOption } from '../../utils/field-component'
import { groupOptions } from '../../utils/option-groups'
import { matchParts } from '../../utils/match-parts'
import type { DisplayText } from '../../utils/display-text'
import { useListCut } from '#kestrel-admin/composables/useListCut'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  options: FieldOption[]
  chosen: string[]
  multiple: boolean
  loading: boolean
  loadFailed: boolean
  loadError?: DisplayText | null
  query: string
  count: number
  labels?: { input?: string; placeholder?: string; list?: string; loading?: string; empty?: string }
  stacked?: boolean
  activeFirst?: boolean
  breakNames?: boolean
  moreBelow?: boolean
  textLang?: string
  limit?: string
}>()

const emit = defineEmits<{ 'update:query': [term: string]; pick: [value: string]; clear: []; retry: [] }>()

const { t } = useT()
const uid = useId()
const listId = `${uid}-list`

const groups = computed(() => groupOptions(props.options))
const flat = computed(() => groups.value.flatMap((g) => g.options))
const ids = computed(() => new Map(flat.value.map((o, i) => [o.value, `${uid}-opt-${i}`])))
const optionId = (value: string) => ids.value.get(value)
const note = computed(() =>
  props.loading
    ? (props.labels?.loading ?? t('combobox.loading'))
    : props.loadFailed
      ? null
      : !props.options.length
        ? (props.labels?.empty ?? t('combobox.no_results'))
        : null,
)
const optionName = (o: FieldOption) => (o.hint ? [o.label, o.hint, o.detail].filter(Boolean).join(' ') : undefined)

const activeValue = ref<string | null>(null)
const shownActive = computed(() => (note.value === null ? activeValue.value : null))
const viaKeyboard = ref(false)
const search = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
useListCut(list, () => props.options)
const more = useMoreBelow(computed(() => (props.moreBelow ? list.value : null)))

function resetActive() {
  const first = flat.value.find((o) => props.chosen.includes(o.value)) ?? flat.value[0]
  activeValue.value = first?.value ?? null
  void nextTick(showChosen)
}

function showChosen() {
  const el = list.value
  const option = el?.querySelector<HTMLElement>('[aria-selected="true"]')
  if (el && option && props.chosen.includes(activeValue.value ?? ''))
    el.scrollTop = option.offsetTop - (el.clientHeight - option.offsetHeight) / 2
}
let settling: ResizeObserver | null = null
function settled() {
  settling?.disconnect()
  settling = null
}
onMounted(() => {
  showChosen()
  if (list.value === null || typeof ResizeObserver === 'undefined') return
  settling = new ResizeObserver(showChosen)
  settling.observe(list.value)
})
onBeforeUnmount(settled)
watch(
  () => flat.value.map((o) => o.value).join('\0'),
  () => {
    if (props.activeFirst === true || !flat.value.some((o) => o.value === activeValue.value)) resetActive()
  },
  { immediate: true },
)

function move(step: number) {
  if (!flat.value.length) return
  settled()
  viaKeyboard.value = true
  const at = flat.value.findIndex((o) => o.value === activeValue.value)
  const next = (at === -1 ? (step > 0 ? 0 : flat.value.length - 1) : at + step + flat.value.length) % flat.value.length
  activeValue.value = flat.value[next]?.value ?? null
  void nextTick(() => list.value?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' }))
}

function onOptionPointerMove(value: string) {
  activeValue.value = value
  viaKeyboard.value = false
}

function onInput(event: Event) {
  settled()
  if (list.value) list.value.scrollTop = 0
  if (event.target instanceof HTMLInputElement) emit('update:query', event.target.value)
}

function pick(option: FieldOption | undefined) {
  if (option && !option.disabled) emit('pick', option.value)
}

function onKeydown(event: KeyboardEvent) {
  if (note.value !== null) return
  if (event.key === 'ArrowDown') move(1)
  else if (event.key === 'ArrowUp') move(-1)
  else if (event.key === 'Enter' && activeValue.value !== null)
    pick(flat.value.find((o) => o.value === activeValue.value))
  else return
  event.preventDefault()
}

defineExpose({ focus: () => search.value?.focus() })
</script>

<template>
  <div class="ui-combobox__panel">
    <div class="ui-combobox__search">
      <UiIcon name="search" :size="14" class="ui-combobox__search-icon" />
      <input
        ref="search"
        type="text"
        class="ui-combobox__search-input"
        autocomplete="off"
        spellcheck="false"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        :aria-controls="listId"
        :aria-activedescendant="shownActive !== null ? optionId(shownActive) : undefined"
        :aria-label="labels?.input ?? t('combobox.search')"
        :placeholder="labels?.placeholder ?? labels?.input ?? t('combobox.search')"
        :value="query"
        @input="onInput"
        @keydown="onKeydown"
      />
    </div>
    <div
      :id="listId"
      ref="list"
      class="ui-combobox__list"
      :class="{ 'is-keyboard': viaKeyboard }"
      role="listbox"
      :aria-multiselectable="multiple || undefined"
      :aria-label="labels?.list ?? t('combobox.options')"
      :aria-busy="loading || undefined"
      :data-more="more || undefined"
      @wheel.passive="settled"
      @touchstart.passive="settled"
      @pointerdown="settled"
    >
      <template v-if="note === null">
        <div
          v-for="(g, gi) in groups"
          :key="g.label ?? gi"
          class="ui-combobox__group"
          role="group"
          :aria-label="g.label ?? undefined"
        >
          <p v-if="g.label" class="ui-combobox__group-label" aria-hidden="true">{{ g.label }}</p>
          <div
            v-for="o in g.options"
            :id="optionId(o.value)"
            :key="o.value"
            class="ui-combobox__item"
            :class="{ 'is-multiple': multiple, 'is-stacked': stacked }"
            role="option"
            :aria-selected="chosen.includes(o.value)"
            :aria-disabled="o.disabled || undefined"
            :aria-label="optionName(o)"
            :data-active="activeValue === o.value || undefined"
            :data-state="chosen.includes(o.value) ? 'checked' : 'unchecked'"
            @pointermove="onOptionPointerMove(o.value)"
            @mousedown.prevent
            @click="pick(o)"
          >
            <span v-if="multiple" class="ui-combobox__box" aria-hidden="true"
              ><UiIcon v-if="chosen.includes(o.value)" name="check" :size="12"
            /></span>
            <span class="ui-combobox__option">
              <span class="ui-combobox__title" :lang="textLang">
                <template v-for="(part, pi) in matchParts(o.label, query)" :key="pi"
                  ><mark v-if="part.match" class="ui-combobox__match"
                    ><UiBreakableText :text="part.text" :breaks="breakNames" /></mark
                  ><UiBreakableText v-else :text="part.text" :breaks="breakNames"
                /></template> </span
              >{{ ' ' }}
              <span v-if="stacked && (o.hint || o.detail)" class="ui-combobox__meta">
                <UiBadge v-if="o.hint">{{ o.hint }}</UiBadge>
                <UiComboboxDetail v-if="o.detail" :text="o.detail" />
              </span>
              <template v-else-if="!stacked">
                <UiBadge v-if="o.hint">{{ o.hint }}</UiBadge>{{ ' ' }}
                <span v-if="o.detail" class="ui-combobox__detail">{{ o.detail }}</span>
              </template>
            </span>
            <UiIcon
              v-if="!multiple && chosen.includes(o.value)"
              name="check"
              :size="14"
              class="ui-combobox__check"
              aria-hidden="true"
            />
          </div>
        </div>
      </template>
    </div>
    <slot v-if="note && !loading && $slots.empty" name="empty" :text="note" />
    <p v-else-if="note" class="ui-combobox__note"><UiSpinner v-if="loading" :size="14" />{{ note }}</p>
    <div v-if="loadFailed && !loading" class="ui-combobox__failure" role="alert">
      <KestrelUiMessageLines :text="loadError ?? t('combobox.load_failed')" />
      <UiButton type="button" size="sm" variant="secondary" @click="emit('retry')">{{ t('common.retry') }}</UiButton>
    </div>
    <UiNoteLine v-if="limit" tone="warning" size="sm" class="ui-combobox__limit">{{ limit }}</UiNoteLine>
    <div v-if="multiple" class="ui-combobox__foot">
      <span class="ui-combobox__count">{{ countMessage(t, 'selection.count', count) }}</span>
      <UiButton type="button" size="sm" variant="secondary" :disabled="count === 0" @click="emit('clear')">{{
        t('combobox.clear_all')
      }}</UiButton>
    </div>
  </div>
</template>
