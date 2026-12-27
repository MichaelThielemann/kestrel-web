<script setup lang="ts">
import type { StoredChange } from '../composables/useEditFormFreshness'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ change: StoredChange; dirty?: boolean; statusWord?: string }>()
const emit = defineEmits<{ reload: []; dismiss: [] }>()

const { t } = useT()
const { formatDateTime } = useAdminFormat()

const text = computed(() => {
  if (props.change.merged) return 'editor.storedChangeMerged'
  if (props.change.reloaded) return 'editor.storedChangeReloaded'
  return props.dirty === false ? 'editor.storedChangeOlder' : 'editor.storedChangeKept'
})
const when = computed(() => {
  const date = formatDateTime(props.change.at)
  return props.change.author ? t('editor.storedChangeWhenBy', { date, author: props.change.author }) : date
})
const sentences = computed(() =>
  [
    t(text.value, { when: when.value }),
    ...(props.statusWord ? [t('editor.storedChangeStatus', { status: props.statusWord })] : []),
  ].join(' '),
)
</script>

<template>
  <KestrelUiAlert
    :variant="change.failure ? 'warning' : 'info'"
    class="stored-change"
    dismissible
    @dismiss="emit('dismiss')"
  >
    <template #title>{{ t('editor.storedChangeTitle') }}</template>
    <p class="stored-change__text">{{ sentences }}</p>
    <div v-if="change.failure" class="stored-change__failure"><KestrelUiMessageLines :text="change.failure" /></div>
    <template v-if="!change.reloaded && !change.merged" #actions>
      <KestrelUiButton
        type="button"
        variant="secondary"
        size="sm"
        icon="rotate-cw"
        :loading="change.loading"
        @click="emit('reload')"
        >{{ t('editor.storedChangeReload') }}</KestrelUiButton
      >
    </template>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.stored-change__text,
.stored-change__failure {
  margin: 0;
}

.stored-change__failure {
  margin-top: var(--k-space-8);
}
</style>
