<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { computed, nextTick, onUnmounted, ref, useAttrs, useId, watch } from 'vue'
import {
  PopoverRoot,
  PopoverAnchor,
  PopoverTrigger,
  PopoverPortal,
  PopoverContent,
  ListboxRoot,
  ListboxContent,
  ListboxItem,
  ListboxItemIndicator,
} from 'reka-ui'
import UiIcon from './Icon.vue'
import UiMessageLines from './MessageLines.vue'
import UiNoteLine from './NoteLine.vue'
import UiTooltip from './Tooltip.vue'
import { timeProblem } from '../../utils/date-problem'
import { parseTimeText, timeSlots, timeTextOf } from '../../utils/time-text'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    readonly?: boolean
    step?: number
    toggleLabel?: string
    toggleHint?: string
    rejected?: string | null
    saidElsewhere?: boolean
  }>(),
  { disabled: false, readonly: false, step: 30 },
)

const model = defineModel<string | null>()
const emit = defineEmits<{ invalid: [invalid: boolean]; rejected: [text: string] }>()
const { t } = useT()
const attrs = useAttrs()
const { target: portalTarget } = useAdminPortal()

const open = ref(false)
const text = ref(props.rejected ?? timeTextOf(model.value))
const refused = ref<string | null>(props.rejected ?? null)
const typedInvalid = computed(() => refused.value !== null)
const said = computed(() => (refused.value === null ? null : timeProblem(refused.value, t)))
let edited = typedInvalid.value
const invalidId = useId()
const listEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
let returnToInput = false

const viewOnly = useViewOnly()
const slots = computed(() => timeSlots(props.step))
const selected = computed(() => timeTextOf(model.value) || undefined)
const locked = computed(() => props.disabled || props.readonly)

const inputAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs
  return rest
})
const describedby = computed(
  () =>
    [attrs['aria-describedby'], typedInvalid.value && !props.saidElsewhere ? invalidId : undefined]
      .filter(Boolean)
      .join(' ') || undefined,
)
const ariaInvalid = computed(() =>
  typedInvalid.value || attrs['aria-invalid'] === 'true' || attrs['aria-invalid'] === true ? 'true' : undefined,
)

function showModel() {
  text.value = timeTextOf(model.value)
  edited = false
  refused.value = null
}

watch(model, showModel)
watch(
  () => props.rejected,
  (rejected, before) => {
    if (rejected === null && typeof before === 'string') showModel()
  },
)

function enter(typed?: string) {
  if (typed !== undefined) {
    text.value = typed
    edited = true
    commit()
  }
  inputEl.value?.focus()
  if (typed === undefined) inputEl.value?.select()
}

defineExpose({ showModel, enter })

watch(typedInvalid, (invalid) => emit('invalid', invalid), { flush: 'sync' })

function commit() {
  if (!edited || locked.value) return
  const parsed = parseTimeText(text.value)
  if (parsed === undefined) {
    emit('rejected', text.value)
    refused.value = text.value
    return
  }
  edited = false
  refused.value = null
  text.value = parsed ?? ''
  if (parsed !== timeTextOf(model.value) || (parsed === null && model.value != null)) model.value = parsed
}

function onInput(event: Event) {
  if (locked.value || !(event.target instanceof HTMLInputElement)) return
  text.value = event.target.value
  edited = true
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') commit()
  else if (event.key === 'ArrowDown' && !locked.value) {
    event.preventDefault()
    returnToInput = true
    open.value = true
  }
}

function pick(value: unknown) {
  if (typeof value === 'string') {
    text.value = value
    edited = false
    refused.value = null
    model.value = value
  }
  open.value = false
}

let scrollFrame: number | null = null

function centreChecked(list: HTMLElement) {
  const option = list.querySelector<HTMLElement>('[aria-selected="true"]')
  if (option) list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2
}

function onOpenAutoFocus(event: Event) {
  event.preventDefault()
  void nextTick(() => {
    const list = listEl.value?.querySelector<HTMLElement>('[role="listbox"]')
    if (!list) return
    list.focus({ preventScroll: true })
    if (scrollFrame !== null) cancelAnimationFrame(scrollFrame)
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = null
      centreChecked(list)
    })
  })
}

function onCloseAutoFocus(event: Event) {
  if (!returnToInput) return
  event.preventDefault()
  returnToInput = false
  inputEl.value?.focus()
}

onUnmounted(() => {
  if (scrollFrame !== null) cancelAnimationFrame(scrollFrame)
  scrollFrame = null
})
</script>

<template>
  <div class="ui-time" :style="attrs.style">
    <PopoverRoot v-model:open="open">
      <PopoverAnchor as-child>
        <div class="ui-time__control">
          <input
            ref="inputEl"
            v-bind="inputAttrs"
            :value="text"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            :placeholder="readonly ? '—' : t('timeInput.placeholder')"
            :disabled="disabled"
            :readonly="readonly"
            :aria-invalid="ariaInvalid"
            :aria-describedby="describedby"
            class="ui-time__input"
            :class="attrs.class"
            @input="onInput"
            @blur="commit"
            @keydown="onKeydown"
          />
          <UiTooltip v-if="!viewOnly">
            <PopoverTrigger
              class="ui-time__toggle"
              :disabled="locked"
              :aria-label="toggleLabel ?? t('timeInput.showTimes')"
            >
              <UiIcon name="clock" :size="16" />
            </PopoverTrigger>
            <template #content>{{ toggleHint ?? t('timeInput.showTimes') }}</template>
          </UiTooltip>
        </div>
      </PopoverAnchor>
      <PopoverPortal :to="portalTarget">
        <PopoverContent
          class="ui-time__content"
          :aria-label="t('timeInput.list')"
          align="end"
          :side-offset="POPUP_GAP"
          :collision-padding="8"
          @open-auto-focus="onOpenAutoFocus"
          @close-auto-focus="onCloseAutoFocus"
        >
          <div ref="listEl">
            <ListboxRoot :model-value="selected" @update:model-value="pick">
              <ListboxContent class="ui-time__list" :aria-label="t('timeInput.list')">
                <ListboxItem v-for="slot in slots" :key="slot" :value="slot" class="ui-time__option">
                  <span>{{ slot }}</span>
                  <ListboxItemIndicator class="ui-time__check"><UiIcon name="check" :size="14" /></ListboxItemIndicator>
                </ListboxItem>
              </ListboxContent>
            </ListboxRoot>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <UiNoteLine
      v-if="said && !saidElsewhere"
      :id="invalidId"
      tone="error"
      size="sm"
      toned
      class="ui-time__invalid"
      role="alert"
      ><UiMessageLines :text="said"
    /></UiNoteLine>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-time {
    display: block;
    width: 100%;
  }
  .ui-time__control {
    position: relative;

    &:has(.ui-time__toggle[data-state='open']) .ui-time__input {
      @include mixins.field-open;
    }
  }
  .ui-time__input {
    @include mixins.input-base;
    @include mixins.input-placeholder;
    width: 100%;
    padding-inline-end: calc(var(--k-h-target-min) + var(--k-space-4));
    font-family: inherit;
    font-variant-numeric: tabular-nums;
  }
  .ui-time__toggle {
    @include mixins.focus-ring;
    position: absolute;
    inset-block: 0;
    inset-inline-end: 3px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--k-h-target-min);
    margin-block: auto;
    block-size: var(--k-h-target-min);
    padding: 0;
    border: 0;
    border-radius: var(--k-radius-sm);
    background: transparent;
    color: var(--k-text-secondary);
    cursor: pointer;

    @include mixins.hover {
      &:not(:disabled) {
        color: var(--k-text);
      }
    }
    &[data-state='open'] {
      color: var(--k-accent);
    }
    &:disabled {
      color: var(--k-disabled-text);
      cursor: not-allowed;
    }
  }
  .ui-time__content {
    z-index: var(--k-z-popover);
    box-sizing: border-box;
    inline-size: max(var(--reka-popper-anchor-width), 6.5rem);
    padding: var(--k-space-4);
    background: var(--k-bg-surface);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
  }
  .ui-time__list {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--k-line);
    max-block-size: 12rem;
    overflow-y: auto;
    font-variant-numeric: tabular-nums;
  }
  .ui-time__option {
    @include mixins.focus-ring;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--k-space-6);
    min-block-size: var(--k-h-control);
    padding-inline: var(--k-space-8);
    border-radius: var(--k-radius-sm);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    cursor: pointer;

    &[data-highlighted] {
      background: var(--k-bg-subtle);
    }
    &[data-state='checked'] {
      font-weight: var(--k-weight-semibold);
    }
  }
  .ui-time__check {
    display: flex;
    flex: none;
    color: var(--k-accent);
  }
  .ui-time__invalid {
    margin-top: var(--k-space-4);
  }
}
</style>
