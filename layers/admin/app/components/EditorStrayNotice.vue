<script setup lang="ts">
import { computed } from 'vue'
import { useAwaitedChange } from '../composables/useAwaitedChange'
import { useEditorFormContext } from '../utils/editor-form-context'
import { pluralRule } from '../utils/validation-text'
import { blockPointers } from '../utils/gap-marks'
import { strayPlaces } from '../utils/stray-note'
import { blocksOf } from '../utils/edit-form'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ kind: 'types' | 'values' }>()
const emit = defineEmits<{ jump: [pointer: string] }>()

const { t, lang } = useT()
const form = useEditorFormContext()

const strays = computed(() => form.strays?.value ?? [])
const schema = () => form.placeSchema?.() ?? { fields: form.fields.value, blocks: [] }
const placed = computed(() =>
  strayPlaces(t, lang.value, strays.value, form.values, schema(), form.strayTitle).map((entry) => ({
    key: entry.holder,
    gone: entry.gone,
    carrier: entry.holder.split('/')[1] ?? '',
    where: entry.place,
    text: entry.gone ? undefined : `: ${entry.items}`,
  })),
)
const types = computed(() => placed.value.filter(({ gone }) => gone))
const typesBlock = computed(() => form.writtenKeys?.value.includes(form.blocksField.value) !== false)
const typesLead = computed(() =>
  t(
    typesBlock.value
      ? `stray.type.lead.edited_${pluralRule(lang.value, types.value.length)}`
      : `stray.type.lead.stored_${pluralRule(lang.value, types.value.length)}`,
  ),
)
const values = computed(() => placed.value.filter(({ gone }) => !gone))

const after = useAwaitedChange(() => values.value.map(({ carrier }) => carrier))
const count = computed(() => strays.value.filter(({ kind }) => kind !== 'type').length)
const lead = computed(() =>
  t(
    after.value === undefined
      ? `stray.lead.edited_${pluralRule(lang.value, count.value)}`
      : `stray.lead.stored_${pluralRule(lang.value, count.value)}`,
    { after: after.value, n: count.value },
  ),
)

const missing = computed(() => form.missing?.parts.value ?? [])
const missingPlaces = computed(() =>
  strayPlaces(t, lang.value, missing.value, form.missing?.stored.value ?? {}, schema(), form.strayTitle).map(
    ({ holder, gone, place, items }) => {
      const id = missing.value.find((part) => part.holder === holder)?.block ?? null
      const [at] = id === null ? [] : blockPointers(blocksOf(form.values, form.blocksField.value), new Set([id]))
      return {
        key: holder,
        where: place,
        text: gone ? undefined : `: ${items}`,
        target: id === null ? holder.split('/').slice(0, 2).join('/') : at && `/${form.blocksField.value}${at}`,
        unreachable: id !== null && at === undefined,
      }
    },
  ),
)
</script>

<template>
  <KestrelEditorPlacesNotice
    v-if="kind === 'types'"
    :places="types"
    :open="types.length"
    :blocking="types.length > 0 && typesBlock"
    :lead="typesLead"
    :fix="types.length === 1 ? t('stray.type.fixHere') : t('stray.type.fix')"
    :cleared="t('stray.type.cleared')"
    stacked
    @jump="emit('jump', $event.key)"
  />
  <KestrelEditorPlacesNotice
    v-else
    :places="values"
    :open="values.length + missingPlaces.length"
    :lead="lead"
    :fix="t('stray.fix')"
    :cleared="t('stray.cleared')"
    @jump="emit('jump', $event.key)"
  />
  <KestrelEditorPlacesNotice
    v-if="kind === 'values'"
    :places="missingPlaces"
    :open="0"
    :lead="t(`stray.missing.lead_${pluralRule(lang, missing.length)}`, { n: missing.length })"
    :fix="t(form.missing?.undoable.value ? 'stray.missing.undo' : 'stray.fix')"
    cleared=""
    @jump="$event.target && emit('jump', $event.target)"
  />
</template>
