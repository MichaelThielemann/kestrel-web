<script setup lang="ts">
import { computed, inject } from 'vue'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useMediaNames } from '../composables/useMediaNames'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { editorFormContextKey } from '../utils/editor-form-context'
import { fieldLabel } from '../utils/field-label'
import { strayCopy, strayIds, strayLabel, strayNote } from '../utils/stray-note'
import type { StrayValue } from '../utils/stray-values'

const props = defineProps<{ parts: readonly StrayValue[]; disabled?: boolean }>()
const emit = defineEmits<{ remove: [stray: StrayValue] }>()

const { t, lang } = useT()
const viewOnly = useViewOnly()
const { blocks } = useBlocks()
const form = inject(editorFormContextKey, null)
const carrier = computed(() => String(props.parts[0]?.path[0] ?? ''))
const atBlock = computed(() => props.parts[0]?.at.length === 0)

const after = computed(() => {
  if (form?.writtenKeys?.value.includes(carrier.value) !== false) return undefined
  return carrier.value === form.blocksField.value ? t('stray.after.blocks') : t('stray.after.field', { field: fieldLabel(t, lang.value, carrier.value, form.fields.value[carrier.value]) })
})
const note = computed(() => strayNote(t, lang.value, props.parts, { atBlock: atBlock.value, after: after.value, viewed: viewOnly.value }))

const { names } = useMediaNames(() => strayIds(props.parts))
const values = computed(() => props.parts.map((part) => ({
  part,
  label: strayLabel(t, part),
  text: strayCopy(part, { t, lang: lang.value, fields: {}, blocksField: '', blocks: blocks.value, titleOf: (id) => names.value.get(id) ?? t('stray.reference') }),
})))
</script>

<template>
  <KestrelUiRemovalNotice :heading="note.title" :text="note.text" :harmless="viewOnly">
    <ul class="stray-values">
      <li v-for="value in values" :key="value.part.pointer" class="stray-values__entry">
        <div class="stray-values__head">
          <span class="stray-values__name">{{ value.label }}</span>
          <KestrelUiHintRemove v-if="value.part.kind !== 'type' && !viewOnly" :name="value.label" :disabled="disabled" @remove="emit('remove', value.part)" />
        </div>
        <KestrelUiCopyBox :text="value.text" :copy-label="value.text === t('stray.reference') ? undefined : t('stray.copy', { name: value.label })" :value="value.label" />
      </li>
    </ul>
  </KestrelUiRemovalNotice>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .stray-values {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  margin: var(--k-space-8) 0 0;
  padding: 0;
  list-style: none;

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--k-space-4) var(--k-space-8);
  }
  &__name {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-weight: var(--k-weight-semibold);
  }
}
</style>
