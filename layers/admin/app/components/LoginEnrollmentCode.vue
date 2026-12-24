<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ submit: [code: string]; cancel: [] }>()
const { t } = useT()
const code = ref('')
</script>

<template>
  <form class="login-factor" @submit.prevent="emit('submit', code.trim())">
    <h1 class="login__title" tabindex="-1">{{ t('secondFactor.enrollmentTitle') }}</h1>
    <p class="login-factor__hint">{{ t('secondFactor.enrollmentHint') }}</p>
    <KestrelUiAlert v-if="props.error" variant="error"><KestrelUiMessageLines :text="props.error" /></KestrelUiAlert>
    <KestrelUiField :label="t('secondFactor.enrollmentCode')">
      <template #default="f">
        <KestrelUiTextInput v-model="code" type="text" autocomplete="off" v-bind="f" />
      </template>
    </KestrelUiField>
    <div class="login-factor__actions">
      <KestrelUiButton type="submit" variant="primary" :loading="props.busy">{{ t('secondFactor.continue') }}</KestrelUiButton>
      <KestrelUiButton type="button" variant="ghost" :disabled="props.busy" @click="emit('cancel')">{{ t('common.cancel') }}</KestrelUiButton>
    </div>
  </form>
</template>
