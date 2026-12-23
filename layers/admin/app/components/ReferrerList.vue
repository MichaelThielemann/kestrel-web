<script setup lang="ts">
import { computed } from 'vue'
import { blockDefinitions } from '#kestrel/blocks'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { uniquePages } from '../utils/media-removal'
import { fieldPathLabel, isMountField, referrerHref, referrerKey, referrerLocale, referrerLocalesLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const LABELLED = 20

const props = defineProps<{ refs: ReferenceTo[]; limit?: number; label?: string; variant?: 'chips' | 'rows' }>()
const pages = computed(() => uniquePages(props.refs).sort((a, b) => referrerKey(a).localeCompare(referrerKey(b))))
const labelled = computed(() => (props.limit === undefined ? pages.value : pages.value.slice(0, LABELLED)))
const { collections } = useCollections()
const { displayOf, docOf } = useReferrerLabels(labelled)
const { t, lang } = useT()
const blocksByName = Object.fromEntries(blockDefinitions.map((block) => [block.name, block]))
const fieldsByKey = computed(() => {
  const found = new Map<string, Set<string>>()
  for (const ref of props.refs.filter((r) => r.type === 'settings')) found.set(referrerKey(ref), new Set([...(found.get(referrerKey(ref)) ?? []), ...ref.fields]))
  return found
})
function fieldName(r: ReferenceTo, field: string): string {
  if (isMountField(field)) return t('field.mounts.label')
  return fieldPathLabel(field, { fields: collections.value.find((c) => c.name === r.type)?.fields, doc: docOf(r), blocks: blocksByName, lang: lang.value, t, fallback: t('refs.fieldContent') })
}
function nameOf(r: ReferenceTo): string {
  const names = [...new Set([...(fieldsByKey.value.get(referrerKey(r)) ?? [])].map((field) => fieldName(r, field)))].sort((a, b) => a.localeCompare(b))
  return names.length ? `${displayOf(r)} · ${names.join(', ')}` : displayOf(r)
}
const route = useRoute()
const { primary, locales: contentLocales } = useContentLocales()
const currentLocale = computed(() => (typeof route.query.locale === 'string' && route.query.locale !== '' ? route.query.locale : primary.value))
function hrefOf(r: ReferenceTo): string {
  const locale = referrerLocale(r, currentLocale.value, contentLocales.value)
  return referrerHref(r, collections.value, locale === undefined ? '' : `?locale=${encodeURIComponent(locale)}`)
}
const items = computed(() => labelled.value
  .map((r) => ({ key: referrerKey(r), label: nameOf(r), to: hrefOf(r), detail: referrerLocalesLabel(r), detailLabel: t('refs.locales'), ...(r.type === 'settings' ? { icon: 'settings' } : {}) }))
  .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }) || a.key.localeCompare(b.key)))
</script>

<template>
  <KestrelUiReferenceList :items="items" :limit="limit" :label="label" :variant="variant" :extra="pages.length - labelled.length" />
</template>
