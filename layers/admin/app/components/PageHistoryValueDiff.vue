<script setup lang="ts">
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conflictValueText } from '../utils/conflict-values'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import { pluralRule } from '../utils/validation-text'
import type { ValueDiff } from '../utils/revision-value-diff'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{ diff: ValueDiff; field?: SerializedField; path?: readonly string[] }>(), { path: () => [] })
const { t, lang } = useT()

const subFields = computed<Record<string, SerializedField>>(() => {
  const raw = props.field?.options?.fields
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, SerializedField] => typeof entry[1] === 'object' && entry[1] !== null)) : {}
})

const labelOf = (name: string): string => resolveLocalized(subFields.value[name]?.label, lang.value) ?? humanizeFieldName(name)
const ROW_KEYS = { added: 'revisions.diffRowAdded', removed: 'revisions.diffRowRemoved', changed: 'revisions.diffRowChanged' } as const
const itemLabel = (n: number): string => t('field.repeater.item_label', { n })
</script>

<template>
  <div class="value-diff">
    <template v-if="diff.kind === 'words'">
      <KestrelPageHistoryWords :ops="diff.ops" />
      <p v-if="diff.formattingOnly" class="value-diff__note">{{ t('revisions.diffFormattingOnly') }}</p>
    </template>

    <dl v-else-if="diff.kind === 'value'" class="value-diff__pair">
      <dt>{{ t('revisions.diffBefore') }}</dt>
      <dd>{{ conflictValueText(t, lang, field, diff.before) }}</dd>
      <dt>{{ t('revisions.diffAfter') }}</dt>
      <dd>{{ conflictValueText(t, lang, field, diff.after) }}</dd>
    </dl>

    <template v-else>
      <ol class="value-diff__rows">
        <li v-for="row in diff.rows" :key="`${row.status}:${row.position}`" class="value-diff__row">
          <p v-if="path.length > 1" class="value-diff__row-path">{{ path.join(' › ') }}</p>
          <p class="value-diff__row-title">{{ t(ROW_KEYS[row.status], { n: row.position }) }}</p>
          <ul class="value-diff__fields">
            <li v-for="entry in row.fields" :key="entry.name" class="value-diff__field">
              <span class="value-diff__field-label">{{ labelOf(entry.name) }}</span>
              <PageHistoryValueDiff :diff="entry.diff" :field="subFields[entry.name]" :path="[...path, itemLabel(row.position), labelOf(entry.name)]" />
            </li>
          </ul>
        </li>
      </ol>
      <p v-if="diff.unchanged > 0" class="value-diff__note">{{ t(pluralRule(lang, diff.unchanged) === 'one' ? 'revisions.diffRowsUnchanged_one' : 'revisions.diffRowsUnchanged', { n: diff.unchanged }) }}</p>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.value-diff {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  min-width: 0;
}
.value-diff__note {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.value-diff__pair {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--k-space-2) var(--k-space-8);
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  dt { color: var(--k-text-secondary); }
  dd { margin: 0; overflow-wrap: anywhere; }
}
.value-diff__rows,
.value-diff__fields {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
}
.value-diff__row {
  border-inline-start: var(--k-line) solid var(--k-border);
  padding-inline-start: var(--k-space-8);
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  min-width: 0;
}
.value-diff__row-title {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
}
.value-diff__row-path {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  overflow-wrap: anywhere;
}
.value-diff__field {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-2);
  min-width: 0;
}
.value-diff__field-label {
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
