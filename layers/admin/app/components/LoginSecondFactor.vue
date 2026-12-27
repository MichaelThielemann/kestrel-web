<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { compactCode } from '#kestrel-admin/utils/login-code'
import { useLoginCode } from '#kestrel-admin/composables/useLoginCode'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ submit: [code: string]; cancel: [] }>()
const { t } = useT()
const {
  code,
  field: codeField,
  error: codeError,
  counter,
  submit,
} = useLoginCode(compactCode, (sent) => emit('submit', sent))
</script>

<template>
  <form class="login-factor" @submit.prevent="submit">
    <h1 class="login__title" tabindex="-1">{{ t('secondFactor.title') }}</h1>
    <p class="login-factor__hint">{{ t('secondFactor.codeHint') }}</p>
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
        t('secondFactor.confirm')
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
  .login-factor {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);

    &__hint {
      color: var(--k-text-secondary);
    }

    &__actions {
      display: flex;
      gap: var(--k-space-6);
    }
  }
}
</style>
