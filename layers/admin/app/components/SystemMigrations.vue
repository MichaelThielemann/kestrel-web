<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { MigrationsDryRunResult, MigrationsListResult } from '#kestrel-admin/types/api'
import { migrationsApply, migrationsDryRun } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { formatMs } from '#kestrel-admin/utils/insights-format'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const { t, lang } = useT()
const deps = useActionDeps()
const collectionName = (name: string) => deps.collectionLabel?.(name) ?? name
const attention = useSystemAttention()
const pendingCount = computed(() => list.value?.pending.length ?? 0)
const canApply = computed(() => deps.capabilities.has('applyMigrations'))

const list = ref<MigrationsListResult | null>(null)
const loadError = ref<DisplayText | null>(null)
const dryRunBusy = ref(false)
const dryRunResult = ref<MigrationsDryRunResult | null>(null)
const applyBusy = ref(false)
const confirmApply = ref(false)

async function load() {
  const sent = attention.begin('migrations')
  try {
    list.value = await deps.api<MigrationsListResult>(deps.capabilities.route('listMigrations'))
    sent.answer(list.value)
    loadError.value = null
  } catch (e) {
    sent.failed(e)
    loadError.value = apiErrorDisplay(t, e, t('migrations.loadError'))
  }
}
const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(load, () => loadError.value !== null, panel)
await load()

async function dryRun() {
  dryRunResult.value = null
  const result = await runAction(migrationsDryRun, {
    deps,
    ops: {
      setBusy: (on) => {
        dryRunBusy.value = on
      },
      busy: () => dryRunBusy.value,
    },
  })
  toastUnexpected(deps, result)
  if (result.ok && result.result) dryRunResult.value = result.result
}

async function apply() {
  const r = await runAction(migrationsApply, {
    deps,
    confirmed: confirmApply.value,
    ops: {
      setBusy: (on) => {
        applyBusy.value = on
      },
      busy: () => applyBusy.value,
    },
    refresh: load,
  })
  toastUnexpected(deps, r)
  confirmApply.value = false
  if (r.ok) dryRunResult.value = null
}

const { formatDateTime } = useAdminFormat()
function absolute(ms: number): string {
  return formatDateTime(ms)
}
</script>

<template>
  <section class="migrations">
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiPanel v-if="loadError" :title="t('system.tabs.migrations')">
      <KestrelUiAlert variant="error">
        <KestrelUiMessageLines :text="loadError" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            @click="reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
    </KestrelUiPanel>

    <template v-else-if="list">
      <KestrelUiPanel ref="panel" :title="t('migrations.pendingTitle')" flush>
        <template #status>
          <KestrelUiBadge :variant="list.pending.length === 0 ? 'success' : 'warning'">{{
            list.pending.length === 0
              ? t('migrations.pillCurrent')
              : t('migrations.pillPending', { n: list.pending.length })
          }}</KestrelUiBadge>
        </template>
        <template v-if="canApply" #actions>
          <KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="eye"
            :disabled="list.pending.length === 0"
            :loading="dryRunBusy"
            @click="dryRun"
          >
            {{ t('migrations.dryRun') }}
          </KestrelUiButton>
          <KestrelUiButton
            type="button"
            variant="primary"
            size="sm"
            icon="check"
            :disabled="list.pending.length === 0"
            :loading="applyBusy"
            @click="confirmApply = true"
          >
            {{ t('migrations.apply') }}
          </KestrelUiButton>
        </template>
        <p v-if="canApply && list.pending.length > 0" class="migrations__effect">{{ t('migrations.applyEffect') }}</p>
        <KestrelUiAlert v-if="dryRunResult" class="migrations__note" variant="info">
          <template #title>{{ t('migrations.dryRunDoneTitle') }}</template>
          <ul v-if="dryRunResult.changes.length" class="migrations__changes">
            <li v-for="change in dryRunResult.changes" :key="change.id">
              {{
                t(change.documents === 1 ? 'migrations.dryRunChange_one' : 'migrations.dryRunChange_other', {
                  id: change.id,
                  documents: change.documents,
                })
              }}
            </li>
          </ul>
          <p v-else>{{ t('migrations.dryRunEmpty') }}</p>
        </KestrelUiAlert>
        <KestrelUiEmptyState v-if="list.pending.length === 0" icon="check" :title="t('migrations.noPending')" />
        <KestrelUiTableScroll v-else :label="t('migrations.pendingTitle')">
          <KestrelUiTable stack>
            <template #head>
              <th scope="col">{{ t('migrations.colId') }}</th>
              <th scope="col">{{ t('migrations.colCollection') }}</th>
            </template>
            <template #body>
              <tr v-for="m in list.pending" :key="m.id">
                <td class="ui-table__cell--code">{{ m.id }}</td>
                <td>{{ collectionName(m.collection) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>

      <KestrelUiPanel :title="t('migrations.appliedTitle')" flush>
        <KestrelUiEmptyState v-if="list.applied.length === 0" icon="history" :title="t('migrations.noApplied')" />
        <KestrelUiTableScroll v-else :label="t('migrations.appliedTitle')">
          <KestrelUiTable stack>
            <template #head>
              <th scope="col">{{ t('migrations.colId') }}</th>
              <th scope="col">{{ t('migrations.colAppliedAt') }}</th>
              <th scope="col" data-numeric>{{ t('migrations.colDocuments') }}</th>
              <th scope="col" data-numeric>{{ t('migrations.colDuration') }}</th>
            </template>
            <template #body>
              <tr v-for="entry in list.applied" :key="entry.id">
                <td class="ui-table__cell--code">{{ entry.id }}</td>
                <td>{{ absolute(entry.appliedAt) }}</td>
                <td data-numeric>{{ entry.documents }}</td>
                <td data-numeric>{{ formatMs(entry.durationMs, lang) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>
    </template>

    <KestrelUiDialog
      :open="confirmApply"
      :title="t(`migrations.applyTitle_${pluralRule(lang, pendingCount)}`, { count: pendingCount })"
      :locked="applyBusy"
      @update:open="
        (v) => {
          if (!v) confirmApply = false
        }
      "
    >
      <p>{{ t(`migrations.confirmApply_${pluralRule(lang, pendingCount)}`, { count: pendingCount }) }}</p>
      <template #footer>
        <KestrelUiDialogCancel :disabled="applyBusy" @cancel="confirmApply = false" />
        <KestrelUiButton variant="danger-primary" :loading="applyBusy" @click="apply">{{
          t(`migrations.applyAction_${pluralRule(lang, pendingCount)}`, { count: pendingCount })
        }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .migrations {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    &__note {
      margin: var(--k-space-8) var(--k-space-12);
    }

    &__effect {
      margin: var(--k-space-8) var(--k-space-12);
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__changes {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      margin: var(--k-space-4) 0 0;
      padding: 0;
      list-style: none;
    }
  }
}
</style>
