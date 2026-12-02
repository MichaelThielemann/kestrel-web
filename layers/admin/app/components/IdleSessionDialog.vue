<script setup lang="ts">
import { countdownText } from '../utils/idle-session'
import { confirmDiscard } from '../composables/useUnsavedGuard'

const { t } = useT()
const { logout } = useAuth()
const idle = useIdleSession()
const extendButton = ref<{ $el?: Element } | null>(null)
const busy = ref(false)

const warning = computed(() => idle.state.value === 'warning')
const minutes = computed(() => Math.max(1, Math.round((idle.idleTimeoutSeconds.value ?? 0) / 60)))
const title = computed(() => (warning.value ? t('session.idle.title') : t('session.idle.expiredTitle')))

async function extend() {
  if (busy.value) return
  busy.value = true
  try { await idle.extend() } finally { busy.value = false }
}

async function signOut() {
  if (!confirmDiscard(t('session.idle.discardConfirm'))) return
  await logout()
}

function onOpen(open: boolean) {
  if (open) return
  if (warning.value) void extend()
  else idle.dismiss()
}

function onOpenAutoFocus(e: Event) {
  const el = extendButton.value?.$el
  if (!(el instanceof HTMLElement)) return
  e.preventDefault()
  el.focus()
}
</script>

<template>
  <KestrelUiDialog :open="idle.noticeOpen.value" :title="title" persistent nested @update:open="onOpen" @open-auto-focus="onOpenAutoFocus">
    <div class="idle-session" role="alert">
      <template v-if="warning">
        <p>{{ t('session.idle.text', { minutes }) }}</p>
        <p class="idle-session__countdown" aria-hidden="true">{{ countdownText(idle.secondsLeft.value) }}</p>
      </template>
      <template v-else>
        <p>{{ t('session.idle.expiredText', { minutes }) }}</p>
        <a class="idle-session__link" href="/admin/login" target="_blank" rel="noopener">{{ t('session.signInNewTab') }}</a>
      </template>
    </div>
    <template #footer>
      <template v-if="warning">
        <KestrelUiButton variant="ghost" :disabled="busy" @click="signOut">{{ t('session.idle.signOut') }}</KestrelUiButton>
        <KestrelUiButton ref="extendButton" variant="primary" :loading="busy" @click="extend">{{ t('session.idle.extend') }}</KestrelUiButton>
      </template>
      <KestrelUiButton v-else ref="extendButton" variant="primary" @click="idle.dismiss()">{{ t('common.close') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.idle-session {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);

  p {
    margin: 0;
  }
}

.idle-session__countdown {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
}

.idle-session__link {
  align-self: flex-start;
  color: var(--color-link);
  font-weight: var(--weight-medium);
  text-decoration: underline;

  &:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
}
</style>
