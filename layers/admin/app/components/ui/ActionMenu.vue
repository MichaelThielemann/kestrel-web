<script lang="ts">
import { ref, useTemplateRef, watch, type ComponentPublicInstance } from 'vue'
import { Primitive, DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuSeparator } from 'reka-ui'
import UiButton from './Button.vue'
import UiIcon from './Icon.vue'
import UiMenuItemBody from './MenuItemBody.vue'
import UiTooltip from './Tooltip.vue'
import type { MenuItem } from './Menu.vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

export interface ActionMenuSlots {
  /** Content of a button the caller styles through `triggerClass`. Without this and `trigger`, the menu draws its own icon button with three dots, sized by `size`. */
  default?: () => unknown
  /** Custom trigger element in place of the default button. With it `label`, `disabled`, `triggerClass` and `triggerTabindex` have no effect; set `aria-label` on the element. `busy` applies to every trigger. */
  trigger?: () => unknown
}

export interface ActionMenuProps {
  items: MenuItem[]
  /** With `toggle` only the entries that carry `checked` are switches; choosing one closes the menu. */
  selection?: 'single' | 'multiple' | 'toggle'
  label: string
  disabled?: boolean
  busy?: boolean
  size?: 'xs' | 'sm' | 'md'
  /** Class of the button around the default slot. Ignored without that slot: the menu's own icon button takes no caller class. */
  triggerClass?: string
  triggerTabindex?: number
  /** Text of a tooltip on the button. */
  tooltip?: string
}
</script>

<script setup lang="ts">
const props = defineProps<ActionMenuProps>()
const emit = defineEmits<{ select: [string]; closeAutoFocus: [Event] }>()
const open = ref(false)
defineExpose({ isOpen: () => open.value, close: () => { open.value = false } })
defineSlots<ActionMenuSlots>()
const { target: portalTarget } = useAdminPortal()
const trigger = useTemplateRef<ComponentPublicInstance>('trigger')

watch(() => props.busy, (busy) => {
  if (busy) open.value = false
})

function setOpen(value: boolean) {
  open.value = value && !props.busy
}

function choose(event: Event, value: string) {
  if (props.selection === 'multiple') event.preventDefault()
  emit('select', value)
}

function returnFocus(event: Event) {
  emit('closeAutoFocus', event)
  const menu = event.target
  if (event.defaultPrevented || !(menu instanceof HTMLElement)) return
  event.preventDefault()
  const button: unknown = trigger.value?.$el
  setTimeout(() => {
    const active = document.activeElement
    if ((active === null || active === document.body || menu.contains(active)) && button instanceof HTMLElement) button.focus()
  }, 0)
}
</script>

<template>
  <DropdownMenuRoot :open="open" @update:open="setOpen">
    <component :is="tooltip ? UiTooltip : Primitive" v-bind="tooltip ? { side: 'bottom' } : { asChild: true }">
      <DropdownMenuTrigger ref="trigger" as-child :aria-busy="busy || undefined" :aria-disabled="busy || undefined">
        <slot name="trigger">
          <button v-if="$slots.default" type="button" :class="triggerClass" :disabled="disabled" :aria-label="label" :tabindex="triggerTabindex">
            <slot />
          </button>
          <UiButton v-else variant="icon" :size="size ?? 'sm'" :loading="busy" :disabled="disabled" :aria-label="label" :tabindex="triggerTabindex">
            <UiIcon v-if="!busy" name="more-horizontal" :size="16" />
          </UiButton>
        </slot>
      </DropdownMenuTrigger>
      <template v-if="tooltip" #content>{{ tooltip }}</template>
    </component>
    <DropdownMenuPortal :to="portalTarget">
      <DropdownMenuContent class="ui-menu" :reference="tooltip ? trigger?.$el : undefined" align="end" :side-offset="4" :collision-padding="8" @close-auto-focus="returnFocus">
        <template v-for="it in items" :key="it.value">
          <DropdownMenuSeparator v-if="it.separatorBefore" class="ui-menu__sep" />
          <DropdownMenuCheckboxItem
            v-if="selection && (selection !== 'toggle' || it.checked !== undefined)"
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
          ><UiMenuItemBody :item="it" /></DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
