<script setup lang="ts">
import { kestrelLayouts } from '#kestrel/layouts'
import type { FieldDef, LayoutNode } from '#kestrel-admin/types/kestrel'
import type { PageSeo } from '#kestrel-admin/types/api'
import { layoutSelectOptions } from '#kestrel-core/app/utils/layouts'
import { splitLayoutAfter } from '../utils/layout-split'
import { pathPreviewKey } from '../composables/usePathPreview'
import { startPageAt } from '../utils/edit-form'
import { editorFormContextKey } from '../utils/editor-form-context'
import type { FieldSource } from '../utils/field-source'
import type { RowErrorMap } from '../utils/row-errors'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  fields: Record<string, FieldDef>

  fieldLayout?: LayoutNode[]
  seoFields?: string[]
  values: Record<string, unknown>
  errors: Record<string, string>
  gaps?: Record<string, string>
  rowErrors?: Record<string, RowErrorMap>
  rowGaps?: Record<string, RowErrorMap>
  locale: string
  seo?: boolean
  seoLocalized?: boolean
  layoutField?: boolean
  disabled?: boolean
  locked?: readonly string[]
}>()
const emit = defineEmits<{ update: [name: string, value: unknown] }>()
const { t } = useT()

const seoFieldsLayout = computed<LayoutNode[]>(() =>
  (props.seoFields ?? []).map((name) => ({ kind: 'row', fields: [name], tracks: [1] })),
)

const storedLayout = computed(() => {
  const raw = typeof props.values.layout === 'string' ? props.values.layout.trim() : ''
  return raw === 'default' ? '' : raw
})
const layoutUnknown = computed(() => storedLayout.value !== '' && !kestrelLayouts.includes(storedLayout.value))
const layoutOptions = computed(() => {
  const options = layoutSelectOptions(kestrelLayouts, t('pageSettings.layoutDefault'))
  return layoutUnknown.value ? [...options, { label: storedLayout.value, value: storedLayout.value }] : options
})
const showLayout = computed(() => !!props.layoutField && (kestrelLayouts.length > 1 || layoutUnknown.value))
const layoutSplit = computed(() => splitLayoutAfter(props.fieldLayout ?? [], ['slug', 'status']))
const viewOnly = useViewOnly()
const layoutLabel = computed(
  () => layoutOptions.value.find((o) => o.value === storedLayout.value)?.label ?? storedLayout.value,
)
const form = inject(editorFormContextKey, null)
const fieldSource = computed<FieldSource | undefined>(() => {
  const source = form?.translationSource?.value
  const copy = form?.copyFromSource
  return source && copy
    ? {
        locale: source.locale,
        values: source.doc,
        copy,
        ...(form?.emptyTranslation ? { empty: form.emptyTranslation } : {}),
      }
    : undefined
})
const stringOf = (record: object, key: string) => {
  const value: unknown = Object.entries(record).find(([name]) => name === key)?.[1]
  return typeof value === 'string' ? value : undefined
}
const seoSource = computed(() => {
  const source = form?.translationSource?.value
  const seo: unknown = source?.doc.seo
  return source && props.seoLocalized
    ? {
        locale: source.locale,
        seo:
          typeof seo === 'object' && seo !== null
            ? { title: stringOf(seo, 'title'), description: stringOf(seo, 'description') }
            : undefined,
      }
    : undefined
})
const paths = inject(pathPreviewKey, null)
const previewPath = computed(() => paths?.preview.value?.path || undefined)
const unaddressed = computed(
  () =>
    (typeof props.values.slug !== 'string' || !props.values.slug.trim()) &&
    startPageAt(form?.startPage?.value, props.values) === undefined,
)
</script>

<template>
  <KestrelFieldDatetimeZoneNotice :fields="fields" />

  <KestrelFieldLayout
    :layout="layoutSplit[0]"
    :fields="fields"
    :values="values"
    :errors="errors"
    :gaps="gaps"
    :row-errors="rowErrors"
    :row-gaps="rowGaps"
    :locale="locale"
    :disabled="disabled"
    :source="fieldSource"
    :locked="locked"
    @update="(name, value) => emit('update', name, value)"
  />

  <KestrelUiField
    v-if="showLayout"
    :label="t('pageSettings.layoutLabel')"
    :hint="t('pageSettings.layoutHint')"
    :error="layoutUnknown ? t('pageSettings.layoutMissing', { name: storedLayout }) : null"
  >
    <template #default="f">
      <KestrelUiTextInput v-if="viewOnly" :model-value="layoutLabel" readonly v-bind="f" />
      <KestrelUiSelect
        v-else
        :model-value="storedLayout"
        :options="layoutOptions"
        :disabled="disabled"
        v-bind="f"
        @update:model-value="(v) => emit('update', 'layout', v ? v : null)"
      />
    </template>
  </KestrelUiField>

  <KestrelFieldLayout
    v-if="layoutSplit[1].length"
    :layout="layoutSplit[1]"
    :fields="fields"
    :values="values"
    :errors="errors"
    :gaps="gaps"
    :row-errors="rowErrors"
    :row-gaps="rowGaps"
    :locale="locale"
    :disabled="disabled"
    :source="fieldSource"
    :locked="locked"
    @update="(name, value) => emit('update', name, value)"
  />

  <KestrelSeoFields
    v-if="seo"
    :value="(values.seo as PageSeo | null) ?? {}"
    :page-title="(values.title as string | null) ?? ''"
    :slug="(values.slug as string | null) ?? ''"
    :path="previewPath"
    :unaddressed="unaddressed"
    :locale="locale"
    :localized="seoLocalized"
    :disabled="disabled"
    :source="seoSource"
    @update="(v) => emit('update', 'seo', v)"
  >
    <KestrelFieldLayout
      v-if="seoFields?.length"
      :layout="seoFieldsLayout"
      :fields="fields"
      :values="values"
      :errors="errors"
      :gaps="gaps"
      :row-errors="rowErrors"
      :row-gaps="rowGaps"
      :locale="locale"
      :disabled="disabled"
      :source="fieldSource"
      @update="(name, value) => emit('update', name, value)"
    />
  </KestrelSeoFields>
</template>
