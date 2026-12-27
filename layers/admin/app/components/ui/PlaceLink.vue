<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ href?: string }>()
const emit = defineEmits<{ go: [] }>()

const { t } = useT()

function go(event: MouseEvent) {
  if (props.href !== undefined) return
  event.preventDefault()
  emit('go')
}
</script>

<template>
  <a
    :href="href ?? '#'"
    :target="href === undefined ? undefined : '_blank'"
    :rel="href === undefined ? undefined : 'noopener'"
    class="ui-place-link"
    @click="go"
    ><slot /><template v-if="href !== undefined"
      ><KestrelUiIcon name="external-link" :size="14" class="ui-place-link__out" /><span class="ui-place-link__hint">{{
        t('a11y.opensNewTab')
      }}</span></template
    ></a
  >
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-place-link {
  color: var(--k-accent);
  text-decoration: underline;
}

#{$root} .ui-place-link:hover {
  color: var(--k-accent-hover);
}

#{$root} .ui-place-link__out {
  display: inline-block;
  margin-inline-start: var(--k-space-2);
  vertical-align: -2px;
}

#{$root} .ui-place-link__hint {
  @include mixins.sr-only;
}
</style>
