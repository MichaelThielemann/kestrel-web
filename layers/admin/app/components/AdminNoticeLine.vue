<script setup lang="ts">
import { onBeforeUpdate, onUpdated, ref, watch } from 'vue'
import { useLayoutHeld } from '#kestrel-admin/composables/useLayoutHold'
import { useT } from '#kestrel-admin/composables/useT'
import { noticeIcon, type NoticeTone } from '../utils/notice-icon'

const props = withDefaults(defineProps<{ wanted: boolean; tone?: NoticeTone }>(), { tone: 'info' })
const emit = defineEmits<{ dismiss: [] }>()

const { t } = useT()
const held = useLayoutHeld()
const root = ref<HTMLElement | null>(null)
const inLayout = ref(false)
watch(
  [() => props.wanted, held],
  () => {
    if (!held.value) inLayout.value = props.wanted
  },
  { immediate: true },
)

function focus(): void {
  const button = props.wanted ? root.value?.querySelector<HTMLElement>('button:not([disabled]), a[href]') : null
  ;(button ?? document.getElementById('admin-main'))?.focus({ preventScroll: true })
}
defineExpose({ focus })

let hadFocus = false
onBeforeUpdate(() => {
  hadFocus = root.value?.contains(document.activeElement) === true
})
onUpdated(() => {
  if (!hadFocus) return
  hadFocus = false
  const active = document.activeElement
  if (active === null || active === document.body || active.closest('[inert]') !== null) focus()
})

function dismiss(): void {
  inLayout.value = false
  emit('dismiss')
}
</script>

<template>
  <div
    v-if="inLayout"
    ref="root"
    class="admin-notice"
    :class="{ 'admin-notice--blank': !wanted }"
    :inert="!wanted"
    data-toast-clear
  >
    <KestrelUiIcon :name="noticeIcon[tone]" class="admin-notice__icon" :class="`admin-notice__icon--${tone}`" />
    <div class="admin-notice__content">
      <div class="admin-notice__text"><slot /></div>
      <div v-if="$slots.actions" class="admin-notice__actions"><slot name="actions" /></div>
    </div>
    <KestrelUiDismissButton class="admin-notice__close" :label="t('transfer.notice.dismiss')" @dismiss="dismiss" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin__main > .admin-notice {
    order: 1;
    flex: 0 0 auto;
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-8);
    min-height: var(--k-h-panel-head);
    margin: var(--k-space-6) calc(-1 * var(--k-space-6)) calc(-1 * var(--k-space-6));
    padding: var(--k-space-6) var(--k-space-12)
      calc(var(--k-h-panel-head) - var(--k-line) - var(--k-h-control-sm) - var(--k-space-6));
    border-block-start: var(--k-line) solid var(--k-border);
    background: var(--k-bg-surface);

    &:has(~ .admin-notice) {
      margin-block-end: 0;
    }
  }

  .admin__main > .admin-notice ~ .admin-notice {
    margin-block-start: 0;
  }

  .admin__main > .admin-notice--blank {
    opacity: 0;
  }

  .admin__main--flush > .admin-notice {
    margin: 0;
  }

  .admin-notice__icon {
    flex: 0 0 auto;
    block-size: var(--k-h-control-sm);
    color: var(--k-accent);
  }

  .admin-notice__icon--warning {
    color: var(--k-warning-icon);
  }

  .admin-notice__content {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--k-space-4) var(--k-space-8);
  }

  .admin-notice__text {
    flex: 1 1 16rem;
    min-width: 0;
    padding-block: calc((var(--k-h-control-sm) - var(--k-leading-md)) / 2);
  }

  .admin-notice__actions {
    flex: 0 1 auto;
    display: flex;
    flex-wrap: wrap;
    gap: var(--k-space-4) var(--k-space-8);
  }
}
</style>
