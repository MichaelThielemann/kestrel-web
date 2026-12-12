import type { Component } from 'vue'

export const editorComponents: Record<string, Component> = {}

export const resolveCollectionEditor = (type: string): Component | undefined => editorComponents[type]

/**
 * Registers the editor body for a collection's `editor` type. The body reads the form through `useEditorFormContext()`,
 * whose `values` are read-only: every write goes through `setField`. A body that builds its own block tree with
 * `useBlockTree` writes props through the tree's update functions (`setProp` and its siblings), never by changing
 * `blocks.value[i].props` in place.
 */
export function registerCollectionEditor(type: string, component: Component): void {
  editorComponents[type] = component
}
