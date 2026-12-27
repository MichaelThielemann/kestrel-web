<script setup lang="ts">
import type { SessionConfirm } from '../utils/session-confirm'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { hasUnsavedChanges } from '../composables/useUnsavedGuard'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ target: SessionConfirm | null; busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useT()

const current = computed(() => props.target?.kind === 'one' && props.target.session.current)
const prefix = computed(() =>
  props.target?.kind === 'others' ? 'confirmOthers' : current.value ? 'confirmCurrent' : 'confirmOne',
)
const label = computed(() =>
  props.target?.kind === 'others'
    ? t('account.sessions.endOthers')
    : current.value
      ? t('account.sessions.endCurrent')
      : t('account.sessions.end'),
)
</script>

<template>
  <KestrelUiDialog
    :open="target !== null"
    nested
    :title="t(`account.sessions.${prefix}Title`)"
    @update:open="
      (v) => {
        if (!v && !busy) emit('cancel')
      }
    "
  >
    <template v-if="target">
      <KestrelUiAlert
        v-if="current"
        variant="warning"
        class="session-confirm__alert"
        data-test="session-current-warning"
      >
        {{ t('account.sessions.confirmCurrentBody') }}
        <template v-if="hasUnsavedChanges()"> {{ t('account.sessions.confirmUnsaved') }}</template>
      </KestrelUiAlert>
      <p v-else class="session-confirm__body">{{ t(`account.sessions.${prefix}Body`) }}</p>
      <KestrelUiAlert v-if="error" variant="error" class="session-confirm__alert"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
    </template>
    <template #footer>
      <KestrelUiDialogCancel data-test="session-cancel" :disabled="busy" @cancel="emit('cancel')" />
      <KestrelUiButton variant="danger-primary" data-test="session-confirm" :loading="busy" @click="emit('confirm')">{{
        label
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.session-confirm__body {
  margin: 0;
}
.session-confirm__alert {
  margin-bottom: var(--k-space-8);
}
</style>
