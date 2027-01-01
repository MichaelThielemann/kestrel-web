import { nextTick, onScopeDispose, toRaw, watch, type Ref } from 'vue'
import type { NuxtApp } from '#app'

/**
 * Removes what `payload._errors` holds under a `useAsyncData` key once Nuxt has removed the data of that key. Nuxt
 * deletes the entry and then assigns `undefined` to the error ref, which adds the key again, so every key a component
 * has used would stay. Call after `useAsyncData()` with the same key.
 */
export function releaseErrorKey(nuxtApp: NuxtApp, key: Readonly<Ref<string>>): void {
  if (!import.meta.client) return
  const release = (used: string): void => {
    void nextTick(() =>
      nextTick(() => {
        if (!(used in nuxtApp._asyncData)) Reflect.deleteProperty(toRaw(nuxtApp.payload._errors), used)
      }),
    )
  }
  watch(key, (_next, previous) => release(previous), { flush: 'sync' })
  onScopeDispose(() => release(key.value))
}
