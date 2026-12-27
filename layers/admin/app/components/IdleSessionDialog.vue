<script setup lang="ts">
import { countdownText, idleMinutes } from '../utils/idle-session'
import { apiErrorDisplay, withOwnFix } from '../utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { allowDiscard, hasUnsavedChanges } from '../composables/useUnsavedGuard'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useIdleSession } from '#kestrel-admin/composables/useIdleSession'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { logout } = useAuth()
const idle = useIdleSession()
const busy = ref(false)
const confirming = ref(false)
const announcedMinutes = ref(1)

const warning = computed(() => idle.state.value === 'warning')
const minutes = computed(() => idleMinutes(idle.idleTimeoutSeconds.value ?? 0))
const title = computed(() => (warning.value ? t('session.idle.title') : t('session.idle.expiredTitle')))
const announcement = computed(() => (idle.state.value === 'expired' ? t('session.idle.expiredTitle') : ''))
const extendError = computed(() => {
  const failure = idle.extendFailure.value
  if (failure === null) return null
  const lead = t('session.idle.extendFailed')
  const fix = t('session.idle.extendFailed.fix')
  return failure.error === undefined
    ? { message: lead, fix }
    : withOwnFix(apiErrorDisplay(t, failure.error, lead), toApiError(failure.error), fix)
})

const stopWarning = watch(
  warning,
  (now) => {
    if (now) announcedMinutes.value = Math.max(1, Math.ceil(idle.secondsLeft.value / 60))
    else confirming.value = false
  },
  { immediate: true },
)

const stopExpired = watch(
  () => idle.state.value,
  (state) => {
    if (state === 'expired') void nextTick(focusFirst)
  },
)

onUnmounted(() => {
  stopWarning()
  stopExpired()
})

async function extend() {
  if (busy.value) return
  busy.value = true
  try {
    await idle.extend()
  } finally {
    busy.value = false
  }
}

function signOut() {
  if (!hasUnsavedChanges()) {
    void leave()
    return
  }
  confirming.value = true
  void nextTick(focusFirst)
}

function back() {
  confirming.value = false
  void nextTick(focusFirst)
}

async function leave() {
  if (busy.value) return
  busy.value = true
  try {
    await logout({ beforeLeaving: allowDiscard })
  } finally {
    busy.value = false
  }
}

function onOpen(open: boolean) {
  if (open) return
  if (confirming.value) back()
  else if (warning.value) void extend()
  else idle.dismiss()
}

function focusFirst(): boolean {
  const el = document.querySelector('.idle-session-focus')
  if (!(el instanceof HTMLElement)) return false
  el.focus()
  return true
}

function onOpenAutoFocus(e: Event) {
  if (focusFirst()) e.preventDefault()
}
</script>

<template>
  <KestrelUiDialog
    :open="idle.noticeOpen.value"
    :title="title"
    persistent
    nested
    session
    @update:open="onOpen"
    @open-auto-focus="onOpenAutoFocus"
  >
    <div class="idle-session">
      <p class="idle-session__status" role="status" aria-live="polite">{{ announcement }}</p>
      <template v-if="warning">
        <p>
          {{ t('session.idle.text', { minutes }) }}
          <span class="idle-session__sr">{{
            t(announcedMinutes === 1 ? 'session.idle.remaining_one' : 'session.idle.remaining_other', {
              minutes: announcedMinutes,
            })
          }}</span>
        </p>
        <p class="idle-session__countdown" aria-hidden="true">
          {{ t('session.idle.countdown') }} <strong>{{ countdownText(idle.secondsLeft.value) }}</strong>
        </p>
        <KestrelUiAlert v-if="confirming" variant="warning">{{ t('session.idle.discardConfirm') }}</KestrelUiAlert>
        <KestrelUiAlert v-else-if="extendError" variant="error"
          ><KestrelUiMessageLines :text="extendError"
        /></KestrelUiAlert>
      </template>
      <p v-else>{{ t('session.idle.expiredText', { minutes }) }}</p>
    </div>
    <template #footer>
      <template v-if="warning && confirming">
        <KestrelUiButton variant="secondary" class="idle-session-focus" :disabled="busy" @click="back">{{
          t('session.idle.back')
        }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="leave">{{
          t('session.idle.discardSignOut')
        }}</KestrelUiButton>
      </template>
      <template v-else-if="warning">
        <KestrelUiButton variant="ghost" :disabled="busy" @click="signOut">{{
          t('session.idle.signOut')
        }}</KestrelUiButton>
        <KestrelUiButton variant="primary" class="idle-session-focus" :loading="busy" @click="extend">{{
          t('session.idle.extend')
        }}</KestrelUiButton>
      </template>
      <template v-else>
        <KestrelUiButton variant="secondary" @click="idle.dismiss()">{{ t('common.close') }}</KestrelUiButton>
        <KestrelUiButton
          variant="primary"
          icon="external-link"
          to="/admin/login"
          target="_blank"
          rel="noopener"
          wrap
          class="idle-session__sign-in idle-session-focus"
        >
          {{ t('session.signInNewTab') }}
        </KestrelUiButton>
      </template>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.idle-session {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-12);

  p {
    margin: 0;
  }
}

.idle-session__sr,
.idle-session__status {
  @include mixins.sr-only;
}

.idle-session__countdown strong {
  font-size: var(--k-text-xl);
  line-height: var(--k-leading-xl);
  font-weight: var(--k-weight-bold);
}
</style>
