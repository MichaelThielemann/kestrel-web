<script setup lang="ts">
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useT } from '#kestrel-admin/composables/useT'
import { visibleName } from '#kestrel-admin/utils/corrections'

const { t } = useT()
const { username, logout } = useAuth()
const busy = ref(false)

async function signOut() {
  busy.value = true
  try {
    await logout()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="admin-portal">
    <main class="no-role">
      <section class="no-role__panel" aria-labelledby="no-role-title">
        <KestrelUiBrand />
        <h1 id="no-role-title" class="no-role__title">{{ t('noRole.title') }}</h1>
        <p class="no-role__message">{{ t('noRole.message', { username: visibleName(username) }) }}</p>
        <KestrelUiButton variant="primary" :loading="busy" @click="signOut">{{ t('nav.signOut') }}</KestrelUiButton>
      </section>
    </main>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .no-role {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100svh;
    padding: var(--k-space-24) var(--k-space-16);
    background: var(--k-bg-canvas);

    &__panel {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-12);
      width: 100%;
      max-width: 512px;
      padding: var(--k-space-24);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-lg);
      background: var(--k-bg-surface);
    }

    &__title {
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__message {
      color: var(--k-text);
    }
  }
}
</style>
