<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import UiField from '../ui/Field.vue'
import UiFieldset from '../ui/Fieldset.vue'
import UiSelect from '../ui/Select.vue'
import UiValueChips from '../ui/ValueChips.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiButtonGroup from '../ui/ButtonGroup.vue'
import UiCheckboxGroup from '../ui/CheckboxGroup.vue'
import UiSortList from '../ui/SortList.vue'
import { reorder } from '../../utils/reorder'
import { entryLimits, limitState } from '#kestrel-admin/utils/kestrel'
import { pluralRule } from '../../utils/validation-text'
import { resolveLocalized } from '../../utils/localized'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | string[] | null>()

const { t, lang } = useT()

const cfg = computed(() => {
  const field = props.field
  if (!fieldIs(field, 'choice')) return { choices: [] as { label: string; value: string }[], multiple: false, buttons: false, sortable: false }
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
const selectedLabels = computed(() => {
  const chosen = Array.isArray(model.value) ? model.value : typeof model.value === 'string' && model.value ? [model.value] : []
  return chosen.map((value) => cfg.value.choices.find((c) => c.value === value)?.label ?? value)
})

const single = computed<string | null>({
  get: () => (typeof model.value === 'string' ? model.value : ''),
  set: (v) => { model.value = v ? v : null },
})

const singleOptions = computed(() =>
  required.value ? cfg.value.choices : [{ label: '—', value: '' }, ...cfg.value.choices],
)
const multi = computed<string[]>({
  get: () => (Array.isArray(model.value) ? model.value : []),
  set: (v) => { model.value = v },
})

const max = computed(() => entryLimits(props.field).max)
const limit = computed(() => limitState(multi.value.length, max.value))
const atLimit = computed(() => limit.value.full || limit.value.over)
const counter = computed(() => {
  if (!cfg.value.multiple) return undefined
  if (max.value !== undefined) return t(`field.choice.count_of_${pluralRule(lang.value, max.value)}`, { n: multi.value.length, max: max.value })
  return t('field.choice.count', { n: multi.value.length - unavailable.value.length, total: cfg.value.choices.length })
})
const limitWarning = computed(() => {
  if (!cfg.value.multiple || max.value === undefined) return undefined
  if (limit.value.over) return t('field.choice.over_limit', { n: multi.value.length, max: max.value })
  return limit.value.full ? t(`field.choice.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value }) : undefined
})
const unavailable = computed(() => multi.value.filter((value) => !cfg.value.choices.some((c) => c.value === value)))
const pickable = computed(() => [
  ...cfg.value.choices.map((c) => ({ ...c, disabled: atLimit.value && !multi.value.includes(c.value) })),
  ...unavailable.value.map((value) => ({ label: value, value, badge: t('field.choice.unavailable') })),
])
const options = useTemplateRef<HTMLElement>('options')
let picked = false
function pick(chosen: string | string[] | null | undefined) {
  picked = true
  model.value = chosen
}
watch(unavailable, (now, before) => {
  if (picked && now.length < before.length) [...options.value?.querySelectorAll<HTMLElement>('input:enabled, button:enabled') ?? []].at(-1)?.focus()
  picked = false
}, { flush: 'post' })
const labelOf = (value: string) => cfg.value.choices.find((c) => c.value === value)?.label ?? value
const sortItems = computed(() => multi.value.map((value) => ({ key: value, label: labelOf(value) })))
const refusesValue = computed(() => [t('validation.invalidSelection'), t('validation.allowedValue')].some((text) => props.error?.includes(text)) && unavailable.value.length > 0)
const refusedWhole = computed(() => !!props.error && !refusesValue.value)
const marks = computed(() => Object.fromEntries(unavailable.value.map((value) => [value, refusesValue.value ? 'error' as const : 'warning' as const])))
const remaining = computed(() => cfg.value.choices.filter((c) => !multi.value.includes(c.value)))
const addChoice = (value: string | null | undefined) => {
  if (value && !multi.value.includes(value) && !atLimit.value) multi.value = [...multi.value, value]
}
const moveChoice = (from: number, to: number) => { multi.value = reorder(multi.value, from, to) }
const removeChoice = (value: string) => { multi.value = multi.value.filter((v) => v !== value) }
</script>

<template>
  <UiField v-if="viewOnly && !cfg.multiple" :id="id" :label="name" :hint="hint" :error="error">
    <template #default="f">
      <UiTextInput :model-value="selectedLabels[0] ?? ''" readonly v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else-if="viewOnly" :id="id" :label="name" :hint="hint" :error="error">
    <UiValueChips :labels="selectedLabels" />
  </UiFieldset>
  <UiField v-else-if="!cfg.multiple && !cfg.buttons" :id="id" :label="name" :hint="hint" :error="error" :warning="gap" :required="required">
    <template #default="f">
      <UiSelect v-model="single" :options="singleOptions" :placeholder="t('field.choice.placeholder')" :disabled="disabled" v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else-if="cfg.sortable" :id="id" :label="name" :hint="hint" :counter="counter" :counter-warning="!!limitWarning" :error="error" :warning="limitWarning ?? gap" :required="required">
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
          :warnings="unavailable"
          :marks="marks"
          numbered
          @move="moveChoice"
          @remove="removeChoice"
        >
          <template #meta="{ item }">
            <span v-if="unavailable.includes(item.key)" class="field-choice-sort__gone">{{ t('field.choice.unavailable') }}</span>
          </template>
        </UiSortList>
        <UiSelect
          v-if="remaining.length"
          :disabled="disabled || atLimit"
          :model-value="null"
          :options="remaining"
          :placeholder="t('field.choice.add')"
          :aria-label="t('field.choice.addTo', { name })"
          :aria-describedby="f['aria-describedby']"
          :aria-invalid="refusedWhole ? f['aria-invalid'] : undefined"
          :class="f.class"
          @update:model-value="addChoice"
        />
      </div>
    </template>
  </UiFieldset>
  <UiFieldset v-else :id="id" :label="name" :hint="hint" :counter="counter" :counter-warning="!!limitWarning" :error="error" :warning="limitWarning ?? gap" :required="required">
    <template #default="f">
      <div ref="options" class="field-choice-options">
        <UiButtonGroup
          v-if="cfg.buttons"
          :model-value="model"
          :options="pickable"
          :multiple="cfg.multiple"
          :block="!cfg.multiple"
          :disabled="disabled"
          v-bind="limit.full ? { ...f, class: undefined } : f"
          @update:model-value="pick"
        />
        <UiCheckboxGroup
          v-else
          :model-value="multi"
          :options="pickable"
          :disabled="disabled"
          v-bind="limit.full ? { ...f, class: undefined } : f"
          @update:model-value="pick"
        />
      </div>
    </template>
  </UiFieldset>
</template>

<style lang="scss" scoped>
.field-choice-options { display: contents; }
.field-choice-sort {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
}
.field-choice-sort__gone {
  flex: none;
  padding-inline: var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-warning-text);
}
</style>
