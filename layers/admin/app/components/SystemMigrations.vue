<script setup lang="ts">
import type { MigrationsDryRunResult, MigrationsListResult } from '#kestrel-admin/types/api'
import { migrationsApply, migrationsDryRun } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const { t, lang } = useT()
const deps = useActionDeps()
const pendingCount = computed(() => list.value?.pending.length ?? 0)
const canApply = computed(() => deps.capabilities.has('applyMigrations'))

const list = ref<MigrationsListResult | null>(null)
const loadError = ref<string | null>(null)
const dryRunBusy = ref(false)
const dryRunResult = ref<MigrationsDryRunResult | null>(null)
const applyBusy = ref(false)
const confirmApply = ref(false)

async function load() {
  loadError.value = null
  try {
    list.value = await deps.api<MigrationsListResult>(deps.capabilities.route('listMigrations'))
  } catch (e) {
    loadError.value = apiErrorText(t, e, t('migrations.loadError'))
  }
}
await load()

async function dryRun() {
  dryRunResult.value = null
  const result = await runAction(migrationsDryRun, {
    deps,
    ops: { setBusy: (on) => { dryRunBusy.value = on }, busy: () => dryRunBusy.value },
  })
  toastUnexpected(deps, result)
  if (result.ok && result.result) dryRunResult.value = result.result
}

async function apply() {
  const r = await runAction(migrationsApply, {
    deps,
    confirmed: confirmApply.value,
    ops: { setBusy: (on) => { applyBusy.value = on }, busy: () => applyBusy.value },
    refresh: load,
  })
  toastUnexpected(deps, r)
  confirmApply.value = false
  if (r.ok) dryRunResult.value = null
}

const { formatDateTime } = useAdminFormat()
function absolute(ms: number): string { return formatDateTime(ms) }
</script>

<template>
  <section class="migrations">
    <KestrelUiAlert v-if="loadError" variant="error"><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>

    <template v-else-if="list">
      <div v-if="canApply" class="migrations__bar">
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
      </div>

      <KestrelUiAlert v-if="dryRunResult" variant="info">
        <template #title>{{ t('migrations.dryRunDoneTitle') }}</template>
        <ul class="migrations__dry-run-list">
          <li v-for="change in dryRunResult.changes" :key="change.id">
            {{ t(change.documents === 1 ? 'migrations.dryRunChange_one' : 'migrations.dryRunChange_other', { id: change.id, documents: change.documents }) }}
          </li>
        </ul>
        <p v-if="dryRunResult.changes.length === 0">{{ t('migrations.dryRunEmpty') }}</p>
      </KestrelUiAlert>

      <div>
        <h2 class="migrations__subtitle">{{ t('migrations.pendingTitle') }}</h2>
        <KestrelUiTableScroll :label="t('migrations.pendingTitle')">
          <KestrelUiTable stack>
            <template #head>
              <th scope="col">{{ t('migrations.colId') }}</th>
              <th scope="col">{{ t('migrations.colCollection') }}</th>
            </template>
            <template #body>
              <tr v-for="m in list.pending" :key="m.id">
                <td>{{ m.id }}</td>
                <td>{{ m.collection }}</td>
              </tr>
              <tr v-if="list.pending.length === 0">
                <td colspan="2" class="migrations__empty">{{ t('migrations.noPending') }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </div>

      <div>
        <h2 class="migrations__subtitle">{{ t('migrations.appliedTitle') }}</h2>
        <KestrelUiTableScroll :label="t('migrations.appliedTitle')">
          <KestrelUiTable stack>
            <template #head>
              <th scope="col">{{ t('migrations.colId') }}</th>
              <th scope="col">{{ t('migrations.colAppliedAt') }}</th>
              <th scope="col">{{ t('migrations.colDocuments') }}</th>
              <th scope="col">{{ t('migrations.colDuration') }}</th>
            </template>
            <template #body>
              <tr v-for="entry in list.applied" :key="entry.id">
                <td>{{ entry.id }}</td>
                <td>{{ absolute(entry.appliedAt) }}</td>
                <td>{{ entry.documents }}</td>
                <td>{{ t('migrations.durationMs', { ms: entry.durationMs }) }}</td>
              </tr>
              <tr v-if="list.applied.length === 0">
                <td colspan="4" class="migrations__empty">{{ t('migrations.noApplied') }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </div>
    </template>

    <KestrelUiDialog :open="confirmApply" :title="t('migrations.apply')" @update:open="(v) => { if (!v) confirmApply = false }">
      <p>{{ t(`migrations.confirmApply_${pluralRule(lang, pendingCount)}`, { count: pendingCount }) }}</p>
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="applyBusy" @click="confirmApply = false">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="primary" :loading="applyBusy" @click="apply">{{ t('migrations.apply') }}</KestrelUiButton>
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
    gap: var(--k-space-10);
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;

    &__bar {
      flex: 0 0 auto;
      display: flex;
      gap: var(--k-space-6);
    }

    &__subtitle {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      color: var(--k-text-secondary);
      margin-bottom: var(--k-space-6);
    }

    &__dry-run-list {
      margin: var(--k-space-4) 0 0;
      padding-left: var(--k-space-10);
    }

    &__empty {
      color: var(--k-text-secondary);
      text-align: center;
      padding: var(--k-space-10);
    }
  }
}
</style>
