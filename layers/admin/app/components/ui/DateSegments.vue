<script setup lang="ts">
import { computed, ref } from 'vue'
import { DateFieldInput } from 'reka-ui'
import { today } from '@internationalized/date'
import { dateSegments, segmentAttributes } from '../../utils/date-segment'
import { isDatePart, pastedDate, stepPart, typeDigit, type DatePart, type TypedDate } from '../../utils/date-typing'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ parts: TypedDate; locale: string; timeZone: string; locked: boolean }>()
const emit = defineEmits<{ type: [parts: TypedDate], refuse: [pasted: string] }>()
const { t } = useT()

const segments = computed(() => dateSegments(props.parts, props.locale, t))
const order = computed(() => segments.value.flatMap(({ part }) => (part === 'literal' ? [] : [part])))
const root = ref<HTMLElement | null>(null)
let fresh = true

function put(part: DatePart, text: string) {
  fresh = false
  emit('type', { ...props.parts, [part]: text })
}

function goOn(part: DatePart) {
  const next = order.value[order.value.indexOf(part) + 1]
  root.value?.querySelector<HTMLElement>(`[data-date-part="${next}"]`)?.focus()
}

function press(part: DatePart, key: string): boolean {
  const held = props.parts[part]
  if (/^\d$/.test(key)) {
    const { text, full } = typeDigit(part, fresh ? '' : held, key)
    put(part, text)
    if (full) goOn(part)
  } else if (key === 'Backspace') put(part, held.slice(0, -1))
  else if (key === 'ArrowUp' || key === 'ArrowDown') put(part, stepPart(part, props.parts, key === 'ArrowUp' ? 1 : -1, today(props.timeZone)))
  else if (/^[-./]$/.test(key)) {
    if (!fresh) goOn(part)
  } else return false
  return true
}

function onKeydown(event: KeyboardEvent) {
  const part = event.target instanceof HTMLElement ? event.target.dataset.datePart : undefined
  if (props.locked || event.isComposing || !isDatePart(part)) return
  if (event.ctrlKey || event.metaKey || event.altKey) {
    if (event.key.toLowerCase() === 'v') event.stopPropagation()
    return
  }
  if (!press(part, event.key)) return
  event.preventDefault()
  event.stopPropagation()
}

function onPaste(event: ClipboardEvent) {
  event.preventDefault()
  event.stopPropagation()
  const text = event.clipboardData?.getData('text/plain').trim() ?? ''
  if (props.locked || text === '') return
  const pasted = pastedDate(text, order.value)
  fresh = true
  if (pasted) emit('type', pasted)
  else emit('refuse', text)
}
</script>

<template>
  <span ref="root" class="ui-datepicker__segments" @keydown.capture="onKeydown" @paste="onPaste" @focusin="fresh = true">
    <DateFieldInput
      v-for="({ part, text }, at) in segments"
      :key="`${at}-${part}`"
      :part="part"
      v-bind="segmentAttributes(part, parts, locale, t)"
      class="ui-datepicker__segment"
    >{{ text }}</DateFieldInput>
  </span>
</template>
