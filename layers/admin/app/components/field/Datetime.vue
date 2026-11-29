<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiTimeInput from '../ui/TimeInput.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'

const { t, lang } = useT()
const props = defineProps<FieldComponentProps>()

const model = defineModel<unknown>()

const cfg = computed(() => {
  const field = props.field
  if (!fieldIs(field, 'datetime')) return { precision: 'datetime' as const }
  return { precision: field.options?.precision ?? 'datetime' }
})
const required = computed(() => !!props.field.required)
const isTime = computed(() => cfg.value.precision === 'time')
const pickerPrecision = computed<'date' | 'datetime'>(() => (cfg.value.precision === 'date' ? 'date' : 'datetime'))

const pad = (n: number) => String(n).padStart(2, '0')

function toIso(ms: unknown): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null
  const d = new Date(ms)
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (cfg.value.precision === 'date') return date
  if (cfg.value.precision === 'time') return time
  return `${date}T${time}`
}

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null
  const p = cfg.value.precision

  const parsed = Date.parse(p === 'time' ? `1970-01-01T${iso}` : p === 'date' ? `${iso}T00:00` : iso)
  return Number.isNaN(parsed) ? null : parsed
}

const unreadable = computed(() => model.value != null && model.value !== '' && !(typeof model.value === 'number' && Number.isFinite(model.value)))

const single = computed<string | null>({
  get: () => toIso(model.value),
  set: (v) => { model.value = toMs(v) },
})
</script>

<template>
  <UiField :id="id" :label="name" :hint="unreadable ? t('field.datetime.unreadable') : undefined" :error="error" :required="required">
    <template #default="f">
      <UiTimeInput v-if="isTime" v-model="single" :disabled="disabled" v-bind="f" />
      <UiDatePicker
        v-else
        v-model="single"
        :precision="pickerPrecision"
        :disabled="disabled"
        :aria-label="name"
        :locale="lang"
        :describedby="f['aria-describedby']"
        :invalid="f['aria-invalid'] === 'true'"
        :required="!!f.required"
      />
    </template>
  </UiField>
</template>
