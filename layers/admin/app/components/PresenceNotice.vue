<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { presenceText } from '../utils/presence-text'

const props = defineProps<{ names: readonly string[] }>()

const { t, lang } = useT()
const shown = ref<string[]>([])
const told = new Map<string, number>()

function countOf(names: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return counts
}

const stopTelling = watch(() => props.names, (names) => {
  const open = countOf(shown.value)
  shown.value = [...countOf(names)].flatMap(([name, present]) => {
    const fresh = Math.max(0, present - (told.get(name) ?? 0))
    told.set(name, Math.max(told.get(name) ?? 0, present))
    return Array<string>(Math.min(present, (open.get(name) ?? 0) + fresh)).fill(name)
  })
}, { immediate: true })

const text = computed(() => (shown.value.length === 0 ? '' : `${presenceText(t, lang.value, shown.value)}.`))

const message = ref('')
const stopAnnouncing = watch(text, (next) => { message.value = next }, { flush: 'post' })
onMounted(() => { message.value = text.value })
onUnmounted(() => {
  stopTelling()
  stopAnnouncing()
})

const root = ref<HTMLElement | null>(null)

async function close(): Promise<void> {
  const self = root.value
  if (!self) return
  const following = [...self.closest('form')?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex="0"], [contenteditable="true"]') ?? []]
    .filter((control) => !self.contains(control) && self.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING)
  shown.value = []
  await nextTick()
  for (const control of following) {
    if (control.matches(':disabled') || control.closest('[inert], [hidden]')) continue
    control.focus()
    if (document.activeElement === control) return
  }
}
</script>

<template>
  <KestrelUiLiveStatus :message="message" />
  <div v-if="text" ref="root" class="presence-notice">
    <KestrelUiAlert variant="info" live="off">
      <div class="presence-notice__row">
        <span class="presence-notice__text">{{ text }}</span>
        <KestrelUiDismissButton class="presence-notice__close" @dismiss="close" />
      </div>
    </KestrelUiAlert>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .presence-notice {
    display: contents;

    &__row {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-8);
    }

    &__text {
      flex: 1 1 auto;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    &__close {
      flex: none;
      margin-block: calc((var(--k-leading-md) - var(--k-h-control-sm)) / 2);
    }
  }
}
</style>
