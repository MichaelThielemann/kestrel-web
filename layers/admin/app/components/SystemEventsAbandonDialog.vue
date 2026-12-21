<script setup lang="ts">
import { eventsAbandon } from '#kestrel-admin/actions/system'
import { unexpectedText } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import type { AbandonTarget } from '../utils/blocked-runs'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ run: AbandonTarget | null }>()
const emit = defineEmits<{
  'update:run': [null]
  done: [outcome: { id: string, gone: boolean }]
}>()

const { t } = useT()
const deps = useActionDeps()

const busy = ref(false)
const error = ref<DisplayText | null>(null)
const tone = ref<'warning' | null>(null)
const gone = ref(false)

const open = computed(() => props.run !== null)

watch(open, (isOpen) => {
  if (!isOpen) return
  error.value = null
  tone.value = null
  gone.value = false
})

function close() {
  emit('update:run', null)
}

async function confirm() {
  const run = props.run
  if (run === null) return
  const result = await runAction(eventsAbandon, {
    deps,
    id: run.id,
    ops: {
      setBusy: (on) => { busy.value = on },
      busy: () => busy.value,
      setError: (message, next) => {
        error.value = message
        tone.value = next ?? null
      },
    },
    refresh: () => {},
  })
  const unexpected = unexpectedText(t, result, t('events.abandonFailed'))
  if (unexpected !== null) {
    error.value = unexpected
    tone.value = null
    return
  }
  if (result.ok) {
    emit('done', { id: run.id, gone: false })
    close()
    return
  }
  if (result.meta?.gone === true) {
    gone.value = true
    emit('done', { id: run.id, gone: true })
  }
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('events.abandonRun')" :locked="busy" @update:open="(v) => { if (!v) close() }">
    <div class="ui-dialog__stack events-abandon">
      <template v-if="!gone">
        <p v-if="run && run.pipeline !== ''">{{ t('events.abandonConfirmIn', { event: run.event, pipeline: run.pipeline }) }}</p>
        <p v-else-if="run">{{ t('events.abandonConfirm', { event: run.event }) }}</p>
        <p>{{ t('events.abandonEffect', { list: t('events.dead') }) }}</p>
        <p>{{ t('events.abandonStillRuns') }}</p>
        <p>{{ t('events.abandonRetryLater') }}</p>
      </template>
      <KestrelUiAlert v-if="error" :variant="tone ?? 'error'"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    </div>
    <template #footer>
      <template v-if="gone">
        <KestrelUiButton variant="primary" @click="close">{{ t('common.close') }}</KestrelUiButton>
      </template>
      <template v-else>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="close">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="confirm">{{ t('events.abandonRun') }}</KestrelUiButton>
      </template>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .events-abandon {
    overflow-wrap: anywhere;
  }
}
</style>
