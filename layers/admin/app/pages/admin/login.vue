<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { SecondFactorSetup } from '../../composables/useAuth'
import { signInErrorMessage } from '../../utils/login-errors'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { idleNoteMinutes } from '../../utils/idle-session'
import { safeRedirect } from '#kestrel-admin/utils/safe-redirect'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'

definePageMeta({ layout: 'admin' })

type Stage = { kind: 'credentials' } | { kind: 'code' } | { kind: 'enrollment' } | { kind: 'setup'; setup: SecondFactorSetup } | { kind: 'recovery'; codes: string[] }

const { t } = useT()
useAdminTitle(() => t('login.signIn'))
const route = useRoute()
const idleMinutes = computed(() => idleNoteMinutes(route.query.idle))
const { error: sessionError, checkSession, login, startSecondFactorSetup } = useAuth()
const username = ref('')
const password = ref('')
const error = ref<DisplayText | null>(null)
const loading = ref(false)
const retrying = ref(false)
const stage = ref<Stage>({ kind: 'credentials' })
const root = ref<HTMLElement | null>(null)
const recoveryKept = ref(false)
const recoveryUnsaved = computed(() => stage.value.kind === 'recovery' && !recoveryKept.value)

useUnsavedGuard(() => recoveryUnsaved.value, () => t('secondFactor.recoveryLeaveConfirm'))

function warnBeforeUnload(e: BeforeUnloadEvent) {
  if (!recoveryUnsaved.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onUnmounted(() => window.removeEventListener('beforeunload', warnBeforeUnload))

watch(() => stage.value.kind, async () => {
  await nextTick()
  root.value?.querySelector<HTMLElement>('.login__title')?.focus()
})

async function finish() {
  await useSchema().load()
  await navigateTo(safeRedirect(route.query.redirect) ?? '/admin')
}

async function signIn(code?: string) {
  loading.value = true
  error.value = null
  try {
    const answer = await login(username.value, password.value, code)
    if (answer.recoveryCodes !== undefined && answer.recoveryCodes.length > 0) stage.value = { kind: 'recovery', codes: answer.recoveryCodes }
    else await finish()
  } catch (e: unknown) {
    const reason = apiErrorCode(e)
    if (reason === 'SECOND_FACTOR_REQUIRED') stage.value = { kind: 'code' }
    else if (reason === 'SECOND_FACTOR_SETUP_REQUIRED') await beginSetup()
    else error.value = signInErrorMessage(t, e, code)
  } finally {
    loading.value = false
  }
}

async function beginSetup(enrollmentCode?: string) {
  loading.value = true
  error.value = null
  try {
    stage.value = { kind: 'setup', setup: await startSecondFactorSetup(username.value, password.value, enrollmentCode) }
  } catch (e: unknown) {
    if (apiErrorCode(e) === 'ENROLLMENT_CODE_REQUIRED') {
      if (enrollmentCode !== undefined) error.value = t('secondFactor.enrollmentInvalid')
      stage.value = { kind: 'enrollment' }
    } else {
      error.value = signInErrorMessage(t, e)
      stage.value = { kind: 'credentials' }
    }
  } finally {
    loading.value = false
  }
}

function restart() {
  password.value = ''
  error.value = null
  stage.value = { kind: 'credentials' }
}

async function retry() {
  retrying.value = true
  const ok = await checkSession()
  retrying.value = false
  if (ok) await navigateTo(safeRedirect(route.query.redirect) ?? '/admin')
}
</script>

<template>
  <div v-if="sessionError" class="login">
    <div class="login__brand">
      <KestrelUiBrand />
      <span class="login__brand-word">Kestrel</span>
    </div>
    <h1 class="login__title" tabindex="-1">{{ t('login.signIn') }}</h1>
    <KestrelUiAlert variant="error">
      <KestrelUiMessageLines :text="sessionError" />
      <template #actions><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="retrying" @click="retry">{{ t('common.retry') }}</KestrelUiButton></template>
    </KestrelUiAlert>
  </div>
  <div v-else-if="stage.kind !== 'credentials'" ref="root" class="login">
    <div class="login__brand">
      <KestrelUiBrand />
      <span class="login__brand-word">Kestrel</span>
    </div>
    <KestrelLoginSecondFactor v-if="stage.kind === 'code'" :busy="loading" :error="error" @submit="signIn" @cancel="restart" />
    <KestrelLoginEnrollmentCode v-else-if="stage.kind === 'enrollment'" :busy="loading" :error="error" @submit="beginSetup" @cancel="restart" />
    <KestrelLoginSecondFactorSetup v-else-if="stage.kind === 'setup'" :setup="stage.setup" :busy="loading" :error="error" @submit="signIn" @cancel="restart" />
    <KestrelLoginRecoveryCodes v-else v-model:kept="recoveryKept" :codes="stage.codes" @done="finish" />
  </div>
  <form v-else ref="root" class="login" @submit.prevent="signIn()">
    <div class="login__brand">
      <KestrelUiBrand />
      <span class="login__brand-word">Kestrel</span>
    </div>
    <h1 class="login__title" tabindex="-1">{{ t('login.signIn') }}</h1>
    <KestrelUiAlert v-if="idleMinutes !== null" variant="info">{{ t(idleMinutes === 1 ? 'login.idleSignedOut_one' : 'login.idleSignedOut_other', { minutes: idleMinutes }) }}</KestrelUiAlert>
    <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <div class="login__fields">
      <KestrelUiField :label="t('login.username')">
        <template #default="f">
          <KestrelUiTextInput
            v-model="username"
            type="text"
            autocomplete="username"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            v-bind="f"
          />
        </template>
      </KestrelUiField>
      <KestrelUiField :label="t('login.password')">
        <template #default="f">
          <KestrelUiTextInput
            v-model="password"
            type="password"
            autocomplete="current-password"
            v-bind="f"
          />
        </template>
      </KestrelUiField>
    </div>
    <KestrelUiButton type="submit" variant="primary" :loading="loading">{{ t('login.signIn') }}</KestrelUiButton>
  </form>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .login {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-12);
    max-width: 400px;
    margin-inline: auto;
    padding: var(--k-space-24);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-lg);
    background: var(--k-bg-surface);

    &__brand {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-10);
      margin-bottom: var(--k-space-4);
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
      letter-spacing: -0.01em;
    }
    &__fields {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
    }
    &__title {
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }
  }
}
</style>
