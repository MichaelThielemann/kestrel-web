<script setup lang="ts">
import { emptyStripReport, stripStoredMedia, type StripReport } from '#kestrel-admin/actions/mediaStrip'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import { breakParts } from '#kestrel-admin/utils/break-parts'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { mediaFailureReason } from '#kestrel-admin/utils/media-failure-reason'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const FAILURES_LISTED = 10

const { t, lang } = useT()
const deps = useActionDeps()
const canStrip = computed(() => deps.capabilities.has('stripStoredMedia'))

const confirmOpen = ref(false)
const busy = ref(false)
const error = ref<DisplayText | null>(null)
const progress = ref<StripReport>(emptyStripReport())
const result = ref<StripReport | null>(null)
const announcement = ref('')
const stopping = ref(false)
let controller: AbortController | null = null

const ops = {
  setBusy: (on: boolean) => {
    busy.value = on
  },
  busy: () => busy.value,
  setError: (message: DisplayText | null) => {
    error.value = message
  },
}

const count = (key: string, n: number) => t(`media.strip.${key}_${pluralRule(lang.value, n)}`, { count: n })
const needsAttention = computed(
  () => (result.value?.failed.length ?? 0) > 0 || (result.value?.copyFailed.length ?? 0) > 0 || error.value !== null,
)
const pill = computed(() => {
  if (!result.value) return null
  if (needsAttention.value) return { variant: 'warning' as const, text: t('media.strip.pillAttention') }
  if (result.value.cancelled) return { variant: 'muted' as const, text: t('media.strip.pillStopped') }
  return { variant: 'success' as const, text: t('media.strip.pillDone') }
})
const listedFailures = computed(() => (result.value?.failed ?? []).slice(0, FAILURES_LISTED))
const hiddenFailures = computed(() => Math.max(0, (result.value?.failed.length ?? 0) - FAILURES_LISTED))
const progressText = computed(() =>
  t('media.strip.progress', {
    page: progress.value.pages + 1,
    scanned: progress.value.scanned,
    changed: progress.value.changed,
    failed: progress.value.failed.length,
  }),
)

const nameOf = (id: string) => result.value?.names[id] ?? t('media.strip.unnamedFile')
const listedCopyFailures = computed(() => (result.value?.copyFailed ?? []).slice(0, FAILURES_LISTED))
const hiddenCopyFailures = computed(() => Math.max(0, (result.value?.copyFailed.length ?? 0) - FAILURES_LISTED))

function outcomeText(report: StripReport): string {
  if (!report.pages && !report.cancelled) return ''
  return [
    t('media.strip.done', { changed: report.changed, failed: report.failed.length }),
    ...(report.cancelled ? [t('media.strip.stopped', { pages: report.pages })] : []),
    ...(!report.cancelled && !report.complete ? [t('media.strip.interrupted', { pages: report.pages })] : []),
    ...(report.copyFailed.length ? [count('copyFailed', report.copyFailed.length)] : []),
  ].join(' ')
}

function open() {
  error.value = null
  announcement.value = ''
  stopping.value = false
  progress.value = emptyStripReport()
  confirmOpen.value = true
}

function stop() {
  stopping.value = true
  controller?.abort()
}

async function run() {
  if (busy.value) return
  controller = new AbortController()
  const reported: { report?: StripReport } = {}
  const r = await runAction(stripStoredMedia, {
    deps,
    confirmed: true,
    ops,
    signal: controller.signal,
    onProgress: (report) => {
      progress.value = { ...report }
    },
    report: (report) => {
      reported.report = report
    },
  })
  controller = null
  toastUnexpected(deps, r)
  const report = (r.ok ? r.result : undefined) ?? reported.report
  confirmOpen.value = false
  if (!report) return
  result.value = report
  announcement.value = outcomeText(report)
}

onUnmounted(() => {
  controller?.abort()
  controller = null
})
</script>

<template>
  <KestrelUiPanel v-if="canStrip" :title="t('media.strip.title')">
    <template #help>{{ t('media.strip.desc') }}</template>
    <template v-if="pill" #status>
      <KestrelUiBadge :variant="pill.variant">{{ pill.text }}</KestrelUiBadge>
    </template>
    <template #actions>
      <KestrelUiButton type="button" size="sm" variant="secondary" icon="eraser" data-test="strip-open" @click="open">{{
        t('media.strip.run')
      }}</KestrelUiButton>
    </template>
    <p class="strip__desc">{{ t('media.strip.effect') }}</p>
    <KestrelUiLiveStatus :message="announcement" />
    <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <section v-if="result" class="strip__result" :aria-label="t('media.strip.resultTitle')">
      <ul v-if="result.pages > 0" class="strip__counts">
        <li>{{ count('changed', result.changed) }}</li>
        <li>{{ count('unchanged', result.unchanged) }}</li>
        <li v-if="result.failed.length" class="strip__count--bad">{{ count('failedCount', result.failed.length) }}</li>
      </ul>
      <p v-if="result.pages > 0 && result.complete && !result.changed && !result.failed.length" class="strip__desc">
        {{ t('media.strip.nothingToDo') }}
      </p>
      <p v-if="result.cancelled" class="strip__desc">{{ t('media.strip.stopped', { pages: result.pages }) }}</p>
      <p v-else-if="result.pages > 0 && !result.complete" class="strip__desc">
        {{ t('media.strip.interrupted', { pages: result.pages }) }}
      </p>
      <KestrelUiAlert v-if="result.failed.length" variant="warning" live="off">
        <p class="strip__desc">
          {{ t('media.strip.failedHint') }} <KestrelUiFixLine as="span" :fix="t('media.strip.failedHint.fix')" />
        </p>
        <ul class="strip__failures">
          <li v-for="item in listedFailures" :key="item.id">
            <span class="strip__id"
              ><template v-for="(part, n) in breakParts(nameOf(item.id))" :key="n">{{ part }}<wbr /></template></span
            >: {{ mediaFailureReason(t, item.reason) }}
          </li>
          <li v-if="hiddenFailures">{{ t('media.strip.moreFailed', { n: hiddenFailures }) }}</li>
        </ul>
      </KestrelUiAlert>
      <KestrelUiAlert v-if="result.copyFailed.length" variant="warning" live="off">
        <p class="strip__desc">
          {{ count('copyFailed', result.copyFailed.length) }} {{ t('media.strip.copyFailedHint') }}
        </p>
        <ul class="strip__failures">
          <li v-for="item in listedCopyFailures" :key="item.id">
            <span class="strip__id"
              ><template v-for="(part, n) in breakParts(nameOf(item.id))" :key="n">{{ part }}<wbr /></template
            ></span>
          </li>
          <li v-if="hiddenCopyFailures">{{ t('media.strip.moreFailed', { n: hiddenCopyFailures }) }}</li>
        </ul>
        <template v-if="deps.capabilities.has('repairPublicMedia')">
          <KestrelUiFixLine
            :fix="
              t('media.strip.copyFailedFix', { action: t('delivery.repairPublic'), tab: t('system.tabs.delivery') })
            "
          />
          <NuxtLink to="/admin/system?tab=delivery" class="strip__link">{{
            t('media.strip.openRepair', { tab: t('system.tabs.delivery') })
          }}</NuxtLink>
        </template>
      </KestrelUiAlert>
      <p v-if="result.pages > 0 && result.pending !== null" class="strip__desc">
        {{ result.pending > 0 ? count('pending', result.pending) : t('media.strip.noneLeft') }}
      </p>
    </section>
  </KestrelUiPanel>

  <KestrelUiDialog
    :open="confirmOpen"
    :title="t('media.strip.confirmTitle')"
    :locked="busy"
    @update:open="
      (v) => {
        if (!v && !busy) confirmOpen = false
      }
    "
  >
    <div class="ui-dialog__stack">
      <p>{{ t('media.strip.confirm') }}</p>
      <p class="strip__desc">{{ t('media.strip.confirmWalk') }}</p>
      <div v-if="busy" class="strip__busy" aria-busy="true">
        <KestrelUiProgress :label="t('media.strip.progressLabel')" :value-text="progressText" />
        <p class="strip__desc" data-test="strip-progress">{{ stopping ? t('media.strip.stopping') : progressText }}</p>
      </div>
    </div>
    <template #footer>
      <KestrelUiDialogCancel v-if="!busy" @cancel="confirmOpen = false" />
      <KestrelUiButton v-else variant="ghost" :disabled="stopping" data-test="strip-stop" @click="stop">{{
        t('media.strip.stop')
      }}</KestrelUiButton>
      <KestrelUiButton variant="danger-primary" :loading="busy" data-test="strip-confirm" @click="run">{{
        busy ? t('media.strip.busy') : t('media.strip.run')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .strip {
    &__desc {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__result {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
    }
    &__counts,
    &__failures {
      list-style: none;
      margin: 0;
      padding: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      overflow-wrap: anywhere;
    }
    &__counts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-4) var(--k-space-12);
      color: var(--k-text);
    }
    &__link {
      color: var(--k-accent);
      font-weight: var(--k-weight-semibold);
    }
    &__count--bad {
      color: var(--k-danger-text);
    }
    &__busy {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);

      .strip__desc {
        min-block-size: 2lh;
      }
    }

    @media (width <= 600px) {
      &__busy .strip__desc {
        min-block-size: 3lh;
      }
    }
  }
}
</style>
