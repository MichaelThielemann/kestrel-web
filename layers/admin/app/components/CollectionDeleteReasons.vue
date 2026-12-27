<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MOUNTS_FIELD } from '#kestrel-core/mount-path'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { BatchDeleteReport, BlockedEntry, UsedEntry } from '../utils/collection-ops'
import type { TrashListRow } from '../utils/collection-trash'
import { formatCount } from '../utils/count-format'
import { uniquePages } from '../utils/media-removal'
import { usesBeside } from '../utils/references'
import { collectionTypeLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import { shareReferrerReads } from '#kestrel-admin/composables/useReferrerLabels'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import KestrelCollectionDeleteReason from './CollectionDeleteReason.vue'

const props = defineProps<{
  report: BatchDeleteReport
  chosen?: number
  collection?: string
  nameOf?: (id: string) => string | undefined
  translationOnly?: boolean
  name?: string
  trash?: boolean
  changed?: boolean
}>()

const MOST_IN_FULL = 5
const STEP = 20
shareReferrerReads()
const { t, lang } = useT()
const { collections } = useCollections()

const blocked = computed(() => props.report.blocked.length)
const lead = computed(() => {
  if (props.translationOnly) return t('list.deleteAllBlocked')
  if (props.report.count === 1) return null
  if (blocked.value === props.report.count)
    return t('list.deleteBlockedAll', { n: formatCount(blocked.value, lang.value) })
  const total = formatCount(props.chosen ?? props.report.count, lang.value)
  return blocked.value === 1
    ? t('list.deleteReferrersWarnOne', { total })
    : t('list.deleteReferrersWarn', { n: formatCount(blocked.value, lang.value), total })
})

const several = computed(() => props.report.count > 1)
const rows = computed(() => several.value && props.collection !== undefined && blocked.value > 0)
const scrolls = computed(() => blocked.value > MOST_IN_FULL)
const drawn = ref(STEP)

type Mounts = BlockedEntry['mounts']
const mountNames = (mounts: Mounts): string =>
  [...new Set(mounts.map((m) => m.collection))]
    .map((name) =>
      collectionTypeLabel(
        collections.value.find((c) => c.name === name),
        name,
        lang.value,
      ),
    )
    .join(', ')
const mountRefs = (mounts: Mounts): ReferenceTo[] =>
  [...new Set(mounts.map((m) => m.type))].map((type) => ({ type, id: type, fields: [MOUNTS_FIELD] }))

function sectionsOf(entry: BlockedEntry) {
  const names = mountNames(entry.mounts)
  const counted = (key: string, refs: readonly ReferenceTo[]) => {
    const n = uniquePages(refs).length
    return t(`${key}_${pluralRule(lang.value, n)}`, { n: formatCount(n, lang.value) })
  }
  return [
    ...(entry.mounts.length
      ? [
          {
            key: 'mount',
            text: { message: t('list.deleteReasonMount', { names }), fix: t('list.deleteReasonMount.fix') },
            refs: mountRefs(entry.mounts),
          },
        ]
      : []),
    ...(entry.links.length
      ? [
          {
            key: 'link',
            text: { message: counted('list.deleteReasonLink', entry.links), fix: t('list.deleteReasonLink.fix') },
            refs: entry.links,
          },
        ]
      : []),
    ...(entry.children.length
      ? [
          {
            key: 'child',
            text: { message: counted('list.deleteReasonChild', entry.children), fix: t('list.deleteReasonChild.fix') },
            refs: entry.children,
          },
        ]
      : []),
    ...(entry.cascade
      ? [
          {
            key: 'cascade',
            text: {
              message: t('list.deleteReasonCascade', {
                cost: formatCount(entry.cascade.cost ?? 0, lang.value),
                limit: formatCount(entry.cascade.limit ?? 0, lang.value),
              }),
              fix: t('list.deleteReasonCascade.fix'),
            },
            refs: [],
          },
        ]
      : []),
    ...(entry.other
      ? [
          {
            key: 'other',
            text: { message: t('list.deleteReasonOther'), fix: t('list.deleteReasonOther.fix') },
            refs: entry.others,
          },
        ]
      : []),
  ]
}

const entries = computed(() =>
  props.report.blocked.slice(0, drawn.value).map((entry) => ({
    id: entry.id,
    title: props.nameOf?.(entry.id) ?? t('common.untitled'),
    sections: sectionsOf(entry),
  })),
)

const listEl = ref<HTMLElement | null>(null)
const below = useHiddenBelow(listEl, '.delete-reasons__entry', () => entries.value)
const hidden = computed(() => (rows.value && scrolls.value ? below.value + blocked.value - entries.value.length : 0))
watch(
  () => props.report,
  () => {
    drawn.value = STEP
  },
)
function drawMore() {
  if (rows.value && below.value < MOST_IN_FULL && entries.value.length < blocked.value) drawn.value += STEP
}
watch([below, entries], drawMore, { flush: 'post' })
onMounted(async () => {
  await nextTick()
  drawMore()
})

const plural = (key: string, n: number, params: Record<string, string> = {}): string =>
  t(`${key}_${pluralRule(lang.value, n)}`, { n: formatCount(n, lang.value), ...params })
const sentences = (...parts: (string | false)[]): string => parts.filter((part) => part !== false).join(' ')

function moreOf(refs: readonly ReferenceTo[], hidden: number): { more?: string } {
  const more = usesBeside(t, lang.value, { refs, total: uniquePages([...refs]).length + hidden, hidden })
  return more === undefined ? {} : { more }
}
const usedRow = ({ id, refs, hidden }: UsedEntry): TrashListRow => ({
  id,
  name: props.nameOf?.(id) ?? t('common.untitled'),
  refs,
  ...moreOf(refs, hidden),
})

function usedSection() {
  const { broken: refs, brokenHidden: unread = 0, brokenByPlace: byPlace = 0, used = [] } = props.report
  const n = uniquePages(refs).length + unread
  if (n === 0)
    return props.changed === true && byPlace > 0
      ? [{ key: 'place', text: plural('list.deleteUsedByPlaceOnly', byPlace), refs: [] }]
      : []
  if (several.value)
    return [
      {
        key: 'broken',
        text: sentences(
          plural('list.deleteUsedUnnamed', n),
          t('list.deleteUsedEffect'),
          props.trash === true && t('list.deleteUsedRestore'),
        ),
        ...(used.length > 0 ? { refs: [], used: used.map(usedRow) } : { refs }),
      },
    ]
  const all =
    props.name === undefined
      ? plural('list.deleteUsedUnnamed', n + byPlace)
      : plural('list.deleteUsed', n + byPlace, { name: props.name })
  const lead = byPlace === 0 ? all : `${all.replace(/\.$/, '')}, ${plural('list.deleteUsedByPlace', byPlace)}`
  return [
    {
      key: 'broken',
      text: sentences(lead, t('list.deleteUsedEffect'), props.trash === true && t('list.deleteUsedRestore')),
      refs,
      ...moreOf(refs, unread),
    },
  ]
}

function losingSection() {
  const { losing } = props.report
  if (losing === undefined) return []
  const lead =
    losing.total === undefined || losing.total === 0
      ? t('list.deleteLosingBelow')
      : plural('list.deleteLosing', losing.total)
  const mounted = losing.mounts.length > 0 && t('list.deleteLosingMounts', { names: mountNames(losing.mounts) })
  return [
    {
      key: 'losing',
      text: {
        message: sentences(lead, mounted, props.trash === true && t('list.deleteLosingRestore')),
        fix: t('list.deleteLosing.fix'),
      },
      refs: [...mountRefs(losing.mounts), ...losing.children],
    },
  ]
}

function unknownSection() {
  const refs = props.report.unknown
  const n = uniquePages(refs).length
  return n === 0 ? [] : [{ key: 'unknown', text: plural('list.deleteRefsUndecided', n), refs }]
}

function addressSections() {
  const { home, redirects = [], addressesUnread: unread } = props.report
  return [
    ...(home === true ? [{ key: 'home', text: t('list.deleteHome'), refs: [] }] : []),
    ...(redirects.length > 0
      ? [
          {
            key: 'redirects',
            text: plural('list.deleteRedirects', redirects.length, { from: redirects.join(', ') }),
            refs: [],
          },
        ]
      : []),
    ...(unread === undefined
      ? []
      : [
          {
            key: 'addresses',
            text: { message: t(`list.deleteAddressesUnread.${unread}`), fix: t('list.deleteRefsUnverified.fix') },
            refs: [],
          },
        ]),
  ]
}

const warnings = computed(
  (): { key: string; text: DisplayText; refs: ReferenceTo[]; more?: string; used?: TrashListRow[] }[] => [
    ...addressSections(),
    ...losingSection(),
    ...usedSection(),
    ...unknownSection(),
  ],
)
</script>

<template>
  <KestrelUiAlert v-if="blocked || warnings.length" variant="warning" live="off" class="delete-reasons">
    <p v-if="blocked && lead" role="alert">{{ lead }}</p>
    <template v-if="!rows">
      <KestrelCollectionDeleteReason
        v-for="section in entries[0]?.sections ?? []"
        :key="section.key"
        :data-reason="section.key"
        :text="section.text"
        :refs="section.refs"
        :spoken="!lead"
      />
    </template>
    <div v-else ref="listEl" class="delete-reasons__entries" :class="{ 'delete-reasons__entries--many': scrolls }">
      <KestrelUiRowList>
        <li v-for="entry in entries" :key="entry.id" class="delete-reasons__entry">
          <KestrelUiProgressRow :title="entry.title" tone="warning">
            <template #title
              ><KestrelRecordName :name="entry.title"><KestrelUiBreakableText :text="entry.title" /></KestrelRecordName
            ></template>
            <template #details>
              <KestrelCollectionDeleteReason
                v-for="section in entry.sections"
                :key="section.key"
                :data-reason="section.key"
                :text="section.text"
                :refs="section.refs"
              />
            </template>
          </KestrelUiProgressRow>
        </li>
      </KestrelUiRowList>
    </div>
    <p v-if="hidden > 0" class="delete-reasons__more" aria-hidden="true">
      {{ t('list.publishMore', { n: formatCount(hidden, lang) }) }}
    </p>
    <KestrelCollectionDeleteReason
      v-for="(section, i) in warnings"
      :key="section.key"
      :data-reason="section.key"
      :text="section.text"
      :refs="section.refs"
      :more="section.more"
      :used="section.used"
      :folded="several"
      :spoken="!blocked && i === 0"
    />
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.delete-reasons {
  p {
    margin: 0;
  }
}

.delete-reasons__entries {
  margin-block-start: var(--k-space-8);
}

.delete-reasons__entries--many {
  @include mixins.result-list;
}

.delete-reasons .delete-reasons__more {
  margin-block-start: var(--k-space-6);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}

.delete-reasons__entry :deep(.ui-progress-row__title) {
  white-space: normal;
}
.delete-reasons__entry :deep(.record-name) {
  font-weight: var(--k-weight-semibold);
}
</style>
