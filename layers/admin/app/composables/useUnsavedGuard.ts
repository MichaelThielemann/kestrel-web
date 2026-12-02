import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'

const BYPASS_TTL_MS = 2000

const dirtyChecks = new Set<() => boolean>()
let bypassUntil = 0

export function hasUnsavedChanges(): boolean {
  return [...dirtyChecks].some((check) => check())
}

function takeBypass(): boolean {
  if (bypassUntil === 0) return false
  const granted = Date.now() < bypassUntil
  bypassUntil = 0
  return granted
}

/** Lets the next navigation leave a page with unsaved changes without asking, for a discard the person already confirmed. */
export function allowDiscard(): void {
  bypassUntil = Date.now() + BYPASS_TTL_MS
}

export function confirmDiscard(message: string): boolean {
  if (!hasUnsavedChanges()) return true
  if (!confirm(message)) return false
  allowDiscard()
  return true
}

export function useUnsavedGuard(isDirty: () => boolean, message: () => string, skip: () => boolean = () => false): void {
  dirtyChecks.add(isDirty)
  onUnmounted(() => dirtyChecks.delete(isDirty))
  const allowed = () => takeBypass() || skip() || !isDirty() || confirm(message())
  onBeforeRouteLeave(() => {
    if (!allowed()) return false
    dirtyChecks.delete(isDirty)
  })
  onBeforeRouteUpdate(() => {
    if (!allowed()) return false
  })
}
