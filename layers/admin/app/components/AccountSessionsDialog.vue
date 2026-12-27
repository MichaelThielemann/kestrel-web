<script setup lang="ts">
import { apiErrorDisplay, outcomeWords } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useOwnSessions } from '#kestrel-admin/composables/useOwnSessions'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import type { SessionConfirm } from '../utils/session-confirm'

const open = defineModel<boolean>('open', { default: false })
const { t } = useT()
const { formatDateTime } = useAdminFormat()
const toast = useToast()
const { sessions, state, loadError, load, reset, end, endOthers } = useOwnSessions()
const listEl = ref<HTMLElement | null>(null)
const noneEl = ref<{ focus: () => void } | null>(null)

const confirming = ref<SessionConfirm | null>(null)
const busy = ref(false)
const failure = ref<DisplayText | null>(null)
const others = computed(() => sessions.value.filter((s) => !s.current))
const loadFailure = computed(() => apiErrorDisplay(t, loadError.value, t('account.sessions.loadFailed')))

const stopOpen = watch(
  open,
  (isOpen) => {
    if (isOpen) void load()
    else {
      confirming.value = null
      reset()
    }
  },
  { immediate: true },
)
onUnmounted(() => stopOpen())

function ask(target: SessionConfirm) {
  failure.value = null
  confirming.value = target
}

function focusAfterEnd(index: number) {
  void nextTick(() =>
    requestAnimationFrame(() => {
      if (index < 0) {
        noneEl.value?.focus()
        return
      }
      const buttons = listEl.value?.querySelectorAll<HTMLElement>('[data-test="session-end"]')
      const target = buttons?.[Math.min(index, (buttons?.length ?? 1) - 1)]
      target?.focus()
    }),
  )
}

async function run() {
  const target = confirming.value
  if (!target || busy.value) return
  const index = target.kind === 'one' ? sessions.value.indexOf(target.session) : -1
  busy.value = true
  failure.value = null
  try {
    if (target.kind === 'others') {
      const n = await endOthers()
      toast.success(t(n === 1 ? 'account.sessions.endedOthers_one' : 'account.sessions.endedOthers_other', { n }))
    } else {
      await end(target.session)
      if (target.session.current) {
        open.value = false
        return
      }
      toast.success(t('account.sessions.endedOne'))
    }
    confirming.value = null
    await load()
    focusAfterEnd(index)
  } catch (e) {
    if (apiErrorStatus(e) === 404) {
      confirming.value = null
      toast.info(t('account.sessions.gone'))
      await load()
      focusAfterEnd(index)
    } else {
      failure.value = apiErrorDisplay(t, e, t('account.sessions.endFailed'), outcomeWords(t, 'sessionEnd'))
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    size="lg"
    :title="t('account.sessions.title')"
    :description="t('account.sessions.intro')"
    @update:open="(v) => (open = v)"
  >
    <div class="sessions">
      <KestrelUiLoadingText v-if="state === 'loading' || state === 'idle'">{{
        t('account.sessions.loading')
      }}</KestrelUiLoadingText>
      <KestrelUiAlert v-else-if="state === 'failed'" variant="error" data-test="sessions-load-error">
        <KestrelUiMessageLines :text="loadFailure" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            data-test="sessions-retry"
            @click="load"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
      <template v-else>
        <ul ref="listEl" class="sessions__list" :aria-label="t('account.sessions.listLabel')">
          <li v-for="s in sessions" :key="s.id" class="sessions__item" :data-current="s.current || undefined">
            <span class="sessions__fact">
              <span class="sessions__label">{{ t('account.sessions.signedIn') }}</span>
              <KestrelUiRelativeTime :at="s.createdAt" stacked />
            </span>
            <span class="sessions__fact">
              <span class="sessions__label">{{ t('account.sessions.lastActive') }}</span>
              <KestrelUiRelativeTime v-if="s.lastSeenAt !== null" :at="s.lastSeenAt" stacked />
              <span v-else class="sessions__unknown" data-test="session-unknown">{{
                t('account.sessions.unknown')
              }}</span>
            </span>
            <span class="sessions__tag"
              ><KestrelUiBadge v-if="s.current" variant="info" data-test="session-current">{{
                t('account.sessions.current')
              }}</KestrelUiBadge></span
            >
            <KestrelUiButton
              variant="ghost"
              class="sessions__end"
              data-test="session-end"
              :aria-label="
                s.current ? undefined : t('account.sessions.endLabel', { when: formatDateTime(s.createdAt) })
              "
              @click="ask({ kind: 'one', session: s })"
              >{{ s.current ? t('account.sessions.endCurrent') : t('account.sessions.end') }}</KestrelUiButton
            >
          </li>
        </ul>
        <KestrelUiEmptyText
          v-if="!others.length"
          ref="noneEl"
          tabindex="-1"
          class="sessions__none"
          data-test="sessions-empty"
          >{{ t('account.sessions.noOthers') }}</KestrelUiEmptyText
        >
      </template>
    </div>
    <template #footer>
      <KestrelUiDialogCancel :label="t('common.close')" @cancel="open = false" />
      <KestrelUiButton
        variant="danger-primary"
        data-test="sessions-end-others"
        :disabled="state !== 'ready' || !others.length"
        @click="ask({ kind: 'others' })"
        >{{ t('account.sessions.endOthers') }}</KestrelUiButton
      >
    </template>
    <KestrelAccountSessionConfirm
      :target="confirming"
      :busy="busy"
      :error="failure"
      @confirm="run"
      @cancel="confirming = null"
    />
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.sessions {
  inline-size: 44rem;
  max-inline-size: 100%;
}
.sessions__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: max-content max-content 1fr auto;
  gap: var(--k-space-8);
}
.sessions__item {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
  align-items: center;
  row-gap: var(--k-space-6);
  column-gap: var(--k-space-24);
  padding: var(--k-space-8) var(--k-space-12);
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  &[data-current] {
    border-color: var(--k-accent);
  }
}
.sessions__fact {
  align-self: start;
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.sessions__label {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
}
.sessions__unknown {
  color: var(--k-text-secondary);
}
.sessions__end {
  grid-column: 4;
  justify-self: end;
  flex-shrink: 0;
  white-space: nowrap;
  align-self: center;
}
.sessions__tag {
  grid-column: 1 / -1;
  grid-row: 1;
  &:not(:has(*)) {
    display: none;
  }
}
.sessions__none {
  margin: var(--k-space-8) 0 0;
}
@media (max-width: 640px) {
  .sessions__list {
    grid-template-columns: 1fr 1fr;
  }
  .sessions__item {
    grid-template-columns: subgrid;
    column-gap: var(--k-space-12);
  }
  .sessions__end {
    grid-column: 1 / -1;
    justify-self: start;
    margin-inline-start: calc(-1 * (var(--k-space-10) + var(--k-line)));
  }
}
</style>
