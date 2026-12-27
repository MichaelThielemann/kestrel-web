<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import { shareReferrerReads } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'
import type { ResultRow, WaitingRow } from '../utils/bulk-result'
import { isUnworded, messageOf } from '../utils/display-text'

const props = withDefaults(
  defineProps<{
    rows: readonly ResultRow[]
    left?: readonly WaitingRow[]
    unloaded?: number
    restores?: boolean
    headed?: boolean
  }>(),
  { left: () => [], unloaded: 0, restores: false, headed: false },
)

const { t } = useT()
const USED_ON_LIMIT = 3
shareReferrerReads()

const itemOf = ({ id, name, to, icon }: WaitingRow) => ({
  key: id,
  label: name,
  ...(to === undefined ? {} : { to }),
  ...(icon === undefined ? {} : { icon }),
})
const notRun = computed(() => props.rows.filter((row) => row.notRun === true))
const skippedRows = computed(() => notRun.value.map(itemOf))
const reasons = computed(() => [...new Map(notRun.value.map((row) => [messageOf(row.reason), row.reason])).values()])
const failed = computed(() =>
  props.rows
    .filter((row) => row.notRun !== true)
    .map((row) => ({
      ...row,
      item: itemOf(row),
      tone:
        !row.parts?.length && (row.triable || row.written === true || row.unknown === true || isUnworded(row.reason))
          ? ('error' as const)
          : ('warning' as const),
    })),
)
const groups = computed(() => {
  const again = (row: ResultRow) => row.triable || row.again === true
  const settled = failed.value.filter((row) => !again(row))
  const found = [
    { key: 'retry', heading: t('bulkJob.heading.retry'), rows: failed.value.filter(again) },
    {
      key: 'refused',
      heading: t('list.publishRefusedHeading'),
      rows: settled.filter((row) => row.written !== true && row.unknown !== true),
    },
    { key: 'unknown', heading: t('bulkJob.heading.unknown'), rows: settled.filter((row) => row.unknown === true) },
    {
      key: 'written',
      heading: t(props.restores ? 'bulkJob.heading.restored' : 'bulkJob.heading.written'),
      rows: settled.filter((row) => row.written === true),
    },
  ].filter((group) => group.rows.length > 0)
  return found.map((group) => ({
    ...group,
    heading:
      group.key !== 'retry' || props.headed || found.length > 1 || props.left.length > 0 || notRun.value.length > 0
        ? group.heading
        : undefined,
  }))
})
const waiting = computed(() => props.left.map(itemOf))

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
              <KestrelUiMessageLines :text="row.reason" :subject="row.name">
                <template v-if="row.refs?.length" #facts
                  ><KestrelReferrerList
                    :refs="[...row.refs]"
                    :limit="USED_ON_LIMIT"
                    :label="row.refsLabel ?? t('media.remove.usedOn')"
                /></template>
              </KestrelUiMessageLines>
            </KestrelUiNoteLine>
            <KestrelBulkResultParts v-if="row.parts?.length" :parts="row.parts" :subject="row.name" />
          </li>
        </KestrelUiRowList>
      </section>
      <section v-if="notRun.length" class="bulk-result__group" data-test="bulk-not-run">
        <h3 v-if="headed || groups.length || left.length" class="bulk-result__heading">
          {{ t('bulkJob.heading.left') }}
        </h3>
        <KestrelUiNoteLine
          v-for="reason in reasons"
          :key="messageOf(reason)"
          tone="warning"
          size="sm"
          as="div"
          class="bulk-result__why"
          ><KestrelUiMessageLines :text="reason"
        /></KestrelUiNoteLine>
        <KestrelUiRowList>
          <li v-for="entry in skippedRows" :key="entry.key" class="bulk-result__row">
            <slot name="entry" :id="entry.key"><KestrelUiReferenceList :items="[entry]" /></slot>
          </li>
        </KestrelUiRowList>
      </section>
      <section v-if="waiting.length" class="bulk-result__group">
        <h3 class="bulk-result__heading">{{ t('bulkJob.heading.left') }}</h3>
        <KestrelUiRowList>
          <li v-for="entry in waiting" :key="entry.key" class="bulk-result__row">
            <KestrelUiReferenceList :items="[entry]" />
          </li>
        </KestrelUiRowList>
      </section>
      <div v-if="unloaded > 0" class="bulk-result__more"><slot name="more" /></div>
    </div>
    <p v-if="unseen > 0" class="bulk-result__below" :aria-hidden="unloaded === 0 || undefined">
      {{ t(below + moreBelow > 0 ? 'list.publishMore' : 'list.publishMoreUnloaded', { n: unseen }) }}
    </p>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.bulk-result {
  @include mixins.result-list;
}

.bulk-result__group + .bulk-result__group {
  margin-block-start: var(--k-space-12);
}

.bulk-result__heading {
  @include mixins.result-heading;
}

.bulk-result__row {
  padding-block: var(--k-space-6);
}

.bulk-result__row:first-child {
  padding-block-start: 0;
}

.bulk-result__reason {
  margin: var(--k-space-4) 0 0;
}

.bulk-result__why {
  margin: 0 0 var(--k-space-6);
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
