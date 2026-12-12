import type { Component } from 'vue'

export const editorComponents: Record<string, Component> = {}

export const resolveCollectionEditor = (type: string): Component | undefined => editorComponents[type]

/**
 * Registers the editor body for a collection's `editor` type. The body reads the form through `useEditorFormContext()`,
 * whose `values` are read-only: every write goes through `setField`.
 */
export function registerCollectionEditor(type: string, component: Component): void {
  editorComponents[type] = component
}
