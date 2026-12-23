<script setup lang="ts">
import { computed } from 'vue'
import type { LeaveItem } from '../utils/account-state'
import { useAccountChange } from '#kestrel-admin/composables/useAccountChange'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const change = useAccountChange()
const { copy } = useClipboardCopy('account.change.copied', 'account.change.copyFailed')

const items = computed<LeaveItem[]>(() => change.pending.value?.items ?? [])
const kept = computed(() => items.value.flatMap((item) => (item.kind === 'kept' ? [item] : [])))
const older = computed(() => items.value.flatMap((item) => (item.kind === 'older-draft' ? [item] : [])))
const lost = computed(() => items.value.flatMap((item) => (item.kind === 'lost' ? [item] : [])))
const uploads = computed(() => items.value.flatMap((item) => (item.kind === 'upload' ? [item] : [])))
</script>

<template>
  <KestrelUiDialog :open="change.pending.value?.open === true" :title="t('account.change.title')" nested persistent @update:open="(open: boolean) => { if (!open) change.dismiss() }">
    <div class="account-change">
      <p>{{ t('account.change.intro', { name: change.pending.value?.name ?? '' }) }}</p>
      <p v-for="item in kept" :key="item.what" data-test="account-kept">{{ t('account.change.kept', { name: change.pending.value?.previous ?? '', what: item.what }) }}</p>
      <section v-for="item in older" :key="item.what" class="account-change__item" data-test="account-older">
        <KestrelUiAlert variant="warning">{{ t('account.change.olderDraft', { what: item.what }) }}</KestrelUiAlert>
        <KestrelUiTextarea readonly :rows="4" :model-value="item.text" :aria-label="t('account.change.text', { what: item.what })" />
        <div class="account-change__actions">
          <KestrelUiButton size="sm" variant="ghost" icon="copy" @click="copy(item.text)">{{ t('account.change.copy') }}</KestrelUiButton>
          <KestrelUiButton size="sm" variant="secondary" data-test="account-replace" @click="change.replaceDraft(item)">{{ t('account.change.replaceDraft') }}</KestrelUiButton>
        </div>
      </section>
      <section v-if="lost.length" class="account-change__item" data-test="account-lost">
        <p>{{ t('account.change.lostHeading') }}</p>
        <div v-for="item in lost" :key="item.what" class="account-change__item">
          <p class="account-change__what">{{ item.what }}</p>
          <template v-if="item.text">
            <KestrelUiTextarea readonly :rows="4" :model-value="item.text" :aria-label="t('account.change.text', { what: item.what })" />
            <div class="account-change__actions">
              <KestrelUiButton size="sm" variant="ghost" icon="copy" @click="copy(item.text)">{{ t('account.change.copy') }}</KestrelUiButton>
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
      <KestrelUiButton variant="ghost" @click="change.dismiss()">{{ t('account.change.later') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" data-test="account-reload" @click="change.reload()">{{ t('account.change.reload') }}</KestrelUiButton>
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
