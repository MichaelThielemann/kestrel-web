<script setup lang="ts">
import { computed, ref } from 'vue'
import { DateFieldInput } from 'reka-ui'
import { today } from '@internationalized/date'
import { dateSegments, segmentAttributes } from '../../utils/date-segment'
import { isDatePart, pastedClock, pastedDate, stepPart, typeDigit, type DatePart, type TypedDate } from '../../utils/date-typing'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ parts: TypedDate; locale: string; timeZone: string; locked: boolean; timed?: boolean }>()
const emit = defineEmits<{ type: [parts: TypedDate], refuse: [pasted: string], time: [typed?: string] }>()
const { t } = useT()

const segments = computed(() => dateSegments(props.parts, props.locale, t))
const order = computed(() => segments.value.flatMap(({ part }) => (part === 'literal' ? [] : [part])))
const root = ref<HTMLElement | null>(null)
let last: 'entered' | 'stepped' | 'typed' = 'entered'

function put(part: DatePart, text: string, by: 'stepped' | 'typed') {
  last = by
  emit('type', { ...props.parts, [part]: text })
}

const focus = (part: DatePart | undefined) => root.value?.querySelector<HTMLElement>(`[data-date-part="${part}"]`)?.focus()

function goOn(part: DatePart, key?: string) {
  const next = order.value[order.value.indexOf(part) + 1]
  if (next) focus(next)
  else if (props.timed && key !== undefined && /[\s,]/.test(key)) emit('time')
}

function press(part: DatePart, key: string): boolean {
  const held = props.parts[part]
  if (/^\d$/.test(key)) {
    const { text, full } = typeDigit(part, last === 'typed' ? held : '', key)
    put(part, text, 'typed')
    if (full) goOn(part)
  } else if (key === 'Backspace') put(part, held.slice(0, -1), 'typed')
  else if (key === 'ArrowUp' || key === 'ArrowDown') put(part, stepPart(part, props.parts, key === 'ArrowUp' ? 1 : -1, today(props.timeZone)), 'stepped')
  else if (/^[-./, ]$/.test(key)) {
    if (last !== 'entered') goOn(part, key)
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
  const clock = props.timed ? pastedClock(text, order.value) : undefined
  const date = clock?.date ?? pastedDate(text, order.value)
  if (!date) {
    emit('refuse', text)
    return
  }
  emit('type', date)
  if (clock) emit('time', clock.time)
  else {
    focus(order.value.at(-1))
    last = 'typed'
  }
}
</script>

<template>
  <span ref="root" class="ui-datepicker__segments" @keydown.capture="onKeydown" @paste="onPaste" @focusin="last = 'entered'" @pointerdown="last = 'entered'">
    <DateFieldInput
      v-for="({ part, text }, at) in segments"
      :key="`${at}-${part}`"
      :part="part"
      v-bind="segmentAttributes(part, parts, locale, t)"
      class="ui-datepicker__segment"
    >{{ text }}</DateFieldInput>
  </span>
</template>
