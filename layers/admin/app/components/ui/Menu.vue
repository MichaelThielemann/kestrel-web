<script setup lang="ts">
import { ContextMenuRoot, ContextMenuTrigger, ContextMenuPortal, ContextMenuContent, ContextMenuItem, ContextMenuCheckboxItem, ContextMenuSeparator } from 'reka-ui'
import UiMenuItemBody from './MenuItemBody.vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

/** One entry of a menu; `separatorBefore` draws a rule above it to set it apart from the entries before. */
export interface MenuItem {
  label: string
  value: string
  danger?: boolean
  disabled?: boolean
  /** A second line under the label, for example why the entry is disabled. */
  hint?: string
  separatorBefore?: boolean
  /** Whether the entry is chosen; shown only while the menu has a `selection`. */
  checked?: boolean
}
const props = defineProps<{ items: MenuItem[]; selection?: 'single' | 'multiple' }>()
const emit = defineEmits<{ select: [string] }>()
const { target: portalTarget } = useAdminPortal()

function choose(event: Event, value: string) {
  if (props.selection === 'multiple') event.preventDefault()
  emit('select', value)
}
</script>

<template>
  <ContextMenuRoot>
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal :to="portalTarget">
      <ContextMenuContent class="ui-menu" :collision-padding="8">
        <template v-for="it in items" :key="it.value">
          <ContextMenuSeparator v-if="it.separatorBefore" class="ui-menu__sep" />
          <ContextMenuCheckboxItem
            v-if="selection"
            :model-value="!!it.checked"
            :disabled="it.disabled"
            v-bind="selection === 'single' ? { role: 'menuitemradio' } : {}"
            class="ui-menu__item ui-menu__item--choice"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="choose($event, it.value)"
          ><UiMenuItemBody :item="it" :selection="selection" /></ContextMenuCheckboxItem>
          <ContextMenuItem
            v-else
            :disabled="it.disabled"
            class="ui-menu__item"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="emit('select', it.value)"
          ><span class="ui-menu__label">{{ it.label }}<span v-if="it.hint" class="ui-menu__hint">{{ it.hint }}</span></span></ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-menu {
    display: flex;
    flex-direction: column;
    gap: var(--k-line);
    min-width: 11rem;
    max-inline-size: min(24rem, calc(100vw - 2 * var(--k-space-8)), var(--reka-context-menu-content-available-width, 100vw), var(--reka-dropdown-menu-content-available-width, 100vw));
    overflow-wrap: anywhere;
    background: var(--k-bg-surface);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);
  }
  .ui-menu__sep {
    flex: 0 0 auto;
    block-size: var(--k-line);
    margin-block: var(--k-space-2);
    background: var(--k-border);
  }
  .ui-menu__tick {
    display: inline-flex;
    flex: 0 0 auto;
    inline-size: var(--k-icon-md);
    margin-inline-start: auto;
    color: var(--k-accent);
  }
  .ui-menu__label { flex: 1; min-inline-size: 0; }
  .ui-menu__hint {
    display: block;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
  .ui-menu__box {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    inline-size: var(--k-icon-md);
    block-size: var(--k-icon-md);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
    color: var(--k-on-accent);
  }
  .ui-menu__item--choice[data-state='checked'] .ui-menu__box {
    border-color: var(--k-accent);
    background: var(--k-accent);
  }
  .ui-menu__item {
    @include mixins.focus-ring;
    display: flex;
    align-items: center;
    width: 100%;
    min-block-size: var(--k-h-control);
    padding: var(--k-space-4) var(--k-space-8);
    border-radius: var(--k-radius-sm);
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-regular);
    cursor: pointer;
    user-select: none;
    &[data-highlighted] { background: var(--k-bg-subtle); }
    &:active:not([data-disabled]) { background: var(--k-bg-active); }
    &[data-disabled] { color: var(--k-disabled-text); cursor: default; }
    &--choice {
      gap: var(--k-space-8);

      &[data-state='checked'] {
        font-weight: var(--k-weight-semibold);
      }
    }
    &--danger {
      color: var(--k-danger-text);
      &[data-highlighted] { background: var(--k-danger-tint); }
      &:active:not([data-disabled]) { background: var(--k-danger-tint-active); }
      &[data-disabled] { color: var(--k-disabled-text); }
    }
  }
}
</style>
