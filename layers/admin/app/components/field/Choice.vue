<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import UiField from '../ui/Field.vue'
import UiFieldset from '../ui/Fieldset.vue'
import UiSelect from '../ui/Select.vue'
import UiValueChips from '../ui/ValueChips.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiButtonGroup from '../ui/ButtonGroup.vue'
import UiCheckboxGroup from '../ui/CheckboxGroup.vue'
import UiSortList from '../ui/SortList.vue'
import UiLiveStatus from '../ui/LiveStatus.vue'
import { reorder } from '../../utils/reorder'
import { entryLimits, limitState } from '#kestrel-admin/utils/kestrel'
import { conflictValueText } from '../../utils/conflict-values'
import { notOffered, serverRefusals } from '../../utils/choice-refusal'
import { storedChoices } from '../../utils/stored-choices'
import { besides } from '../../utils/row-errors'
import { pluralRule, validationParts, validationText } from '../../utils/validation-text'
import { resolveLocalized } from '../../utils/localized'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<unknown>()

const { t, lang } = useT()

const cfg = computed(() => {
  const field = props.field
  if (!fieldIs(field, 'choice'))
    return { choices: [] as { label: string; value: string }[], multiple: false, buttons: false, sortable: false }
  const o = field.options
  const sortable = !!o.multiple && !!o.sortable
  return {
    choices: o.choices.map((c) => ({ ...c, label: resolveLocalized(c.label, lang.value) ?? c.value })),
    multiple: !!o.multiple,
    buttons: !sortable && o.display === 'buttons',
    sortable,
  }
})
const required = computed(() => !!props.field.required)
const viewOnly = useViewOnly()
const held = computed(() =>
  storedChoices(model.value, cfg.value.choices, cfg.value.multiple, (entry) =>
    entry !== null && typeof entry === 'object'
      ? t('field.choice.unreadable')
      : conflictValueText(t, lang.value, undefined, entry),
  ),
)
const keys = computed(() => held.value.map((one) => one.key))
const gone = computed(() => held.value.filter((one) => one.gone))
const goneKeys = computed(() => gone.value.map((one) => one.key))

function store(chosen: readonly string[]) {
  const values = new Map(held.value.map((one) => [one.key, one.value]))
  model.value = chosen.map((key) => (values.has(key) ? values.get(key) : key))
}
function storeSingle(chosen: string | null | undefined) {
  if (!chosen || !goneKeys.value.includes(chosen)) model.value = chosen || null
}

const offered = computed(() => [
  ...cfg.value.choices,
  ...gone.value.map(({ key, label }) => ({ value: key, label, mark: t('field.choice.unavailable') })),
])
const singleOptions = computed(() => (required.value ? offered.value : [{ label: '—', value: '' }, ...offered.value]))
const pickable = computed(() =>
  offered.value.map((one) => ({ ...one, disabled: atLimit.value && !keys.value.includes(one.value) })),
)

const max = computed(() => entryLimits(props.field).max)
const count = computed(() => (Array.isArray(model.value) ? model.value.length : held.value.length))
const limit = computed(() => limitState(count.value, max.value))
const atLimit = computed(() => cfg.value.multiple && (limit.value.full || limit.value.over))
const counter = computed(() => {
  if (!cfg.value.multiple) return undefined
  if (max.value !== undefined)
    return t(`field.choice.count_of_${pluralRule(lang.value, max.value)}`, { n: count.value, max: max.value })
  return t('field.choice.count', { n: held.value.length, total: offered.value.length })
})
const limitNote = computed(() => {
  if (!cfg.value.multiple || max.value === undefined) return undefined
  return limit.value.full
    ? t(`field.choice.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value })
    : undefined
})

const goneProblem = computed(() => notOffered(cfg.value.multiple))
const goneText = computed(() => {
  if (!gone.value.length) return undefined
  return viewOnly.value ? t(goneProblem.value.key) : validationText(t, lang.value, goneProblem.value)
})
const warning = computed(() =>
  goneText.value && props.gap ? besides(goneText.value, props.gap) : (goneText.value ?? props.gap),
)
const refusesValue = computed(
  () =>
    gone.value.length > 0 &&
    [t(goneProblem.value.key), ...serverRefusals(t, lang.value)].some((text) => props.error?.includes(text)),
)
const refusal = computed(() =>
  gone.value.length && serverRefusals(t, lang.value).includes(props.error ?? '') ? goneText.value : props.error,
)
const refusedWhole = computed(
  () =>
    !!refusal.value && (!refusesValue.value || validationParts(t, refusal.value).cause !== t(goneProblem.value.key)),
)
const marks = computed(() =>
  Object.fromEntries(
    goneKeys.value.map((key) => [key, refusesValue.value ? ('error' as const) : ('warning' as const)]),
  ),
)
const warningLabels = computed(() =>
  Object.fromEntries(goneKeys.value.map((key) => [key, t('field.choice.unavailable')])),
)

const options = useTemplateRef<HTMLElement>('options')
const removed = ref('')

function focusNear(at: number) {
  const controls = [...(options.value?.querySelectorAll<HTMLElement>('input, button') ?? [])]
  if (controls.some((control) => control === document.activeElement)) return
  ;[...controls.slice(at), ...controls.slice(0, at).reverse()].find((control) => !control.matches(':disabled'))?.focus()
}

function pick(chosen: string | string[] | null | undefined) {
  const kept = [chosen].flat()
  const at = offered.value.findIndex((one) => goneKeys.value.includes(one.value) && !kept.includes(one.value))
  const label = offered.value[at]?.label
  if (cfg.value.multiple) store(Array.isArray(chosen) ? chosen : [])
  else storeSingle(Array.isArray(chosen) ? null : chosen)
  if (label === undefined) return
  removed.value = ''
  void nextTick(() => {
    removed.value = t('sortList.removed', { label })
    focusNear(at)
  })
}

const sortItems = computed(() => held.value.map(({ key, label }) => ({ key, label })))
const remaining = computed(() => cfg.value.choices.filter((c) => !keys.value.includes(c.value)))
const addChoice = (value: string | null | undefined) => {
  if (value && !keys.value.includes(value) && !atLimit.value) store([...keys.value, value])
}
const moveChoice = (from: number, to: number) => {
  store(reorder(keys.value, from, to))
}
const removeChoice = (key: string) => {
  store(keys.value.filter((one) => one !== key))
}
</script>

<template>
  <UiField v-if="viewOnly && !cfg.multiple" :id="id" :label="name" :hint="hint" :error="refusal" :warning="warning">
    <template #default="f">
      <UiTextInput :model-value="held[0]?.label ?? ''" readonly v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else-if="viewOnly" :id="id" :label="name" :hint="hint" :error="refusal" :warning="warning">
    <template #default="f">
      <UiValueChips
        :class="f.class"
        :labels="held.map((one) => one.label)"
        :marks="held.map((one) => warningLabels[one.key])"
      />
    </template>
  </UiFieldset>
  <UiField
    v-else-if="!cfg.multiple && !cfg.buttons"
    :id="id"
    :label="name"
    :hint="hint"
    :error="refusal"
    :warning="warning"
    :required="required"
  >
    <template #default="f">
      <UiSelect
        :model-value="keys[0] ?? ''"
        :options="singleOptions"
        :placeholder="t('field.choice.placeholder')"
        :disabled="disabled"
        v-bind="f"
        @update:model-value="storeSingle"
      />
    </template>
  </UiField>
  <UiFieldset
    v-else-if="cfg.sortable"
    :id="id"
    :label="name"
    :hint="hint"
    :counter="counter"
    :counter-warning="cfg.multiple && limit.over"
    :error="refusal"
    :warning="warning"
    :note="limitNote"
    :required="required"
  >
    <template #default="f">
      <div class="field-choice-sort">
        <UiSortList
          :items="sortItems"
          :label="name"
          :disabled="disabled"
          reorderable
          removable
          :described-by="f['aria-describedby']"
          :invalid="!!error"
          :framed="refusedWhole && !remaining.length"
          :warnings="goneKeys"
          :warning-labels="warningLabels"
          :marks="marks"
          numbered
          @move="moveChoice"
          @remove="removeChoice"
        />
        <UiSelect
          v-if="remaining.length"
          :disabled="disabled || atLimit"
          :model-value="null"
          :options="remaining"
          :placeholder="t('field.choice.add')"
          :aria-label="t('field.choice.addTo', { name })"
          :aria-describedby="f['aria-describedby']"
          :aria-invalid="refusedWhole ? f['aria-invalid'] : undefined"
          :class="gap ? f.class : undefined"
          @update:model-value="addChoice"
        />
      </div>
    </template>
  </UiFieldset>
  <UiFieldset
    v-else
    :id="id"
    :label="name"
    :hint="hint"
    :counter="counter"
    :counter-warning="cfg.multiple && limit.over"
    :error="refusal"
    :warning="warning"
    :note="limitNote"
    :required="required"
  >
    <template #default="f">
      <div ref="options" class="field-choice-options">
        <UiButtonGroup
          v-if="cfg.buttons"
          :model-value="cfg.multiple ? keys : keys[0]"
          :options="pickable"
          :multiple="cfg.multiple"
          :block="!cfg.multiple"
          :disabled="disabled"
          v-bind="f"
          @update:model-value="pick"
        />
        <UiCheckboxGroup
          v-else
          :model-value="keys"
          :options="pickable"
          :disabled="disabled"
          v-bind="f"
          @update:model-value="pick"
        />
        <UiLiveStatus :message="removed" />
      </div>
    </template>
  </UiFieldset>
</template>

<style lang="scss" scoped>
.field-choice-options {
  display: contents;
}
.field-choice-sort {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
}
</style>
