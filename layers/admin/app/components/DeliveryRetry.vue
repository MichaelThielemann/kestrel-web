<script setup lang="ts">
import { rerenderRecord } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ collection: string; recordId: string }>()
const emit = defineEmits<{ retried: []; focusLost: [] }>()
const { t } = useT()
const deps = useActionDeps()
const busy = ref(false)
const root = useTemplateRef<HTMLElement>('root')

onBeforeUnmount(() => {
  if (root.value?.contains(document.activeElement)) emit('focusLost')
})

async function onRetry(): Promise<void> {
  const result = await runAction(rerenderRecord, {
    deps,
    collection: props.collection,
    id: props.recordId,
    ops: {
      setBusy: (on) => {
        busy.value = on
      },
      busy: () => busy.value,
    },
  })
  toastUnexpected(deps, result)
  if (result.ok) emit('retried')
}
</script>

<template>
  <div ref="root">
    <KestrelUiButton type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="busy" @click="onRetry">{{
      t('editorStatus.rerender')
    }}</KestrelUiButton>
  </div>
</template>
