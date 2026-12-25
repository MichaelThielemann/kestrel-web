<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import { useT } from '#kestrel-admin/composables/useT'
import type { ResultRow } from '../utils/bulk-result'
import { isUnworded } from '../utils/display-text'

const props = withDefaults(defineProps<{ rows: readonly ResultRow[], left?: readonly Pick<ResultRow, 'id' | 'name' | 'to'>[], unloaded?: number, restores?: boolean }>(), { left: () => [], unloaded: 0, restores: false })

const { t } = useT()
const USED_ON_LIMIT = 3

const failed = computed(() => props.rows.map((row) => ({
  ...row,
  item: { key: row.id, label: row.name, ...(row.to === undefined ? {} : { to: row.to }) },
  tone: row.triable || row.written === true || row.unknown === true || isUnworded(row.reason) ? 'error' as const : 'warning' as const,
})))
const groups = computed(() => {
  const found = [
    { key: 'retry', heading: t('bulkJob.heading.retry'), rows: failed.value.filter((row) => row.triable) },
    { key: 'refused', heading: t('list.publishRefusedHeading'), rows: failed.value.filter((row) => !row.triable && row.written !== true && row.unknown !== true) },
    { key: 'unknown', heading: t('bulkJob.heading.unknown'), rows: failed.value.filter((row) => !row.triable && row.unknown === true) },
    { key: 'written', heading: t(props.restores ? 'bulkJob.heading.restored' : 'bulkJob.heading.written'), rows: failed.value.filter((row) => !row.triable && row.written === true) },
  ].filter((group) => group.rows.length > 0)
  return found.map((group) => ({ ...group, heading: group.key !== 'retry' || found.length > 1 || props.left.length > 0 ? group.heading : undefined }))
})
const waiting = computed(() => props.left.map((entry) => ({ key: entry.id, label: entry.name, ...(entry.to === undefined ? {} : { to: entry.to }) })))

const list = ref<HTMLElement | null>(null)
const track = () => [props.rows, props.left, props.unloaded]
const below = useHiddenBelow(list, '.bulk-result__row', track)
const moreBelow = useHiddenBelow(list, '.bulk-result__more', track)
const unseen = computed(() => below.value + props.unloaded)
</script>

<template>
  <div>
    <div ref="list" class="bulk-result">
      <section v-for="group in groups" :key="group.key" class="bulk-result__group">
        <h3 v-if="group.heading" class="bulk-result__heading">{{ group.heading }}</h3>
        <KestrelUiRowList>
          <li v-for="row in group.rows" :key="row.id" class="bulk-result__row">
            <KestrelUiReferenceList :items="[row.item]" />
            <KestrelUiNoteLine :tone="row.tone" size="sm" as="div" class="bulk-result__reason">
              <KestrelUiMessageLines :text="row.reason" :subject="row.name" />
            </KestrelUiNoteLine>
            <KestrelReferrerList v-if="row.refs?.length" class="bulk-result__reason" :refs="[...row.refs]" :limit="USED_ON_LIMIT" :label="row.refsLabel ?? t('media.remove.usedOn')" />
            <ul v-if="row.parts?.length" class="bulk-result__parts">
              <li v-for="part in row.parts" :key="part.id">
                <KestrelUiNoteLine :tone="isUnworded(part.reason) ? 'error' : 'warning'" size="sm" as="div" class="bulk-result__reason"><KestrelUiMessageLines :text="part.reason" :subject="row.name" /></KestrelUiNoteLine>
                <KestrelReferrerList v-if="part.refs?.length" class="bulk-result__reason" :refs="[...part.refs]" :limit="USED_ON_LIMIT" :label="part.refsLabel ?? t('media.remove.usedOn')" />
              </li>
            </ul>
          </li>
        </KestrelUiRowList>
      </section>
      <section v-if="waiting.length" class="bulk-result__group">
        <h3 class="bulk-result__heading">{{ t('bulkJob.heading.left') }}</h3>
        <KestrelUiRowList>
          <li v-for="entry in waiting" :key="entry.key" class="bulk-result__row"><KestrelUiReferenceList :items="[entry]" /></li>
        </KestrelUiRowList>
      </section>
      <div v-if="unloaded > 0" class="bulk-result__more"><slot name="more" /></div>
    </div>
    <p v-if="unseen > 0" class="bulk-result__below" :aria-hidden="unloaded === 0 || undefined">{{ t(below + moreBelow > 0 ? 'list.publishMore' : 'list.publishMoreUnloaded', { n: unseen }) }}</p>
  </div>
</template>

<style lang="scss" scoped>
.bulk-result {
  position: relative;
  max-block-size: min(40vh, 20rem);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.bulk-result__group + .bulk-result__group {
  margin-block-start: var(--k-space-12);
}

.bulk-result__heading {
  margin: 0 0 var(--k-space-6);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-medium);
  color: var(--k-text-secondary);
}

.bulk-result__row {
  padding-block: var(--k-space-6);
}

.bulk-result__reason {
  margin: var(--k-space-4) 0 0;
}

.bulk-result__parts {
  margin: 0;
  padding: 0 0 0 var(--k-space-16);
  list-style: none;
}

.bulk-result__more {
  margin-block-start: var(--k-space-8);
}

.bulk-result__below {
  margin: var(--k-space-6) 0 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
