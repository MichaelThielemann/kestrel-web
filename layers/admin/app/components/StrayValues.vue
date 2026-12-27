<script setup lang="ts">
import { computed, inject } from 'vue'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useAwaitedChange } from '../composables/useAwaitedChange'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { editorFormContextKey } from '../utils/editor-form-context'
import { copiedNames, isUnnamed, strayCopy, strayLabel, strayNote } from '../utils/stray-note'
import type { StrayValue } from '../utils/stray-values'

const props = defineProps<{ parts: readonly StrayValue[]; disabled?: boolean; field?: string }>()
const emit = defineEmits<{ remove: [stray: StrayValue] }>()

const { t, lang } = useT()
const viewOnly = useViewOnly()
const { blocks } = useBlocks()
const form = inject(editorFormContextKey, null)
const carrier = computed(() => String(props.parts[0]?.path[0] ?? ''))
const atBlock = computed(() => props.parts[0]?.at.length === 0)

const after = useAwaitedChange(() => [carrier.value])
const note = computed(() =>
  strayNote(t, lang.value, props.parts, {
    atBlock: atBlock.value,
    after: after.value,
    viewed: viewOnly.value,
    field: props.field,
  }),
)

const written = (part: StrayValue, nameOf: ((id: string) => string | undefined) | undefined) =>
  strayCopy(part, {
    t,
    lang: lang.value,
    fields: {},
    blocksField: '',
    blocks: blocks.value,
    titleOf: (id) => nameOf?.(id) ?? t('stray.reference'),
  })

const values = computed(() =>
  props.parts.map((part) => {
    const copyNameOf = (id: string) => form?.strayCopyName?.(id)
    return {
      part,
      label: strayLabel(t, part),
      text: written(part, form?.strayTitle),
      copy: copiedNames(part, copyNameOf) ?? written(part, copyNameOf),
      known: !isUnnamed(part, copyNameOf),
    }
  }),
)
</script>

<template>
  <KestrelUiRemovalNotice :heading="note.title" :text="note.text" :harmless="viewOnly">
    <ul class="stray-values">
      <li v-for="value in values" :key="value.part.pointer" class="stray-values__entry">
        <div class="stray-values__head">
          <span class="stray-values__name">{{ value.label }}</span>
          <KestrelUiHintRemove
            v-if="value.part.kind !== 'type' && !viewOnly"
            :name="value.label"
            :disabled="disabled"
            @remove="emit('remove', value.part)"
          />
        </div>
        <KestrelUiCopyBox
          :text="value.text"
          :copy-label="value.known ? t('stray.copy', { name: value.label }) : undefined"
          :copy-text="value.copy"
          :value="value.label"
        />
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
