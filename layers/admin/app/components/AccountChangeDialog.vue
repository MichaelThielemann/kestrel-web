<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { LeaveItem } from '../utils/account-state'
import { useAccountChange } from '#kestrel-admin/composables/useAccountChange'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const change = useAccountChange()
const { formatDateTime } = useAdminFormat()
const { copy } = useClipboardCopy('account.change.copied', 'account.change.copyFailed')

const items = computed<LeaveItem[]>(() => change.pending.value?.items ?? [])
const kept = computed(() => items.value.flatMap((item) => (item.kind === 'kept' ? [item] : [])))
const older = computed(() => items.value.flatMap((item) => (item.kind === 'older-draft' ? [item] : [])))
const lost = computed(() => items.value.flatMap((item) => (item.kind === 'lost' ? [item] : [])))
const uploads = computed(() =>
  items.value.flatMap((item) => (item.kind === 'upload' && item.done?.() !== true ? [item] : [])),
)
const loses = computed(() => older.value.length + lost.value.length + uploads.value.length > 0)

const ARM_MS = 500
const armed = ref(false)
let arming: ReturnType<typeof setTimeout> | null = null

function disarm(): void {
  armed.value = false
  if (arming !== null) clearTimeout(arming)
  arming = null
}

const stopArming = watch(
  () => change.pending.value?.open === true,
  (open) => {
    disarm()
    if (open)
      arming = setTimeout(() => {
        armed.value = true
      }, ARM_MS)
  },
  { immediate: true },
)
onUnmounted(() => {
  stopArming()
  disarm()
})

function act(run: () => unknown): void {
  if (armed.value) void run()
}

async function replace(item: Extract<LeaveItem, { kind: 'older-draft' }>): Promise<void> {
  await change.replaceDraft(item)
  await nextTick()
  document.querySelector<HTMLElement>('[data-test="account-later"]')?.focus()
}

let used: HTMLElement | null = null

function remember(event: FocusEvent): void {
  if (change.pending.value?.open !== true && event.target instanceof HTMLElement) used = event.target
}

onMounted(() => document.addEventListener('focusin', remember, { passive: true }))
onUnmounted(() => {
  document.removeEventListener('focusin', remember)
  used = null
})

function close(): void {
  const opener = used
  change.dismiss()
  setTimeout(() => {
    if (opener?.isConnected && isNowhere(document.activeElement)) opener.focus()
  })
}

function isNowhere(active: Element | null): boolean {
  return (
    active === null ||
    active === document.body ||
    active.closest('[role="dialog"]')?.querySelector('.account-change') != null
  )
}
</script>

<template>
  <KestrelUiDialog
    :open="change.pending.value?.open === true"
    :title="t('account.change.title')"
    :description="t('account.change.intro', { name: change.pending.value?.name ?? '' })"
    nested
    session
    persistent
    @update:open="
      (open: boolean) => {
        if (!open) close()
      }
    "
  >
    <div class="account-change">
      <p v-for="item in kept" :key="item.what" data-test="account-kept">
        {{ t('account.change.kept', { name: change.pending.value?.previous ?? '', what: item.what }) }}
      </p>
      <section v-for="item in older" :key="item.what" class="account-change__item" data-test="account-older">
        <KestrelUiAlert variant="warning">{{
          t('account.change.olderDraft', { what: item.what, date: formatDateTime(item.savedAt) })
        }}</KestrelUiAlert>
        <KestrelUiTextarea
          readonly
          :rows="4"
          :model-value="item.text"
          :aria-label="t('account.change.text', { what: item.what })"
        />
        <div class="account-change__actions">
          <KestrelUiButton size="sm" variant="primary" icon="copy" data-test="account-copy" @click="copy(item.text)">{{
            t('account.change.copy')
          }}</KestrelUiButton>
          <KestrelUiButton
            size="sm"
            variant="secondary"
            data-test="account-replace"
            @click="act(() => replace(item))"
            >{{ t('account.change.replaceDraft') }}</KestrelUiButton
          >
        </div>
      </section>
      <section v-if="lost.length" class="account-change__item" data-test="account-lost">
        <p>{{ t(lost.some((item) => item.text) ? 'account.change.lostHeading' : 'account.change.lostPlain') }}</p>
        <div v-for="item in lost" :key="item.what" class="account-change__item">
          <p class="account-change__what">{{ item.what }}</p>
          <template v-if="item.text">
            <KestrelUiTextarea
              readonly
              :rows="4"
              :model-value="item.text"
              :aria-label="t('account.change.text', { what: item.what })"
            />
            <div class="account-change__actions">
              <KestrelUiButton
                size="sm"
                variant="primary"
                icon="copy"
                data-test="account-copy"
                @click="copy(item.text)"
                >{{ t('account.change.copy') }}</KestrelUiButton
              >
            </div>
          </template>
        </div>
      </section>
      <section v-if="uploads.length" class="account-change__item" data-test="account-uploads">
        <p>{{ t('account.change.uploadHeading') }}</p>
        <ul class="account-change__files">
          <li v-for="item in uploads" :key="item.what">{{ item.what }}</li>
        </ul>
      </section>
    </div>
    <template #footer>
      <KestrelUiButton variant="ghost" data-test="account-later" @click="act(close)">{{
        t('account.change.later')
      }}</KestrelUiButton>
      <KestrelUiButton :variant="loses ? 'danger' : 'primary'" data-test="account-reload" @click="act(change.reload)">{{
        t(loses ? 'account.change.discardReload' : 'account.change.reload')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.account-change,
.account-change__item {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
}

.account-change p {
  margin: 0;
  overflow-wrap: anywhere;
}

.account-change__what {
  font-weight: 600;
}

.account-change__files {
  margin: 0;
  padding-inline-start: var(--k-space-16);
  overflow-wrap: anywhere;
}

.account-change__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--k-space-4);
}
</style>
