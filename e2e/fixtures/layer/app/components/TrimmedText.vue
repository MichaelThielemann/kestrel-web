<script setup lang="ts">
defineProps<{ id: string; name: string; error?: string | null }>()
const model = defineModel<string | null>()
</script>

<template>
  <KestrelUiField :id="id" :label="name" :error="error">
    <template #default="f">
      <KestrelUiTextInput :model-value="model ?? ''" v-bind="f" @update:model-value="(value) => { model = String(value).trim() }" />
    </template>
  </KestrelUiField>
</template>
