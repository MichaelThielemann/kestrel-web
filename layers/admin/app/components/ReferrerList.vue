<script setup lang="ts">
import { computed, ref } from 'vue'
import { blockDefinitions } from '#kestrel/blocks'
import { uniquePages } from '../utils/media-removal'
import {
  fieldPathLabel,
  isMountField,
  referrerHref,
  referrerKey,
  referrerLocale,
  referrerLocalesLabel,
  type RecordRef,
} from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const LABELLED = 20

const props = defineProps<{ refs: RecordRef[]; limit?: number; label?: string; variant?: 'chips' | 'rows' }>()
const open = ref(false)
const pages = computed(() => uniquePages(props.refs).sort((a, b) => referrerKey(a).localeCompare(referrerKey(b))))
const labelled = computed(() =>
  props.limit === undefined || open.value ? pages.value : pages.value.slice(0, LABELLED),
)
const { collections } = useCollections()
const { displayOf, docOf, isLoading, canOpen } = useReferrerLabels(labelled)
const { t, lang } = useT()
const blocksByName = Object.fromEntries(blockDefinitions.map((block) => [block.name, block]))
const fieldsByKey = computed(() => {
  const found = new Map<string, Set<string>>()
  for (const ref of props.refs.filter((r) => r.type === 'settings'))
    found.set(referrerKey(ref), new Set([...(found.get(referrerKey(ref)) ?? []), ...ref.fields]))
  return found
})
function fieldName(r: RecordRef, field: string): string {
  if (isMountField(field)) return t('field.mounts.label')
  return fieldPathLabel(field, {
    fields: collections.value.find((c) => c.name === r.type)?.fields,
    doc: docOf(r),
    blocks: blocksByName,
    lang: lang.value,
    t,
    fallback: t('refs.fieldContent'),
  })
}
function nameOf(r: RecordRef): string {
  const names = [
    ...new Set([...(fieldsByKey.value.get(referrerKey(r)) ?? [])].map((field) => fieldName(r, field))),
  ].sort((a, b) => a.localeCompare(b))
  return names.length ? `${displayOf(r)} · ${names.join(', ')}` : displayOf(r)
}
const route = useRoute()
const { primary, locales: contentLocales } = useContentLocales()
const currentLocale = computed(() =>
  typeof route.query.locale === 'string' && route.query.locale !== '' ? route.query.locale : primary.value,
)
function hrefOf(r: RecordRef): string {
  const locale = referrerLocale(r, currentLocale.value, contentLocales.value)
  return referrerHref(r, collections.value, locale === undefined ? '' : `?locale=${encodeURIComponent(locale)}`)
}
const items = computed(() =>
  labelled.value
    .map((r) => ({
      loading: isLoading(r),
      key: referrerKey(r),
      label: nameOf(r),
      ...(isLoading(r) || canOpen(r) ? { to: hrefOf(r) } : {}),
      detail: referrerLocalesLabel(r),
      detailLabel: t('refs.locales'),
      ...(r.type === 'settings' ? { icon: 'settings' } : {}),
    }))
    .sort(
      (a, b) =>
        Number(a.loading) - Number(b.loading) ||
        a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }) ||
        a.key.localeCompare(b.key),
    )
    .map(({ loading: _loading, ...item }) => item),
)
</script>

<template>
  <KestrelUiReferenceList
    v-model:open="open"
    :items="items"
    :limit="limit"
    unfolds
    :label="label"
    :variant="variant"
    :extra="pages.length - labelled.length"
  />
</template>
