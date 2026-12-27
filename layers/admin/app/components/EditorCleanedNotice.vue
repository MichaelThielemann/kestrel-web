<script setup lang="ts">
import { computed } from 'vue'
import { useAwaitedChange } from '../composables/useAwaitedChange'
import { useEditorFormContext } from '../utils/editor-form-context'
import { inFormOrder, placeName } from '../utils/gap-places'
import { cleanedFix, removedItems } from '../utils/richtext/stored-note'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const emit = defineEmits<{ jump: [pointer: string] }>()

const { t, lang } = useT()
const form = useEditorFormContext()

const schema = computed(() => form.placeSchema?.() ?? { fields: form.fields.value, blocks: [] })
const texts = computed(() =>
  inFormOrder(form.cleaned?.value ?? [], ({ pointer }) => pointer, form.values, schema.value, lang.value, t),
)
const places = computed(() =>
  texts.value.map(({ pointer, loss }) => ({
    key: pointer,
    where: placeName(pointer, form.values, schema.value, lang.value, t),
    text: `: ${removedItems(t, loss)}`,
  })),
)
const after = useAwaitedChange(() => texts.value.map(({ pointer }) => pointer.split('/')[1] ?? ''))
const lead = computed(() =>
  t(
    after.value === undefined
      ? `cleaned.lead.edited_${pluralRule(lang.value, places.value.length)}`
      : `cleaned.lead.stored_${pluralRule(lang.value, places.value.length)}`,
    { after: after.value, n: places.value.length },
  ),
)
</script>

<template>
  <KestrelEditorPlacesNotice
    :places="places"
    :open="places.length"
    :lead="lead"
    :fix="
      cleanedFix(
        t,
        texts.map(({ loss }) => loss),
        form.blocksField.value !== '',
      )
    "
    :cleared="t('cleaned.cleared')"
    @jump="emit('jump', $event.key)"
  />
</template>
