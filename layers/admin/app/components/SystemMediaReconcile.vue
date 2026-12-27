<script setup lang="ts">
import type { MediaReconcileReport } from '#kestrel-admin/types/api'
import { mediaReconcile, mediaReconcileDelete } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { breakParts } from '#kestrel-admin/utils/break-parts'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const { t } = useT()
const deps = useActionDeps()
const canReport = computed(() => deps.capabilities.has('reconcileMediaReport'))
const canDelete = computed(() => deps.capabilities.has('reconcileMediaDelete'))

const report = ref<MediaReconcileReport | null>(null)
const busy = ref(false)
const error = ref<DisplayText | null>(null)
const confirmOpen = ref(false)
const orphanBlobs = computed(() => report.value?.blobsWithoutRow ?? [])
const missingBlobs = computed(() => report.value?.rowsWithoutBlob ?? [])
const clean = computed(() => report.value !== null && !orphanBlobs.value.length && !missingBlobs.value.length)

const ops = {
  setBusy: (on: boolean) => {
    busy.value = on
  },
  busy: () => busy.value,
  setError: (message: DisplayText | null) => {
    error.value = message
  },
}

async function runCheck() {
  const r = await runAction(mediaReconcile, { deps, ops })
  toastUnexpected(deps, r)
  if (r.ok && r.result) {
    report.value = r.result
    error.value = null
  }
}

async function onConfirmDelete() {
  const r = await runAction(mediaReconcileDelete, { deps, orphans: orphanBlobs.value.length, confirmed: true, ops })
  toastUnexpected(deps, r)
  if (!r.ok) return
  confirmOpen.value = false
  await runCheck()
}
</script>

<template>
  <KestrelUiPanel :title="t('media.reconcile.title')">
    <template #help>{{ t('media.reconcile.desc') }}</template>
    <template v-if="report" #status>
      <KestrelUiBadge :variant="clean ? 'success' : 'warning'">{{
        clean ? t('media.reconcile.pillClean') : t('media.reconcile.pillFindings')
      }}</KestrelUiBadge>
    </template>
    <template v-if="canReport || canDelete" #actions>
      <KestrelUiButton
        v-if="canReport"
        type="button"
        size="sm"
        variant="secondary"
        icon="rotate-cw"
        :loading="busy"
        @click="runCheck"
        >{{ t('media.reconcile.check') }}</KestrelUiButton
      >
      <KestrelUiButton
        v-if="canDelete"
        type="button"
        size="sm"
        variant="secondary"
        icon="trash"
        :disabled="!orphanBlobs.length"
        @click="confirmOpen = true"
        >{{ t('media.reconcile.delete') }}</KestrelUiButton
      >
    </template>
    <p v-if="canDelete" class="reconcile__desc">{{ t('media.reconcile.deleteEffect') }}</p>
    <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <template v-else-if="report">
      <p v-if="clean" class="reconcile__desc">{{ t('media.reconcile.clean') }}</p>
      <template v-else>
        <div v-if="orphanBlobs.length" class="reconcile__group">
          <p class="reconcile__desc">
            {{
              t(
                orphanBlobs.length === 1
                  ? 'media.reconcile.blobsWithoutRow_one'
                  : 'media.reconcile.blobsWithoutRow_other',
                { count: orphanBlobs.length },
              )
            }}
          </p>
          <ul class="reconcile__keys">
            <li v-for="key in orphanBlobs" :key="key">
              <template v-for="(part, n) in breakParts(key)" :key="n">{{ part }}<wbr /></template>
            </li>
          </ul>
        </div>
        <div v-if="missingBlobs.length" class="reconcile__group">
          <p class="reconcile__desc">
            {{
              t(
                missingBlobs.length === 1
                  ? 'media.reconcile.rowsWithoutBlob_one'
                  : 'media.reconcile.rowsWithoutBlob_other',
                { count: missingBlobs.length },
              )
            }}
          </p>
          <ul class="reconcile__keys">
            <li v-for="key in missingBlobs" :key="key">
              <template v-for="(part, n) in breakParts(key)" :key="n">{{ part }}<wbr /></template>
            </li>
          </ul>
          <p class="reconcile__desc">{{ t('media.reconcile.rowsHint') }}</p>
        </div>
      </template>
    </template>
  </KestrelUiPanel>

  <KestrelUiDialog
    :open="confirmOpen"
    :title="
      t(orphanBlobs.length === 1 ? 'media.reconcile.deleteTitle_one' : 'media.reconcile.deleteTitle_other', {
        count: orphanBlobs.length,
      })
    "
    :locked="busy"
    @update:open="
      (v) => {
        confirmOpen = v
      }
    "
  >
    <p>
      {{
        t(orphanBlobs.length === 1 ? 'media.reconcile.deleteConfirm_one' : 'media.reconcile.deleteConfirm_other', {
          count: orphanBlobs.length,
        })
      }}
    </p>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="confirmOpen = false" />
      <KestrelUiButton variant="danger-primary" :loading="busy" @click="onConfirmDelete">{{
        orphanBlobs.length === 1
          ? t('trash.purge')
          : t('media.reconcile.deleteConfirmAction', { count: orphanBlobs.length })
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .reconcile {
    &__desc {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__group {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
    }
    &__keys {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 12rem;
      overflow: auto;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      overflow-wrap: anywhere;
    }
  }
}
</style>
