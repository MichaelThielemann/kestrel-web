<script setup lang="ts">
import {
  ContextMenuRoot,
  ContextMenuTrigger,
  ContextMenuPortal,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuSeparator,
} from 'reka-ui'
import UiMenuItemBody from './MenuItemBody.vue'
import { dangerLast, hintsOnce } from '../../utils/menu-order'
import type { IconSpec } from '../../utils/icons'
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
  icon?: IconSpec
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
        <template v-for="it in hintsOnce(dangerLast(items))" :key="it.value">
          <ContextMenuSeparator v-if="it.separatorBefore" class="ui-menu__sep" />
          <ContextMenuCheckboxItem
            v-if="selection"
            :model-value="!!it.checked"
            :disabled="it.disabled"
            v-bind="selection === 'single' ? { role: 'menuitemradio' } : {}"
            class="ui-menu__item ui-menu__item--choice"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="choose($event, it.value)"
            ><UiMenuItemBody :item="it" :selection="selection"
          /></ContextMenuCheckboxItem>
          <ContextMenuItem
            v-else
            :disabled="it.disabled"
            class="ui-menu__item"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="emit('select', it.value)"
            ><UiMenuItemBody :item="it"
          /></ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
