<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[] }>()

const { t, lang } = useT()
const told = ref<ReadonlySet<string>>(new Set())
const untold = computed(() => props.names.filter((name) => !told.value.has(name)))
const text = computed(() => {
  if (untold.value.length === 0) return ''
  const names = new Intl.ListFormat(lang.value, { style: 'long', type: 'conjunction' }).format(untold.value)
  return t(untold.value.length === 1 ? 'presence.notice_one' : 'presence.notice_other', { names })
})

const message = ref('')
const stopAnnouncing = watch(text, (next) => { message.value = next }, { flush: 'post' })
onMounted(() => { message.value = text.value })
onUnmounted(stopAnnouncing)

function close(): void {
  told.value = new Set([...told.value, ...untold.value])
}
</script>

<template>
  <div class="presence-notice">
    <KestrelUiLiveStatus :message="message" />
    <KestrelUiAlert v-if="text" variant="warning" live="off">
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
  }
}
</style>
