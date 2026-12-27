<script setup lang="ts">
import { ref, computed, inject, useAttrs, watch } from 'vue'
import type { IconName } from '../../utils/icons'
import { breaksInside, pasteNoteKey } from '../../utils/paste-note'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
import { onOneLine } from '../../utils/control-hint'
import UiButton from './Button.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    type?: 'text' | 'password' | 'email' | 'url' | 'search' | 'tel'
    placeholder?: string
    disabled?: boolean

    reveal?: boolean

    slim?: boolean
    icon?: IconName
  }>(),
  { type: 'text', disabled: false, reveal: false, slim: false },
)

const model = defineModel<string | null>()
const shown = computed({
  get: () => (props.type === 'password' || typeof model.value !== 'string' ? model.value : onOneLine(model.value)),
  set: (value) => {
    model.value = value
  },
})
const { t } = useT()
const attrs = useAttrs()
const isReadonly = computed(() => attrs.readonly !== undefined && attrs.readonly !== false)
const shownPlaceholder = computed(() => (isReadonly.value ? '—' : props.placeholder))
const hintIds = () => (typeof attrs['aria-describedby'] === 'string' ? attrs['aria-describedby'] : undefined)
const readonlyInput = ref<HTMLInputElement | null>(null)
const clipped = useTruncated(readonlyInput, () => model.value ?? '')

const revealable = computed(() => props.type === 'password' || props.reveal)
const revealed = ref(false)

const inputType = computed(() => (revealable.value && revealed.value ? 'text' : props.type))

const field = ref<HTMLInputElement | null>(null)
const clearable = computed(
  () => props.type === 'search' && !props.disabled && !isReadonly.value && Boolean(model.value),
)

const pasteNote = inject(pasteNoteKey, null)
let replacesBreaks = false

const plain = computed(() => props.type !== 'search' && !revealable.value)

function listenForPaste(): void {
  if (pasteNote && pasteNote.value === undefined && plain.value) pasteNote.value = null
}

function readInserted(data: DataTransfer | null): void {
  replacesBreaks = plain.value && breaksInside(data?.getData('text/plain') ?? '')
}

function notePaste(event: Event): void {
  const replaced =
    replacesBreaks && event instanceof InputEvent && ['insertFromPaste', 'insertFromDrop'].includes(event.inputType)
  replacesBreaks = false
  if (pasteNote && (replaced || pasteNote.value)) pasteNote.value = replaced ? t('input.lineBreaksReplaced') : null
}

watch(model, (value) => {
  if (pasteNote?.value && (value ?? '') !== field.value?.value) pasteNote.value = null
})

function clear(): void {
  model.value = ''
  field.value?.focus()
}
</script>

<template>
  <div class="ui-input-wrap">
    <KestrelUiIcon v-if="icon" :name="icon" :size="slim ? 14 : 16" class="ui-input__icon" />
    <KestrelUiTooltip v-if="isReadonly && !revealable" touch :disabled="!clipped">
      <input
        ref="readonlyInput"
        :value="shown"
        :type="type"
        :placeholder="shownPlaceholder"
        :disabled="disabled"
        :aria-describedby="hintIds()"
        class="ui-input"
        :class="{ 'ui-input--slim': slim, 'ui-input--icon': icon }"
        v-bind="$attrs"
      />
      <template #content
        ><span class="ui-input__full">{{ model }}</span></template
      >
    </KestrelUiTooltip>
    <input
      v-else
      ref="field"
      v-model="shown"
      :type="inputType"
      :placeholder="shownPlaceholder"
      :disabled="disabled"
      class="ui-input"
      :class="{
        'ui-input--revealable': revealable,
        'ui-input--slim': slim,
        'ui-input--icon': icon,
        'ui-input--search': type === 'search',
      }"
      v-bind="$attrs"
      @focus="listenForPaste"
      @paste="readInserted($event.clipboardData)"
      @drop="readInserted($event.dataTransfer)"
      @input="notePaste"
    />
    <UiButton
      v-if="clearable"
      variant="icon"
      size="xs"
      icon="x"
      class="ui-input__clear"
      :aria-label="t('input.clearSearch')"
      @click="clear"
    />
    <button
      v-if="revealable"
      type="button"
      class="ui-input__reveal"
      :disabled="disabled"
      :aria-label="revealed ? t('input.hidePassword') : t('input.showPassword')"
      @click="revealed = !revealed"
    >
      <KestrelUiIcon :name="revealed ? 'eye-off' : 'eye'" :size="16" />
    </button>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-input-wrap {
    position: relative;
    display: block;
    width: 100%;
  }

  .ui-input {
    @include mixins.input-base;
    @include mixins.input-placeholder;
    width: 100%;

    &--slim {
      @include mixins.input-slim;
    }

    &--revealable {
      padding-inline-end: calc(var(--k-h-control) + var(--k-space-4));
    }

    &--search {
      padding-inline-end: calc(var(--k-h-target-min) + var(--k-space-8));

      &::-webkit-search-cancel-button {
        appearance: none;
      }
    }

    &--icon {
      padding-inline-start: calc(var(--k-space-8) + var(--k-icon-md) + var(--k-space-6));
    }

    &--slim.ui-input--icon {
      padding-inline-start: calc(var(--k-space-8) + var(--k-icon-sm) + var(--k-space-6));
    }
  }

  .ui-input__full {
    overflow-wrap: anywhere;
  }

  .ui-input__icon {
    position: absolute;
    top: 50%;
    left: var(--k-space-8);
    transform: translateY(-50%);
    color: var(--k-text-muted);
    pointer-events: none;
  }

  .ui-input__clear {
    position: absolute;
    inset-block: 0;
    inset-inline-end: var(--k-space-4);
    margin-block: auto;
    block-size: var(--k-h-target-min);
  }

  .ui-input__reveal {
    @include mixins.focus-ring;
    position: absolute;
    inset-block: var(--k-line);
    inset-inline-end: var(--k-line);
    display: inline-flex;
    align-items: center;
    justify-content: center;

    min-inline-size: var(--k-h-control);
    padding-block: 0;
    padding-inline: var(--k-space-6);
    border: 0;
    border-start-end-radius: var(--k-radius-md);
    border-end-end-radius: var(--k-radius-md);
    background: transparent;
    color: var(--k-text-secondary);
    cursor: pointer;

    @include mixins.hover {
      &:not(:disabled) {
        color: var(--k-text);
      }
    }
    &:disabled {
      cursor: not-allowed;
      color: var(--k-disabled-text);
    }
  }

  .ui-input-wrap:has(.ui-input:disabled) .ui-input__icon {
    color: var(--k-disabled-text);
  }
}
</style>
