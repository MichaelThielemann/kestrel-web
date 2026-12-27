<script setup lang="ts">
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conflictValuePair, type ValueContext } from '../utils/conflict-values'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import { removedItems } from '../utils/richtext/stored-note'
import { pluralRule } from '../utils/validation-text'
import CompareItems from './CompareItems.vue'
import type { ValueDiff } from '../utils/revision-value-diff'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{ diff: ValueDiff; field?: SerializedField; path?: readonly string[]; context?: ValueContext }>(),
  { path: () => [], context: () => ({}) },
)
const { t, lang } = useT()

const subFields = computed<Record<string, SerializedField>>(() => {
  const raw = props.field?.options?.fields
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
    ? Object.fromEntries(
        Object.entries(raw).filter(
          (entry): entry is [string, SerializedField] => typeof entry[1] === 'object' && entry[1] !== null,
        ),
      )
    : {}
})

const sides = computed(() =>
  props.diff.kind === 'value'
    ? conflictValuePair(t, lang.value, props.field, props.diff.before, props.diff.after, props.context)
    : null,
)
const unshown = computed(() =>
  props.diff.kind === 'value' && !props.diff.notStored && sides.value?.stored === sides.value?.mine
    ? sides.value?.difference
    : null,
)

const labelOf = (name: string): string =>
  resolveLocalized(subFields.value[name]?.label, lang.value) ?? humanizeFieldName(name)
const ROW_KEYS = {
  added: 'revisions.diffRowAdded',
  removed: 'revisions.diffRowRemoved',
  changed: 'revisions.diffRowChanged',
} as const
const itemLabel = (n: number): string => t('field.repeater.item_label', { n })
</script>

<template>
  <div class="value-diff">
    <KestrelUiFactList v-if="diff.notStored && diff.kind !== 'value'" labels="secondary">
      <dt>{{ t(diff.notStored === 'before' ? 'revisions.diffBefore' : 'revisions.diffAfter') }}</dt>
      <dd>{{ t('revisions.valueNotStored') }}</dd>
    </KestrelUiFactList>

    <template v-if="diff.kind === 'words'">
      <KestrelPageHistoryWords :ops="diff.ops" />
      <p v-if="diff.gone" class="value-diff__note">
        {{ t('revisions.diffGone', { items: removedItems(t, diff.gone) }) }}
      </p>
      <p v-if="diff.come" class="value-diff__note">
        {{ t('revisions.diffCome', { items: removedItems(t, diff.come) }) }}
      </p>
      <p v-if="diff.formattingOnly" class="value-diff__note">
        {{ t(diff.numberingOnly ? 'revisions.diffNumberingOnly' : 'revisions.diffFormattingOnly') }}
      </p>
    </template>

    <template v-else-if="diff.kind === 'value' && sides?.items.length && !diff.notStored">
      <KestrelUiFactList v-if="sides.difference" labels="secondary">
        <dt>{{ t('editor.conflictDiffersLabel') }}</dt>
        <dd>{{ sides.difference }}</dd>
      </KestrelUiFactList>
      <CompareItems
        :items="sides.items"
        :stored-label="t('revisions.diffBefore')"
        :mine-label="t('revisions.diffAfter')"
      />
    </template>

    <KestrelUiFactList v-else-if="diff.kind === 'value'" labels="secondary">
      <dt>{{ t('revisions.diffBefore') }}</dt>
      <dd class="value-diff__text">
        {{ diff.notStored === 'before' ? t('revisions.valueNotStored') : sides?.stored }}
      </dd>
      <dt>{{ t('revisions.diffAfter') }}</dt>
      <dd class="value-diff__text">{{ diff.notStored === 'after' ? t('revisions.valueNotStored') : sides?.mine }}</dd>
      <template v-if="unshown">
        <dt>{{ t('editor.conflictDiffersLabel') }}</dt>
        <dd>{{ unshown }}</dd>
      </template>
    </KestrelUiFactList>

    <template v-else>
      <ol class="value-diff__rows">
        <li v-for="row in diff.rows" :key="`${row.status}:${row.position}`" class="value-diff__row">
          <p v-if="path.length > 1" class="value-diff__row-path">{{ path.join(' › ') }}</p>
          <p class="value-diff__row-title">{{ t(ROW_KEYS[row.status], { n: row.position }) }}</p>
          <ul class="value-diff__fields">
            <li v-for="entry in row.fields" :key="entry.name" class="value-diff__field">
              <span class="value-diff__field-label">{{ labelOf(entry.name) }}</span>
              <PageHistoryValueDiff
                :diff="entry.diff"
                :field="subFields[entry.name]"
                :path="[...path, itemLabel(row.position), labelOf(entry.name)]"
                :context="{ lookUp: context.lookUp }"
              />
            </li>
          </ul>
        </li>
      </ol>
      <p v-if="diff.unchanged > 0" class="value-diff__note">
        {{
          t(
            pluralRule(lang, diff.unchanged) === 'one'
              ? 'revisions.diffRowsUnchanged_one'
              : 'revisions.diffRowsUnchanged',
            { n: diff.unchanged },
          )
        }}
      </p>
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
.value-diff__text {
  white-space: pre-line;
}
.value-diff__note {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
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
