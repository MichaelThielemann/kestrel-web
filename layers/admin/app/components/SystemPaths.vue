<script setup lang="ts">
import type { PathsRebuildReport } from '#kestrel-admin/types/api'
import { answeredMessage, outcomeWords } from '../utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { toastFailure } from '../actions/steps/notify'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { breakParts } from '#kestrel-admin/utils/break-parts'
import { useT } from '#kestrel-admin/composables/useT'

interface DocRef {
  type: string
  id: string
}

const { t } = useT()
const deps = useActionDeps()
const busy = ref(false)
const confirmOpen = ref(false)
const report = ref<PathsRebuildReport | null>(null)

function docRef(value: unknown): DocRef | null {
  if (typeof value !== 'object' || value === null) return null
  const type: unknown = Reflect.get(value, 'type')
  const id: unknown = Reflect.get(value, 'id')
  return typeof type === 'string' && typeof id === 'string' ? { type, id } : null
}

function refs(values: readonly unknown[]): DocRef[] {
  return values.map(docRef).filter((ref): ref is DocRef => ref !== null)
}

async function rebuild() {
  if (busy.value) return
  busy.value = true
  try {
    report.value = await deps.api<PathsRebuildReport>(deps.capabilities.route('rebuildPaths'))
    deps.toast.success(t('paths.rebuilt', { n: report.value.indexed }))
  } catch (e) {
    const err = toApiError(e)
    toastFailure(deps, answeredMessage(t, err, t('paths.rebuildFailed')), {
      ...err,
      outcome: outcomeWords(t, 'pathsRebuild'),
    })
  } finally {
    busy.value = false
    confirmOpen.value = false
  }
}
</script>

<template>
  <div class="paths">
    <KestrelUiPanel :title="t('paths.rebuildTitle')">
      <template #help>{{ t('paths.rebuildDesc') }}</template>
      <template #actions>
        <KestrelUiButton
          type="button"
          size="sm"
          variant="primary"
          icon="rotate-cw"
          :loading="busy"
          :aria-label="t('paths.rebuildLabel')"
          @click="confirmOpen = true"
          >{{ t('paths.rebuildShort') }}</KestrelUiButton
        >
      </template>
      <p class="paths__desc">{{ t('paths.rebuildEffect') }} {{ t('paths.rebuildLoss') }}</p>
      <div v-if="report" class="paths__report" role="status">
        <p>{{ t('paths.rebuilt', { n: report.indexed }) }}</p>
        <p v-if="report.conflicts.length === 0" class="paths__desc">{{ t('paths.noConflicts') }}</p>
        <template v-else>
          <p class="paths__desc">{{ t('paths.conflictsHint') }}</p>
          <KestrelUiTableScroll :label="t('paths.rebuildTitle')">
            <KestrelUiTable :sticky="false" stack>
              <template #head>
                <th scope="col">{{ t('paths.colPath') }}</th>
                <th scope="col">{{ t('paths.colReason') }}</th>
                <th scope="col">{{ t('paths.colWinner') }}</th>
                <th scope="col">{{ t('paths.colLosers') }}</th>
              </template>
              <template #body>
                <tr v-for="conflict in report.conflicts" :key="`${conflict.locale}:${conflict.path}`">
                  <td class="paths__path">
                    <span
                      ><template v-for="(part, n) in breakParts(conflict.path)" :key="n">{{ part }}<wbr /></template
                      >{{ ' ' }}<span class="paths__locale">{{ conflict.locale.toUpperCase() }}</span></span
                    >
                  </td>
                  <td>{{ t(`paths.reason.${conflict.reason}`) }}</td>
                  <td>
                    <NuxtLink
                      v-for="winner in refs([conflict.winner])"
                      :key="winner.id"
                      :to="`/admin/${winner.type}/${winner.id}`"
                      >{{ winner.type }}/{{ winner.id }}</NuxtLink
                    >
                  </td>
                  <td>
                    <ul class="paths__losers">
                      <li v-for="loser in refs(conflict.losers)" :key="loser.id">
                        <NuxtLink :to="`/admin/${loser.type}/${loser.id}`">{{ loser.type }}/{{ loser.id }}</NuxtLink>
                      </li>
                    </ul>
                  </td>
                </tr>
              </template>
            </KestrelUiTable>
          </KestrelUiTableScroll>
        </template>
      </div>
    </KestrelUiPanel>

    <KestrelUiDialog
      :open="confirmOpen"
      :title="t('paths.rebuildConfirmTitle')"
      :locked="busy"
      @update:open="
        (v) => {
          if (!v && !busy) confirmOpen = false
        }
      "
    >
      <p>{{ t('paths.confirmRebuild') }}</p>
      <template #footer>
        <KestrelUiDialogCancel :disabled="busy" @cancel="confirmOpen = false" />
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="rebuild">{{
          t('paths.rebuild')
        }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .paths {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    &__desc {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__report {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }
    &__path {
      overflow-wrap: break-word;
    }
    &__locale {
      white-space: nowrap;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__losers {
      margin: 0;
      padding: 0;
      list-style: none;
    }
  }
}
</style>
