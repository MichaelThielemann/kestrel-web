<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { SecondFactorSetup } from '../composables/useAuth'
import { compactCode } from '#kestrel-admin/utils/login-code'
import { groupedSecret, qrPath } from '#kestrel-admin/utils/qr'
import { useLoginCode } from '#kestrel-admin/composables/useLoginCode'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ setup: SecondFactorSetup; busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ submit: [code: string]; cancel: [] }>()
const { t } = useT()
const {
  code,
  field: codeField,
  error: codeError,
  counter,
  submit,
} = useLoginCode(compactCode, (sent) => emit('submit', sent))
const qr = computed(() => qrPath(props.setup.uri))
</script>

<template>
  <form class="login-factor" @submit.prevent="submit">
    <h1 class="login__title" tabindex="-1">{{ t('secondFactor.setupTitle') }}</h1>
    <p class="login-factor__hint">{{ t('secondFactor.setupHint') }}</p>
    <svg
      class="login-factor__qr"
      :viewBox="`0 0 ${qr.size} ${qr.size}`"
      role="img"
      :aria-label="t('secondFactor.qrLabel')"
      shape-rendering="crispEdges"
    >
      <rect class="login-factor__qr-bg" :width="qr.size" :height="qr.size" />
      <path class="login-factor__qr-fg" :d="qr.d" />
    </svg>
    <p class="login-factor__hint">{{ t('secondFactor.manualHint') }}</p>
    <KestrelUiCode class="login-factor__secret" plain>{{ groupedSecret(props.setup.secret) }}</KestrelUiCode>
    <KestrelUiAlert v-if="props.error" variant="error"><KestrelUiMessageLines :text="props.error" /></KestrelUiAlert>
    <KestrelUiField
      ref="codeField"
      :label="t('secondFactor.code')"
      :error="codeError"
      :counter="counter"
      counter-warning
    >
      <template #default="f">
        <KestrelUiTextInput v-model="code" type="text" inputmode="numeric" autocomplete="one-time-code" v-bind="f" />
      </template>
    </KestrelUiField>
    <div class="login-factor__actions">
      <KestrelUiButton type="submit" variant="primary" :loading="props.busy">{{
        t('secondFactor.confirmSetup')
      }}</KestrelUiButton>
      <KestrelUiButton type="button" variant="ghost" :disabled="props.busy" @click="emit('cancel')">{{
        t('common.cancel')
      }}</KestrelUiButton>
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
}
</style>
