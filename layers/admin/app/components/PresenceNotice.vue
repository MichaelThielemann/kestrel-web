<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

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

const text = computed(() => {
  if (shown.value.length === 0) return ''
  const names = new Intl.ListFormat(lang.value, { style: 'long', type: 'conjunction' }).format(shown.value)
  return t(shown.value.length === 1 ? 'presence.notice_one' : 'presence.notice_other', { names })
})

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
  shown.value = []
  await nextTick()
  const controls = self?.closest('form')?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex="0"], [contenteditable="true"]') ?? []
  for (const control of controls) {
    if (!(self!.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING) || control.matches(':disabled') || control.closest('[inert], [hidden]')) continue
    control.focus()
    if (document.activeElement === control) return
  }
}
</script>

<template>
  <div ref="root" class="presence-notice">
    <KestrelUiLiveStatus :message="message" />
    <KestrelUiAlert v-if="text" variant="info" live="off">
      <div class="presence-notice__row">
        <span class="presence-notice__text">{{ text }}</span>
        <KestrelUiButton variant="icon" size="sm" icon="x" :aria-label="t('common.close')" class="presence-notice__close" @click="close" />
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

    @media (max-width: 640px) {
      .ui-alert {
        padding-inline: var(--k-space-8);
      }

      .ui-alert__icon {
        display: none;
      }
    }

    @media (max-width: 359px) {
      .ui-alert {
        margin-inline: calc(-1 * var(--k-space-12));
        border-inline-width: 0;
        border-radius: 0;
        font-size: var(--k-text-sm);
        line-height: var(--k-leading-sm);
      }

      &__row {
        gap: var(--k-space-4);
      }
    }
  }
}
</style>
