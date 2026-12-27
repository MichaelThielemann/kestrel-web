<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { plainText, type DisplayText } from '../utils/display-text'
import type { NoticeTone } from '../utils/notice-icon'
import { filesText, pauseText, watchedText, type ServerPause } from '../utils/server-pause'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    pause: ServerPause | null
    text: DisplayText | null
    variant?: NoticeTone
    band?: boolean
    files?: boolean
  }>(),
  { variant: 'warning', band: false, files: false },
)
const emit = defineEmits<{ again: [] }>()

const { t } = useT()
const worded = (text: DisplayText) => (props.files ? filesText(t, text, props.pause) : text)
const shown = computed(() => (props.text === null ? null : watchedText(t, worded(props.text), props.pause)))
const manual = computed(
  () => props.pause !== null && (!props.pause.retryable || props.pause.retryAfterSeconds === undefined),
)

const spoken = ref('')
const paused = ref(false)
const stage = computed(() => (props.pause === null ? '' : `${props.pause.reason}|${props.pause.failed}`))
async function announce(now: string, before = ''): Promise<void> {
  if (now && !paused.value) {
    paused.value = true
    await nextTick()
  }
  if (now && props.pause)
    spoken.value = plainText(
      watchedText(t, pauseText(t, { ...props.pause, done: undefined, total: undefined }, props.files), props.pause),
    )
  else spoken.value = before && props.text === null ? t('pause.over') : ''
}
watch(
  stage,
  (now, before) => {
    void announce(now, before)
  },
  { flush: 'post' },
)
onMounted(() => {
  void announce(stage.value)
})
</script>

<template>
  <KestrelUiAlert
    v-if="shown !== null"
    v-bind="$attrs"
    :variant="pause ? 'warning' : variant"
    :band="band"
    :live="pause ? 'off' : 'auto'"
  >
    <KestrelUiMessageLines :text="shown" />
    <slot />
    <template v-if="manual || (!pause && $slots.actions)" #actions>
      <KestrelUiButton
        v-if="manual"
        type="button"
        variant="secondary"
        size="sm"
        icon="rotate-cw"
        data-test="pause-again"
        @click="emit('again')"
        >{{ t('common.retry') }}</KestrelUiButton
      >
      <slot v-else name="actions" />
    </template>
  </KestrelUiAlert>
  <KestrelUiLiveStatus v-if="paused" :message="spoken" />
</template>
