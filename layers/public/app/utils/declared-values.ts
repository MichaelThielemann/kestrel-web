import type { Component } from 'vue'

function isDeclaring(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

function declare(component: unknown, into: Set<string>): void {
  if (!isDeclaring(component)) return
  const { props, mixins, extends: base } = component as { props?: unknown; mixins?: unknown; extends?: unknown }
  if (Array.isArray(props)) {
    for (const name of props) if (typeof name === 'string') into.add(name)
  } else if (isDeclaring(props)) {
    for (const name of Object.keys(props)) into.add(name)
  }
  if (Array.isArray(mixins)) {
    for (const mixin of mixins) declare(mixin, into)
  }
  declare(base, into)
}

/** The entries of `values` whose key is exactly the name of a prop `component` declares, in its `props`, `mixins` or `extends`; every other stored key is left out. */
export function declaredValues(
  component: Component,
  values: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const declared = new Set<string>()
  declare(component, declared)
  return Object.fromEntries(Object.entries(values ?? {}).filter(([name]) => declared.has(name)))
}
