<script setup lang="ts">
import { computed, inject, provide, useId } from 'vue'
import UiNoteLine from './NoteLine.vue'
import UiFieldHelp from './FieldHelp.vue'
import UiMessageLines from './MessageLines.vue'
import { useFieldA11y } from '../../utils/useFieldA11y'
import { fieldDescriptionKey } from '../../utils/field-description'
import { fieldText } from '../../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  label?: string
  hint?: string
  hintVisible?: boolean
  counter?: string
  counterWarning?: boolean
  error?: string | null
  warning?: string | null
  note?: string | null
  required?: boolean
  id?: string
}>()

const { hintId, errId, describedby, ariaInvalid, ariaRequired } = useFieldA11y(props)
const { t } = useT()
const viewOnly = useViewOnly()
const showRequired = computed(() => !!props.required && !viewOnly.value)

const hintBehindHelp = computed(() => !!props.hint && !!props.label && !props.hintVisible)
const legendId = useId()

const errorText = computed(() => fieldText(t, props.error))
const warningText = computed(() => fieldText(t, props.warning))
const warnId = useId()
const noteId = useId()
const showWarning = computed(() => !!props.warning && !props.error)
const outside = inject(fieldDescriptionKey, undefined)
provide(fieldDescriptionKey, undefined)
const describedbyAll = computed(
  () =>
    [describedby.value, showWarning.value ? warnId : undefined, props.note ? noteId : undefined, outside?.value]
      .filter(Boolean)
      .join(' ') || undefined,
)

const slotProps = computed(() => ({
  'aria-invalid': ariaInvalid.value,
  'aria-describedby': describedbyAll.value,
  'aria-required': viewOnly.value ? undefined : ariaRequired.value,
  required: showRequired.value,
  ...(showWarning.value ? { class: 'is-warning' } : {}),
}))
</script>

<template>
  <div
    class="ui-fieldset"
    role="group"
    :aria-labelledby="label ? legendId : undefined"
    :data-invalid="error ? 'true' : undefined"
  >
    <div v-if="label" class="ui-fieldset__legend">
      <span class="ui-fieldset__title">
        <span :id="legendId"
          >{{ label }}<span v-if="showRequired" class="ui-fieldset__required" aria-hidden="true">*</span></span
        >
        <UiFieldHelp v-if="hintBehindHelp" :name="label">{{ hint }}</UiFieldHelp>
      </span>
      <span
        v-if="counter || $slots.counter"
        class="ui-fieldset__counter"
        :class="{ 'ui-fieldset__counter--warning': counterWarning && (showWarning || !!error) }"
        ><slot name="counter">{{ counter }}</slot></span
      >
    </div>
    <slot v-bind="slotProps" />
    <p v-if="hint" :id="hintId" class="ui-fieldset__hint" :class="{ 'ui-fieldset__hint--described': hintBehindHelp }">
      {{ hint }}
    </p>
    <UiNoteLine v-if="error" :id="errId" tone="error" size="sm" toned class="ui-fieldset__error" role="alert"
      ><template v-if="typeof errorText === 'string'">{{ errorText }}</template
      ><UiMessageLines v-else :text="errorText"
    /></UiNoteLine>
    <UiNoteLine v-else-if="showWarning" :id="warnId" tone="warning" size="sm" toned class="ui-fieldset__warning"
      ><template v-if="typeof warningText === 'string'">{{ warningText }}</template
      ><UiMessageLines v-else :text="warningText"
    /></UiNoteLine>
    <UiNoteLine v-if="note" :id="noteId" tone="info" size="sm" class="ui-fieldset__note">{{ note }}</UiNoteLine>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-fieldset {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    min-inline-size: 0;

    &__legend {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      min-block-size: var(--k-h-target-min);
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }
    &__required {
      color: var(--k-danger-text);
      margin-inline-start: var(--k-space-4);
    }
    &__title {
      flex: 0 1 auto;
      min-inline-size: 0;
      hyphens: auto;
      overflow-wrap: break-word;

      .ui-field-help {
        vertical-align: top;
      }
    }
    &__counter {
      flex: 0 0 auto;
      margin-inline-start: auto;
      color: var(--k-text-muted);
      font-weight: var(--k-weight-regular);
      white-space: nowrap;

      &--warning {
        color: var(--k-warning-text);
        font-weight: var(--k-weight-medium);
      }
    }
    &__hint {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);

      &--described {
        @include mixins.sr-only;
      }
    }
  }
}
</style>
