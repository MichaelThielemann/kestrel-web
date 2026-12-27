<script setup lang="ts">
import { computed, ref, useAttrs, watch } from 'vue'
import { readNumberText, writeNumberText, type NumberProblem } from '../../utils/number-text'
import { arrowStep } from '../../utils/number-step'
import type { NumberInputReading } from '../../composables/useNumberReading'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  min?: number
  max?: number
  step?: number | 'any'
  placeholder?: string
  disabled: boolean
  suffix?: string
  slim: boolean
  rejected?: string | null
}>()

const model = defineModel<number | null>()
const emit = defineEmits<{ reading: [reading: NumberInputReading]; commit: [value: number | null] }>()
const attrs = useAttrs()
const { lang } = useT()

const read = (typed: string) => readNumberText(typed, lang.value)
const written = () => writeNumberText(model.value, lang.value)

function problemOf(typed: string): NumberProblem | null {
  const reading = read(typed)
  return 'problem' in reading ? reading.problem : null
}

const text = ref(props.rejected ?? written())
const problem = ref<NumberProblem | null>(typeof props.rejected === 'string' ? problemOf(props.rejected) : null)
const shown = ref(problem.value !== null)
const readAs = ref<string | null>(null)
let edited = problem.value !== null
let before = model.value

const readOnly = computed(() => attrs.readonly === true || attrs.readonly === '')

function publish(): void {
  emit('reading', { problem: problem.value, shown: shown.value, text: text.value, readAs: readAs.value })
}

if (problem.value !== null) publish()

function showModel(): void {
  text.value = written()
  problem.value = null
  shown.value = false
  readAs.value = null
  edited = false
  publish()
}

watch(model, (value) => {
  if (problem.value !== null) {
    if (value !== before) showModel()
    return
  }
  const reading = read(text.value)
  if (!('value' in reading) || reading.value !== (value ?? null)) showModel()
})
watch(lang, () => {
  if (problem.value === null) showModel()
})
watch(
  () => props.rejected,
  (rejected, before) => {
    if (rejected === null && typeof before === 'string' && problem.value !== null) showModel()
  },
)

function onInput(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return
  text.value = event.target.value
  if (!edited) before = model.value
  edited = true
  readAs.value = null
  const reading = read(text.value)
  if ('problem' in reading) {
    problem.value = reading.problem
    if (model.value !== before) model.value = before
  } else {
    problem.value = null
    shown.value = false
    model.value = reading.value
  }
  publish()
}

function commit(): void {
  if (!edited) return
  const reading = read(text.value)
  if ('problem' in reading) {
    shown.value = true
  } else {
    const shownText = writeNumberText(reading.value, lang.value)
    problem.value = null
    shown.value = false
    if ((model.value ?? null) !== reading.value) model.value = reading.value
    readAs.value = reading.value !== null && shownText !== text.value ? shownText : null
    text.value = shownText
    edited = false
  }
  publish()
}

function onChange(): void {
  const reading = read(text.value)
  if ('value' in reading) emit('commit', reading.value)
}

function stepByKey(input: HTMLInputElement, direction: 1 | -1): void {
  if (props.disabled || readOnly.value || problem.value !== null) return
  const next = arrowStep(model.value ?? null, direction, props)
  if (next === (model.value ?? null)) return
  input.value = writeNumberText(next, lang.value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || !(event.target instanceof HTMLInputElement)) return
  if (event.key === 'Enter') {
    if (problem.value !== null) event.preventDefault()
    commit()
  } else if (
    (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
    !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
  ) {
    event.preventDefault()
    stepByKey(event.target, event.key === 'ArrowUp' ? 1 : -1)
  }
}

const inputAttrs = computed(() => ({
  type: 'text',
  role: 'spinbutton',
  autocomplete: 'off',
  inputmode: props.min !== undefined && props.min >= 0 ? ('decimal' as const) : undefined,
  'aria-valuenow': problem.value === null ? (model.value ?? undefined) : undefined,
  'aria-valuetext':
    text.value === ''
      ? undefined
      : [text.value, problem.value === null ? props.suffix : undefined].filter(Boolean).join(' '),
  'aria-valuemin': props.min,
  'aria-valuemax': props.max,
  'data-unreadable': problem.value ?? undefined,
  ...(shown.value && problem.value !== null ? { 'aria-invalid': 'true' as const } : {}),
}))
</script>

<template>
  <div
    v-if="suffix"
    class="ui-number-wrap"
    :class="{ 'ui-number-wrap--slim': slim }"
    :data-disabled="disabled || undefined"
  >
    <input
      :value="text"
      :placeholder="placeholder"
      :disabled="disabled"
      class="ui-number-wrap__input"
      v-bind="{ ...$attrs, ...inputAttrs }"
      @input="onInput"
      @change="onChange"
      @blur="commit"
      @keydown="onKeydown"
    />
    <span class="ui-number-wrap__suffix" aria-hidden="true">{{ suffix }}</span>
  </div>
  <input
    v-else
    :value="text"
    :placeholder="placeholder"
    :disabled="disabled"
    class="ui-number"
    :class="{ 'ui-number--slim': slim }"
    v-bind="{ ...$attrs, ...inputAttrs }"
    @input="onInput"
    @change="onChange"
    @blur="commit"
    @keydown="onKeydown"
  />
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-number {
    @include mixins.input-base;
    @include mixins.input-placeholder;
    width: 100%;
    font-family: inherit;

    &--slim {
      @include mixins.input-slim;
    }
  }

  .ui-number-wrap {
    @include mixins.field-frame(
      ':has(.ui-number-wrap__input[aria-invalid="true"])',
      '[data-disabled]',
      ':has(.ui-number-wrap__input[readonly])',
      '.ui-number-wrap__input'
    );
    display: flex;
    align-items: stretch;
    width: 100%;
    min-width: 0;
    overflow: hidden;

    &:has(.ui-number-wrap__input[aria-invalid='true']:focus) {
      @include mixins.field-ring;
    }
    &:has(.ui-number-wrap__input.is-warning) {
      @include mixins.warning-frame;
    }

    &__input {
      @include mixins.input-placeholder;
      flex: 1 1 auto;
      min-width: 0;
      padding: var(--k-space-4) var(--k-space-8);
      border: 0;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      &:focus-visible {
        outline: none;
      }
      &:disabled {
        cursor: not-allowed;
      }
    }

    &__suffix {
      display: inline-flex;
      align-items: center;
      padding-inline: var(--k-space-8) var(--k-space-8);
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      white-space: nowrap;
    }
  }

  .ui-number-wrap--slim {
    min-block-size: var(--ui-control-h, var(--k-h-control-sm));

    .ui-number-wrap__input {
      padding: var(--k-space-2) var(--k-space-6);
    }
    .ui-number-wrap__suffix {
      padding-inline: var(--k-space-6);
    }
  }
}
</style>
