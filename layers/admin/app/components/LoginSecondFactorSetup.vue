<script setup lang="ts">
import type { SecondFactorSetup } from '../composables/useAuth'
import { compactCode } from '#kestrel-admin/utils/login-code'
import { groupedSecret, qrPath } from '#kestrel-admin/utils/qr'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ setup: SecondFactorSetup; busy: boolean; error: string | null }>()
const emit = defineEmits<{ submit: [code: string]; cancel: [] }>()
const { t } = useT()
const code = ref('')
const qr = computed(() => qrPath(props.setup.uri))
</script>

<template>
  <form class="login-factor" @submit.prevent="emit('submit', compactCode(code))">
    <h1 class="login__title" tabindex="-1">{{ t('secondFactor.setupTitle') }}</h1>
    <p class="login-factor__hint">{{ t('secondFactor.setupHint') }}</p>
    <svg class="login-factor__qr" :viewBox="`0 0 ${qr.size} ${qr.size}`" role="img" :aria-label="t('secondFactor.qrLabel')" shape-rendering="crispEdges">
      <rect class="login-factor__qr-bg" :width="qr.size" :height="qr.size" />
      <path class="login-factor__qr-fg" :d="qr.d" />
    </svg>
    <p class="login-factor__hint">{{ t('secondFactor.manualHint') }}</p>
    <code class="login-factor__secret">{{ groupedSecret(props.setup.secret) }}</code>
    <KestrelUiAlert v-if="props.error" variant="error"><KestrelUiMessageLines :text="props.error" /></KestrelUiAlert>
    <KestrelUiField :label="t('secondFactor.code')">
      <template #default="f">
        <KestrelUiTextInput v-model="code" type="text" inputmode="numeric" autocomplete="one-time-code" v-bind="f" />
      </template>
    </KestrelUiField>
    <div class="login-factor__actions">
      <KestrelUiButton type="submit" variant="primary" :loading="props.busy">{{ t('secondFactor.confirmSetup') }}</KestrelUiButton>
      <KestrelUiButton type="button" variant="ghost" :disabled="props.busy" @click="emit('cancel')">{{ t('common.cancel') }}</KestrelUiButton>
    </div>
  </form>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .login-factor__qr {
    width: 12rem;
    height: 12rem;
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
  }

  .login-factor__qr-bg {
    fill: var(--k-qr-bg);
  }

  .login-factor__qr-fg {
    fill: var(--k-qr-fg);
  }

  .login-factor__secret {
    font-family: var(--k-font-mono);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    word-break: break-all;
  }
}
</style>
