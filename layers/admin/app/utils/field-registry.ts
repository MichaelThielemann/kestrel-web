import { shallowReactive, type Component } from 'vue'
import type { FieldType } from '#kestrel-admin/types/kestrel'

/**
 * Components registered with `registerFieldComponent`, keyed by field type. It holds no built-in component: those
 * live with the field renderer, so registering a component from a plugin does not pull the admin into the public site.
 */
export const fieldComponents = shallowReactive<Partial<Record<FieldType, Component>>>({})

/** The component registered for a field type, or `undefined`; a registered component takes precedence over a built-in one. */
export const resolveFieldComponent = (type: FieldType): Component | undefined => fieldComponents[type]

/** Maps a field type to the admin component that edits it, replacing a built-in component of the same type. */
export function registerFieldComponent(type: FieldType, component: Component): void {
  fieldComponents[type] = component
}
