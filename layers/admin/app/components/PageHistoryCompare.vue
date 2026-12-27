<script setup lang="ts">
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { useRevisionComparison, type ComparisonTarget } from '../composables/useRevisionComparison'
import { BLOCK_ALIASES_FIELD } from '../utils/block-fields'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import { diffValue } from '../utils/revision-value-diff'
import { useT } from '#kestrel-admin/composables/useT'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useValueNames } from '#kestrel-admin/composables/useValueNames'

const props = defineProps<{
  snapshot: Record<string, unknown> | null
  values: Record<string, unknown>
  emptyValues?: Record<string, unknown>
  fieldKeys: readonly string[]
  fieldLabels: Record<string, string>
  fieldDefs: Record<string, SerializedField>
  blocksField: string
  against: ComparisonTarget
  locale: string
  fromLabel: string
  toLabel: string
}>()
const { t, lang } = useT()

const { diff, absentFields, equalButAbsent, fieldChanges, blockEntries, aliasEntries } = useRevisionComparison({
  snapshot: () => props.snapshot,
  values: () => props.values,
  emptyValues: () => props.emptyValues,
  fieldKeys: () => props.fieldKeys,
  fieldLabels: () => props.fieldLabels,
  fieldDefs: () => props.fieldDefs,
  blocksField: () => props.blocksField,
  against: () => props.against,
  locale: () => props.locale,
})

const { schema } = useSchema()
const lookUp = useValueNames()
const contextOf = (name: string) => ({ name, lookUp, searched: schema.value?.search === true })

const aliasLabel = computed(() =>
  aliasEntries.value.length ? fieldChanges.value.find((entry) => entry.name === BLOCK_ALIASES_FIELD)?.label : undefined,
)
const fieldDiffs = computed(() =>
  fieldChanges.value.flatMap((entry) => {
    if (entry.name === BLOCK_ALIASES_FIELD && aliasLabel.value !== undefined) return []
    const value = diffValue(entry.field, props.snapshot?.[entry.name], props.values[entry.name])
    return value ? [{ ...entry, value }] : []
  }),
)

const blockPropLabel = (fields: Record<string, SerializedField>, name: string): string =>
  resolveLocalized(fields[name]?.label, lang.value) ?? humanizeFieldName(name)
</script>

<template>
  <div class="history-compare">
    <p class="history-compare__range">
      {{
        against === 'editor'
          ? t('revisions.differencesRangeEditor', { from: fromLabel })
          : t('revisions.differencesRange', { from: fromLabel, to: toLabel })
      }}
    </p>
    <p v-if="!snapshot" class="history-compare__muted">{{ t('revisions.noSnapshot') }}</p>
    <p v-else-if="diff?.equal && !equalButAbsent" class="history-compare__muted">
      {{ t('revisions.differencesNone') }}
    </p>
    <template v-else>
      <p v-if="!equalButAbsent" class="history-compare__legend">{{ t('revisions.differencesLegend') }}</p>
      <p v-if="absentFields.here" class="history-compare__muted">
        {{ t('revisions.differencesNotIn', { version: fromLabel, fields: absentFields.here }) }}
      </p>
      <p v-if="absentFields.other" class="history-compare__muted">
        {{ t('revisions.differencesNotIn', { version: toLabel, fields: absentFields.other }) }}
      </p>

      <section
        v-if="fieldDiffs.length || aliasLabel"
        class="history-compare__section"
        :aria-label="t('revisions.differencesFields')"
      >
        <h4 class="history-compare__heading">{{ t('revisions.differencesFields') }}</h4>
        <ul class="history-compare__list">
          <li v-for="entry in fieldDiffs" :key="entry.name" class="history-compare__item">
            <span class="history-compare__label">{{ entry.label }}</span>
            <KestrelPageHistoryValueDiff
              :diff="entry.value"
              :field="entry.field"
              :path="[entry.label]"
              :context="contextOf(entry.name)"
            />
          </li>
          <li v-if="aliasLabel" class="history-compare__item">
            <span class="history-compare__label">{{ aliasLabel }}</span>
            <ul class="history-compare__props">
              <li v-for="entry in aliasEntries" :key="entry.key" class="history-compare__prop">
                <span class="history-compare__prop-label">{{ entry.block }}</span>
                <KestrelPageHistoryValueDiff :diff="entry.value" />
              </li>
            </ul>
          </li>
        </ul>
      </section>

      <section
        v-if="blockEntries.length || diff?.blockContentChanged"
        class="history-compare__section"
        :aria-label="t('revisions.differencesBlocks')"
      >
        <h4 class="history-compare__heading">{{ t('revisions.differencesBlocks') }}</h4>
        <p v-if="diff && diff.blocksBefore !== diff.blocksAfter" class="history-compare__muted">
          {{ t('revisions.differencesBlockCount', { before: diff.blocksBefore, after: diff.blocksAfter }) }}
        </p>
        <ul v-if="blockEntries.length" class="history-compare__list">
          <li v-for="entry in blockEntries" :key="entry.key" class="history-compare__item">
            <span class="history-compare__label">{{ entry.dialogText }}</span>
            <ul v-if="entry.props.length" class="history-compare__props">
              <li v-for="prop in entry.props" :key="prop.name" class="history-compare__prop">
                <span class="history-compare__prop-label">{{ blockPropLabel(entry.fields, prop.name) }}</span>
                <KestrelPageHistoryValueDiff
                  :diff="prop.diff"
                  :field="entry.fields[prop.name]"
                  :path="[blockPropLabel(entry.fields, prop.name)]"
                  :context="{ lookUp }"
                />
              </li>
            </ul>
          </li>
        </ul>
        <p v-else class="history-compare__muted">{{ t('revisions.diffBlockContent') }}</p>
      </section>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.history-compare {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-12);
  min-width: 0;
}
.history-compare__range,
.history-compare__legend,
.history-compare__muted {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  overflow-wrap: anywhere;
}
.history-compare__legend,
.history-compare__muted {
  color: var(--k-text-secondary);
}
.history-compare__range {
  font-weight: var(--k-weight-medium);
}
.history-compare__section {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  min-width: 0;
}
.history-compare__heading {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-semibold);
}
.history-compare__list,
.history-compare__props {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--k-space-10);
}
.history-compare__props {
  margin-block-start: var(--k-space-4);
  padding-inline-start: var(--k-space-8);
  border-inline-start: var(--k-line) solid var(--k-border);
}
.history-compare__item,
.history-compare__prop {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  min-width: 0;
}
.history-compare__label {
  font-weight: var(--k-weight-medium);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  overflow-wrap: anywhere;
}
.history-compare__prop-label {
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
