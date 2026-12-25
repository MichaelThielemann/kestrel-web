<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './Icon.vue'
import UiFieldHelp from './FieldHelp.vue'
import UiNoteLine from './NoteLine.vue'
import UiMessageLines from './MessageLines.vue'
import UiLiveStatus from './LiveStatus.vue'
import { noticeIcon } from '../../utils/notice-icon'
import { spokenText, type DisplayText } from '../../utils/display-text'
import { useFieldA11y } from '../../utils/useFieldA11y'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  label?: string
  hint?: string
  hintVisible?: boolean
  hintElsewhere?: boolean
  counter?: string
  counterWarning?: boolean
  error?: string | null
  warning?: string | null
  note?: DisplayText | null
  required?: boolean
  id?: string
}>()

const { fieldId, hintId, errId, describedby, ariaInvalid } = useFieldA11y(props)
const viewOnly = useViewOnly()
const showRequired = computed(() => !!props.required && !viewOnly.value)

const hintBehindHelp = computed(() => !!props.hint && (!!props.label || !!props.hintElsewhere) && !props.hintVisible)

const warnId = computed(() => `${fieldId.value}-warning`)
const showWarning = computed(() => !!props.warning && !props.error)
const noteId = computed(() => `${fieldId.value}-note`)
const spokenNote = computed(() => (props.note ? [props.label, spokenText(props.note)].filter(Boolean).join(': ') : ''))
const describedbyAll = computed(() => [describedby.value, showWarning.value ? warnId.value : undefined, props.note ? noteId.value : undefined].filter(Boolean).join(' ') || undefined)

const slotProps = computed(() => ({
  'id': fieldId.value,
  'aria-invalid': ariaInvalid.value,
  'aria-describedby': describedbyAll.value,
  'required': showRequired.value,
  ...(showWarning.value ? { class: 'is-warning' } : {}),
}))
</script>

<template>
  <div class="ui-field" :data-invalid="error ? 'true' : undefined">
    <div v-if="label" class="ui-field__head">
      <span class="ui-field__title">
        <label :for="fieldId" class="ui-field__label">
          {{ label }}<span v-if="showRequired" class="ui-field__required" aria-hidden="true">*</span>
        </label><template v-if="hintBehindHelp && label">&#8288;<UiFieldHelp :name="label">{{ hint }}</UiFieldHelp></template>
      </span>
      <span v-if="counter || $slots.counter || $slots.aside" class="ui-field__counter" :class="{ 'ui-field__counter--warning': counterWarning && showWarning }"><slot name="counter"><slot name="aside">{{ counter }}</slot></slot></span>
    </div>
    <slot v-bind="slotProps" />
    <p v-if="hint" :id="hintId" class="ui-field__hint" :class="{ 'ui-field__hint--described': hintBehindHelp }">{{ hint }}</p>
    <p v-if="error" :id="errId" class="ui-field__error" role="alert"><UiIcon :name="noticeIcon.error" :size="14" />{{ error }}</p>
    <p v-else-if="showWarning" :id="warnId" class="ui-field__warning"><UiIcon :name="noticeIcon.warning" :size="14" />{{ warning }}</p>
    <UiNoteLine v-if="note" :id="noteId" tone="info" size="sm" as="div"><UiMessageLines :text="note" /></UiNoteLine>
    <UiLiveStatus v-if="note !== undefined" :message="spokenNote" />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-field {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);

    &__title {
      flex: 0 1 auto;
      min-inline-size: 0;
      hyphens: auto;
      hyphenate-limit-chars: 10 4 4;
      overflow-wrap: break-word;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      .ui-field-help {
        margin-inline-start: var(--k-space-2);
        vertical-align: top;
      }
    }
    &__label {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }
    &__head {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      min-block-size: var(--k-h-target-min);
    }
    &__counter {
      flex: 0 0 auto;
      margin-inline-start: auto;
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      white-space: nowrap;

      &--warning {
        color: var(--k-warning-text);
        font-weight: var(--k-weight-medium);
      }
    }
    &__required {
      color: var(--k-danger-text);
      margin-inline-start: var(--k-space-4);
    }
    &__hint {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);

      &--described {
        @include mixins.sr-only;
      }
    }
    &__error,
    &__warning {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-4);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      > svg {
        flex: none;
      }
    }
    &__error {
      color: var(--k-danger-text);
    }
    &__warning {
      color: var(--k-warning-text);
    }
  }
}
</style>
