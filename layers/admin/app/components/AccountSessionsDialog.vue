<script setup lang="ts">
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useOwnSessions } from '#kestrel-admin/composables/useOwnSessions'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import type { SessionConfirm } from '../utils/session-confirm'

const open = defineModel<boolean>('open', { default: false })
const { t } = useT()
const toast = useToast()
const { sessions, state, loadError, load, end, endOthers } = useOwnSessions()

const confirming = ref<SessionConfirm | null>(null)
const busy = ref(false)
const failure = ref<DisplayText | null>(null)
const others = computed(() => sessions.value.filter((s) => !s.current))
const loadFailure = computed(() => apiErrorDisplay(t, loadError.value, t('account.sessions.loadFailed')))

const stopOpen = watch(open, (isOpen) => {
  if (isOpen) void load()
  else confirming.value = null
}, { immediate: true })
onUnmounted(() => stopOpen())

function ask(target: SessionConfirm) {
  failure.value = null
  confirming.value = target
}

async function run() {
  const target = confirming.value
  if (!target || busy.value) return
  busy.value = true
  failure.value = null
  try {
    if (target.kind === 'others') {
      const n = await endOthers()
      toast.success(t(n === 1 ? 'account.sessions.endedOthers_one' : 'account.sessions.endedOthers_other', { n }))
    } else {
      await end(target.session)
      if (target.session.current) { open.value = false; return }
      toast.success(t('account.sessions.endedOne'))
    }
    confirming.value = null
    await load()
  } catch (e) {
    if (apiErrorStatus(e) === 404) {
      confirming.value = null
      toast.info(t('account.sessions.gone'))
      await load()
    } else {
      failure.value = apiErrorDisplay(t, e, t('account.sessions.endFailed'))
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <KestrelUiDialog :open="open" size="lg" :title="t('account.sessions.title')" :description="t('account.sessions.intro')" @update:open="(v) => (open = v)">
    <p v-if="state === 'loading' || state === 'idle'" class="sessions__status" role="status"><KestrelUiSpinner :size="16" />{{ t('account.sessions.loading') }}</p>
    <div v-else-if="state === 'failed'" class="sessions__failed">
      <KestrelUiAlert variant="error" data-test="sessions-load-error"><KestrelUiMessageLines :text="loadFailure" /></KestrelUiAlert>
      <KestrelUiButton variant="secondary" data-test="sessions-retry" @click="load">{{ t('common.retry') }}</KestrelUiButton>
    </div>
    <template v-else>
      <ul class="sessions__list" :aria-label="t('account.sessions.listLabel')">
        <li v-for="s in sessions" :key="s.id" class="sessions__item" :data-current="s.current || undefined">
          <div class="sessions__main">
            <KestrelUiBadge v-if="s.current" variant="info" data-test="session-current">{{ t('account.sessions.current') }}</KestrelUiBadge>
            <dl class="sessions__facts">
              <div><dt>{{ t('account.sessions.signedIn') }}</dt><dd><KestrelUiRelativeTime :at="s.createdAt" stacked /></dd></div>
              <div v-if="s.lastSeenAt !== null"><dt>{{ t('account.sessions.lastActive') }}</dt><dd><KestrelUiRelativeTime :at="s.lastSeenAt" stacked /></dd></div>
            </dl>
          </div>
          <KestrelUiButton variant="ghost" data-test="session-end" @click="ask({ kind: 'one', session: s })">{{ s.current ? t('account.sessions.endCurrent') : t('account.sessions.end') }}</KestrelUiButton>
        </li>
      </ul>
      <p v-if="!others.length" class="sessions__none" data-test="sessions-empty">{{ t('account.sessions.noOthers') }}</p>
    </template>
    <template #footer>
      <KestrelUiButton variant="ghost" @click="open = false">{{ t('common.close') }}</KestrelUiButton>
      <KestrelUiButton variant="danger-primary" data-test="sessions-end-others" :disabled="state !== 'ready' || !others.length" @click="ask({ kind: 'others' })">{{ t('account.sessions.endOthers') }}</KestrelUiButton>
    </template>
    <KestrelAccountSessionConfirm :target="confirming" :busy="busy" :error="failure" @confirm="run" @cancel="confirming = null" />
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.sessions__status { display: flex; align-items: center; gap: var(--k-space-8); margin: 0; color: var(--k-text-secondary); }
.sessions__failed { display: flex; flex-direction: column; align-items: flex-start; gap: var(--k-space-8); }
.sessions__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--k-space-8); }
.sessions__item {
  display: flex; align-items: center; justify-content: space-between; gap: var(--k-space-12);
  padding: var(--k-space-8) var(--k-space-12);
  border: 1px solid var(--k-border); border-radius: var(--k-radius-md); background: var(--k-bg-surface);
  &[data-current] { border-color: var(--k-accent); }
}
.sessions__main { display: flex; flex-direction: column; align-items: flex-start; gap: var(--k-space-6); min-width: 0; }
.sessions__facts { display: flex; flex-wrap: wrap; gap: var(--k-space-6) var(--k-space-16); margin: 0;
  div { display: flex; flex-direction: column; }
  dt { font-size: var(--k-text-sm); line-height: var(--k-leading-sm); color: var(--k-text-secondary); }
  dd { margin: 0; font-size: var(--k-text-md); line-height: var(--k-leading-md); }
}
.sessions__none { margin: var(--k-space-8) 0 0; color: var(--k-text-secondary); }
</style>
