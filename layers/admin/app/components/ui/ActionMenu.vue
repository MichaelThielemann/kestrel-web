<script lang="ts">
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuSeparator } from 'reka-ui'
import UiMenuItemBody from './MenuItemBody.vue'
import type { MenuItem } from './Menu.vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

export interface ActionMenuSlots {
  default?: () => unknown
  /** Custom trigger element in place of the default button. With it `label`, `busy`, `disabled`, `triggerClass` and `triggerTabindex` have no effect; set `aria-label` and `aria-busy` on the element. */
  trigger?: () => unknown
}
</script>

<script setup lang="ts">
const props = defineProps<{ items: MenuItem[]; selection?: 'single' | 'multiple'; label: string; disabled?: boolean; busy?: boolean; triggerClass?: string; triggerTabindex?: number }>()
const emit = defineEmits<{ select: [string] }>()
defineSlots<ActionMenuSlots>()
const { target: portalTarget } = useAdminPortal()

function choose(event: Event, value: string) {
  if (props.selection === 'multiple') event.preventDefault()
  emit('select', value)
}
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <slot name="trigger">
        <button type="button" :class="triggerClass" :disabled="disabled" :aria-busy="busy || undefined" :aria-label="label" :tabindex="triggerTabindex">
          <slot />
        </button>
      </slot>
    </DropdownMenuTrigger>
    <DropdownMenuPortal :to="portalTarget">
      <DropdownMenuContent class="ui-menu" align="end" :side-offset="4" :collision-padding="8">
        <template v-for="it in items" :key="it.value">
          <DropdownMenuSeparator v-if="it.separatorBefore" class="ui-menu__sep" />
          <DropdownMenuCheckboxItem
            v-if="selection"
            :model-value="!!it.checked"
            :disabled="it.disabled"
            v-bind="selection === 'single' ? { role: 'menuitemradio' } : {}"
            class="ui-menu__item ui-menu__item--choice"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="choose($event, it.value)"
          ><UiMenuItemBody :item="it" :selection="selection" /></DropdownMenuCheckboxItem>
          <DropdownMenuItem
            v-else
            :disabled="it.disabled"
            class="ui-menu__item"
            :class="{ 'ui-menu__item--danger': it.danger }"
            @select="emit('select', it.value)"
          ><span class="ui-menu__label">{{ it.label }}<span v-if="it.hint" class="ui-menu__hint">{{ it.hint }}</span></span></DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
