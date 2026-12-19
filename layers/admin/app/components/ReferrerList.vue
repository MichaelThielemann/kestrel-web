<script setup lang="ts">
import { computed } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { uniquePages } from '../utils/media-removal'
import { isMountReferrer, referrerHref, referrerKey, referrerLocale, referrerLocalesLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const LABELLED = 20

const props = defineProps<{ refs: ReferenceTo[]; limit?: number; label?: string }>()
const pages = computed(() => uniquePages(props.refs).sort((a, b) => referrerKey(a).localeCompare(referrerKey(b))))
const labelled = computed(() => (props.limit === undefined ? pages.value : pages.value.slice(0, LABELLED)))
const { collections } = useCollections()
const { displayOf } = useReferrerLabels(labelled)
const { t } = useT()
const mounted = computed(() => new Set(props.refs.filter(isMountReferrer).map(referrerKey)))
const nameOf = (r: ReferenceTo) => (mounted.value.has(referrerKey(r)) ? `${displayOf(r)} · ${t('field.mounts.label')}` : displayOf(r))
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
  <KestrelUiReferenceList :items="items" :limit="limit" :label="label" :extra="pages.length - labelled.length" />
</template>
