<script setup lang="ts">
import { POPUP_GAP } from '../../utils/popup-gap'
import { computed, ref, useAttrs } from 'vue'
import {
  SelectRoot,
  SelectTrigger,
  SelectPortal,
  SelectContent,
  SelectViewport,
  SelectItem,
  SelectItemText,
  SelectItemIndicator,
} from 'reka-ui'
import UiIcon from './Icon.vue'
import UiWarningMark from './WarningMark.vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useListCut } from '#kestrel-admin/composables/useListCut'
import { nextTabbable } from '../../utils/next-tabbable'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    options: { label: string; value: string; short?: string; mark?: string }[]
    placeholder?: string
    disabled?: boolean
    slim?: boolean
  }>(),
  { disabled: false, slim: false },
)

const model = defineModel<string | null>()
const attrs = useAttrs()
const { target: portalTarget } = useAdminPortal()

const EMPTY_KEY = '\u0000empty'

const hasEmptyOption = computed(() => props.options.some((o) => o.value === ''))
const rootValue = computed<string | undefined>(() => {
  const v = model.value
  if (v === null || v === undefined) return undefined
  if (v === '') return hasEmptyOption.value ? EMPTY_KEY : undefined
  return v
})
const items = computed(() => props.options.map((o) => ({ ...o, key: o.value === '' ? EMPTY_KEY : o.value })))
const chosen = computed(() => items.value.find((o) => o.key === rootValue.value))
const showsPlaceholder = computed(() => !chosen.value?.value && !!props.placeholder)

function onUpdate(key: unknown) {
  if (typeof key !== 'string') return
  model.value = key === EMPTY_KEY ? '' : key
}

const triggerAttrs = computed(() => {
  const { required: _required, ...rest } = attrs
  return rest
})
const isRequired = computed(() => attrs.required === true || attrs.required === '' || attrs.required === 'true')

const open = ref(false)
const list = ref<HTMLElement | null>(null)
useListCut(list, () => props.options)
const trigger = ref<{ $el?: unknown } | null>(null)
let tabBackwards: boolean | null = null
const viaKeyboard = ref(false)

function onContentKeydown(event: KeyboardEvent) {
  viaKeyboard.value = true
  if (event.key !== 'Tab') return
  const option = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[role="option"]') : null
  const key = option?.dataset.key
  if (key !== undefined && option?.getAttribute('aria-disabled') !== 'true') onUpdate(key)
  tabBackwards = event.shiftKey
  open.value = false
}

function onCloseAutoFocus(event: Event) {
  if (tabBackwards === null) return
  const backwards = tabBackwards
  tabBackwards = null
  const el = trigger.value?.$el
  if (!(el instanceof HTMLElement)) return
  event.preventDefault()
  ;(nextTabbable(el, backwards) ?? el).focus()
}
</script>

<template>
  <span class="ui-select" :class="{ 'ui-select--slim': slim }">
    <SelectRoot
      v-model:open="open"
      :model-value="rootValue"
      :disabled="disabled"
      :required="isRequired"
      @update:model-value="onUpdate"
    >
      <SelectTrigger
        class="ui-select__field"
        :class="{ 'ui-select__field--placeholder': showsPlaceholder }"
        ref="trigger"
        aria-haspopup="listbox"
        v-bind="triggerAttrs"
        @keydown="viaKeyboard = true"
        @pointerdown="viaKeyboard = false"
      >
        <span class="ui-select__value">{{ showsPlaceholder ? placeholder : (chosen?.short ?? chosen?.label) }}</span>
        <UiWarningMark v-if="chosen?.mark" :label="chosen.mark" />
        <UiIcon name="chevron-down" :size="14" class="ui-select__icon" />
      </SelectTrigger>
      <SelectPortal :to="portalTarget">
        <SelectContent
          class="ui-select__content"
          :class="{ 'is-keyboard': viaKeyboard }"
          position="popper"
          :side-offset="POPUP_GAP"
          :collision-padding="8"
          @pointermove="viaKeyboard = false"
          @keydown.capture="onContentKeydown"
          @close-auto-focus="onCloseAutoFocus"
        >
          <SelectViewport as-child>
            <div ref="list" class="ui-select__viewport">
              <SelectItem v-for="o in items" :key="o.key" :value="o.key" :data-key="o.key" class="ui-select__item">
                <SelectItemText>{{ o.label }}</SelectItemText>
                <UiWarningMark v-if="o.mark" :label="o.mark" />
                <SelectItemIndicator class="ui-select__check"><UiIcon name="check" :size="14" /></SelectItemIndicator>
              </SelectItem>
            </div>
          </SelectViewport>
        </SelectContent>
      </SelectPortal>
    </SelectRoot>
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-select {
    position: relative;
    display: block;
    width: 100%;

    &--slim {
      display: inline-block;
      width: auto;
    }
  }
  .ui-select__field {
    @include mixins.input-base;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--k-space-6);
    width: 100%;
    text-align: start;
    font-family: inherit;
    cursor: pointer;
    padding-inline-end: calc(var(--k-space-8) - var(--k-line));

    &:disabled {
      cursor: not-allowed;
    }
    &[data-state='open'] {
      @include mixins.field-open;

      .ui-select__icon {
        color: var(--k-accent);
      }
    }
  }
  .ui-select__value {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ui-select__field--placeholder:not(:disabled) .ui-select__value {
    color: var(--k-text-muted);
  }
  .ui-select--slim .ui-select__field {
    @include mixins.input-slim;
    width: auto;
  }
  .ui-select__icon {
    flex: none;
    color: var(--k-text-secondary);
  }
  .ui-select__field:disabled .ui-select__icon {
    color: var(--k-disabled-text);
  }
  .ui-select__content {
    z-index: var(--k-z-popover);
    min-inline-size: var(--reka-select-trigger-width);
    max-inline-size: calc(100vw - 2 * var(--k-space-8));
    --_limit: min(21rem, var(--reka-select-content-available-height, 21rem));
    max-block-size: var(--_limit);
    overflow: hidden;
    background: var(--k-bg-surface);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);

    @media (max-width: 30rem) {
      inline-size: max(var(--reka-select-trigger-width), 12rem);
    }
  }
  .ui-select__viewport {
    display: flex;
    flex-direction: column;
    gap: var(--k-line);
    padding: var(--k-space-4);
    @include mixins.option-list(calc(var(--_limit) - 2 * var(--k-line)));
  }
  .ui-select__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--k-space-8);
    min-block-size: var(--k-h-control);
    padding: 0 var(--k-space-8);
    border-radius: var(--k-radius-sm);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    cursor: pointer;
    user-select: none;

    &:focus {
      outline: none;
    }

    &[data-highlighted] {
      background: var(--k-bg-subtle);
    }
    &:active:not([data-disabled]) {
      background: var(--k-bg-active);
    }
    &[data-state='checked'] {
      font-weight: var(--k-weight-semibold);
    }
    &[data-disabled] {
      color: var(--k-disabled-text);
      cursor: default;
    }

    > .ui-warning-mark {
      margin-inline-end: auto;
    }
  }
  .ui-select__content.is-keyboard .ui-select__item[data-highlighted] {
    outline: var(--k-focus-width) solid var(--k-focus-ring);
    outline-offset: calc(-1 * var(--k-focus-width));
  }
  .ui-select__check {
    display: flex;
    flex: none;
    color: var(--k-accent);
  }
}
</style>
