<script setup lang="ts">
import type { AutoRedirect } from '#kestrel-admin/types/api'
import { useAutoRedirects } from '../composables/useAutoRedirects'
import { autoRedirectNote, redirectRemovalQuestion } from '../utils/auto-redirect-note'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{ ruleSaves?: number }>(), { ruleSaves: 0 })

const { t } = useT()
const deps = useActionDeps()
const { items, loading, error, removing, load, remove } = useAutoRedirects(deps)
const canRemove = computed(() => deps.capabilities.has('removeAutoRedirect'))
const canChangeRules = computed(() => deps.capabilities.hasVerb('redirects', 'set'))
const rows = computed(() =>
  items.value.map((item) => ({ item, note: autoRedirectNote(t, item, canChangeRules.value) })),
)
const unpublished = computed(
  () => items.value.filter(({ waiting, leftOut }) => waiting !== undefined || leftOut !== undefined).length,
)
const lost = computed(() => rows.value.some(({ note }) => note?.tone === 'warning'))
const spoken = ref('')
const pending = ref<AutoRedirect | null>(null)
const question = computed(() => {
  if (pending.value === null) return ''
  return t(redirectRemovalQuestion(pending.value), { from: pending.value.from, to: pending.value.to })
})

async function confirmRemove() {
  const from = pending.value?.from
  pending.value = null
  if (from !== undefined) await remove(from)
}

onMounted(() => {
  void load()
})
watch(
  () => props.ruleSaves,
  async () => {
    const before = unpublished.value
    await load()
    if (unpublished.value !== before) spoken.value = t('redirects.auto.unpublishedSpoken', { n: unpublished.value })
  },
)
</script>

<template>
  <KestrelUiPanel class="redirects-auto" :title="t('redirects.auto.title')" flush>
    <template #help>{{ t('redirects.auto.desc') }}</template>
    <template v-if="!error && unpublished > 0" #status
      ><KestrelUiBadge :variant="lost ? 'warning' : 'info'">{{
        t('redirects.auto.unpublishedCount', { n: unpublished })
      }}</KestrelUiBadge></template
    >
    <template #actions>
      <KestrelUiButton
        type="button"
        variant="secondary"
        size="sm"
        icon="rotate-cw"
        :loading="loading"
        :aria-label="t('redirects.auto.refresh')"
        @click="load"
        >{{ t('redirects.auto.reload') }}</KestrelUiButton
      >
    </template>
    <KestrelUiLiveStatus :message="spoken" />
    <KestrelUiAlert v-if="error" variant="error" band><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <KestrelUiEmptyState
      v-else-if="!loading && items.length === 0"
      class="redirects-auto__empty"
      icon="list"
      :title="t('redirects.auto.empty')"
    />
    <KestrelUiTableScroll v-else class="redirects-auto__scroll" :label="t('redirects.auto.title')" fade>
      <KestrelUiTable stack top>
        <template #head>
          <th scope="col">{{ t('redirects.auto.from') }}</th>
          <th scope="col">{{ t('redirects.auto.to') }}</th>
          <th v-if="canRemove" scope="col" class="ui-table__col--actions">
            <span class="redirects-auto__vh">{{ t('a11y.rowActions') }}</span>
          </th>
        </template>
        <template #body>
          <tr v-for="{ item, note } in rows" :key="item.from">
            <td><KestrelPathText :path="item.from" /></td>
            <td>
              <div>
                <KestrelPathText :path="item.to" />
                <KestrelUiNoteLine
                  v-if="note"
                  :tone="note.tone"
                  :icon="note.icon"
                  size="sm"
                  as="div"
                  class="redirects-auto__note"
                  ><KestrelUiMessageLines :text="note.text" keep-names
                /></KestrelUiNoteLine>
              </div>
            </td>
            <td v-if="canRemove" class="ui-table__col--actions redirects-auto__action">
              <KestrelUiButton
                type="button"
                variant="danger-ghost"
                size="sm"
                icon="trash"
                :loading="removing === item.from"
                :disabled="removing !== null"
                :aria-label="t('redirects.auto.remove', { from: item.from })"
                @click="pending = item"
              />
            </td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
    <KestrelUiDialog
      :open="pending !== null"
      :title="t('redirects.auto.confirmTitle')"
      :description="question"
      @update:open="
        (open) => {
          if (!open) pending = null
        }
      "
    >
      <template #footer>
        <KestrelUiDialogCancel @cancel="pending = null" />
        <KestrelUiButton variant="danger-primary" @click="confirmRemove">{{
          t('redirects.auto.removeConfirm')
        }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .redirects-auto {
    border-block-start: var(--k-line) solid var(--k-border);

    &__scroll {
      @media (min-width: 40.0625rem) {
        max-height: 20rem;
      }
    }
    &__note {
      margin-block-start: var(--k-space-4);
    }
    &__action {
      width: 1%;
      white-space: nowrap;
    }
    &__vh {
      @include mixins.sr-only;
    }
  }
}
</style>
