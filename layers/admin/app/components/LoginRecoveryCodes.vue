<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ codes: string[] }>()
const emit = defineEmits<{ done: [] }>()
const { t } = useT()
const kept = defineModel<boolean>('kept', { default: false })
</script>

<template>
  <section class="login-factor" aria-labelledby="recovery-title">
    <h1 id="recovery-title" class="login__title" tabindex="-1">{{ t('secondFactor.recoveryTitle') }}</h1>
    <p class="login-factor__hint">{{ t('secondFactor.recoveryHint') }}</p>
    <ul class="login-recovery">
      <li v-for="code in props.codes" :key="code">
        <KestrelUiCode plain>{{ code }}</KestrelUiCode>
      </li>
    </ul>
    <label class="login-recovery__kept">
      <KestrelUiCheckbox v-model="kept" />
      <span>{{ t('secondFactor.recoveryKept') }}</span>
    </label>
    <KestrelUiButton variant="primary" :disabled="!kept" @click="emit('done')">{{
      t('secondFactor.continue')
    }}</KestrelUiButton>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .login-recovery {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--k-space-6);
    padding: 0;
    margin: 0;
    list-style: none;

    &__kept {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
    }
  }
}
</style>
