<script setup lang="ts">
import { computed, inject, provide, ref } from 'vue'
import UiFieldHelp from './FieldHelp.vue'
import UiNoteLine from './NoteLine.vue'
import UiMessageLines from './MessageLines.vue'
import UiLiveStatus from './LiveStatus.vue'
import UiHintRemove from './HintRemove.vue'
import { useControlHint, type CleanableText } from '../../composables/useControlHint'
import { spokenText, type DisplayText } from '../../utils/display-text'
import { pasteNoteKey } from '../../utils/paste-note'
import { fieldText } from '../../utils/validation-text'
import { useFieldA11y } from '../../utils/useFieldA11y'
import { fieldDescriptionKey } from '../../utils/field-description'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  label?: string
  hint?: string
  hintVisible?: boolean
  hintElsewhere?: boolean
  counter?: string
  counterWarning?: boolean
  error?: DisplayText | null
  warning?: DisplayText | null
  note?: DisplayText | null
  cleanable?: CleanableText
  required?: boolean
  id?: string
}>()

const { fieldId, hintId, errId, describedby, ariaInvalid } = useFieldA11y(props)
const { t } = useT()
const viewOnly = useViewOnly()
const showRequired = computed(() => !!props.required && !viewOnly.value)

const hintBehindHelp = computed(() => !!props.hint && (!!props.label || !!props.hintElsewhere) && !props.hintVisible)

const control = useControlHint(() => (viewOnly.value ? undefined : props.cleanable))
const shownWarning = computed(() => control.beside(props.warning))
const errorText = computed(() => fieldText(t, props.error))
const warningText = computed(() => fieldText(t, shownWarning.value))
const warnId = computed(() => `${fieldId.value}-warning`)
const showWarning = computed(() => !!shownWarning.value && !props.error)
const noteId = computed(() => `${fieldId.value}-note`)
const pasteNote = ref<string | null | undefined>()
provide(pasteNoteKey, pasteNote)
const shownNote = computed(() => props.note ?? pasteNote.value)
const speaksNote = computed(() => props.note !== undefined || pasteNote.value !== undefined)
const spokenNote = computed(() =>
  shownNote.value ? [props.label, spokenText(shownNote.value)].filter(Boolean).join(': ') : '',
)
const outside = inject(fieldDescriptionKey, undefined)
provide(fieldDescriptionKey, undefined)
const describedbyAll = computed(
  () =>
    [
      describedby.value,
      showWarning.value ? warnId.value : undefined,
      shownNote.value ? noteId.value : undefined,
      outside?.value,
    ]
      .filter(Boolean)
      .join(' ') || undefined,
)

const slotProps = computed(() => ({
  id: fieldId.value,
  'aria-invalid': ariaInvalid.value,
  'aria-describedby': describedbyAll.value,
  required: showRequired.value,
  ...(showWarning.value ? { class: 'is-warning' } : {}),
}))
</script>

<template>
  <div class="ui-field" :data-invalid="error ? 'true' : undefined">
    <div v-if="label" class="ui-field__head">
      <span class="ui-field__title">
        <label :for="fieldId" class="ui-field__label">
          {{ label }}<span v-if="showRequired" class="ui-field__required" aria-hidden="true">*</span> </label
        ><template v-if="hintBehindHelp && label"
          >&#8288;<UiFieldHelp :name="label">{{ hint }}</UiFieldHelp></template
        >
      </span>
      <span
        v-if="counter || $slots.counter || $slots.aside"
        class="ui-field__counter"
        :class="{ 'ui-field__counter--warning': counterWarning && (showWarning || !!error) }"
        ><slot name="counter"
          ><slot name="aside">{{ counter }}</slot></slot
        ></span
      >
    </div>
    <slot v-bind="slotProps" />
    <p v-if="hint" :id="hintId" class="ui-field__hint" :class="{ 'ui-field__hint--described': hintBehindHelp }">
      {{ hint }}
    </p>
    <UiNoteLine v-if="error" :id="errId" tone="error" size="sm" toned class="ui-field__error" role="alert"
      ><template v-if="typeof errorText === 'string'">{{ errorText }}</template
      ><UiMessageLines v-else :text="errorText"
    /></UiNoteLine>
    <UiNoteLine v-else-if="showWarning" :id="warnId" tone="warning" size="sm" toned class="ui-field__warning"
      ><template v-if="typeof warningText === 'string'">{{ warningText }}</template
      ><UiMessageLines v-else :text="warningText"
    /></UiNoteLine>
    <UiHintRemove
      v-if="showWarning && control.removable.value"
      :name="props.label ?? t('hint.controlCharacters')"
      :label="control.label.value"
      :disabled="cleanable?.disabled"
      class="ui-field__remove"
      @remove="control.remove(fieldId)"
    />
    <UiNoteLine v-if="shownNote" :id="noteId" tone="info" size="sm" as="div"
      ><UiMessageLines :text="shownNote"
    /></UiNoteLine>
    <UiLiveStatus v-if="speaksNote" :message="spokenNote" />
    <UiLiveStatus v-if="cleanable && !viewOnly" :message="control.said.value" />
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
    &__remove {
      align-self: flex-start;
      margin-inline-start: calc(14px + var(--k-space-4));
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
  }
}
</style>
