<script setup lang="ts">

import { useEditorFormContext } from '#kestrel-admin/utils/editor-form-context'

const ctx = useEditorFormContext()
</script>

<template>
  <div class="editor__flat">
    <KestrelPageFieldsPane v-bind="ctx.pageFieldsBindings.value" v-on="ctx.pageFieldsHandlers" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .editor__flat {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);

    @include mixins.focus-room;
  }
}
</style>
