import { nextTick, onScopeDispose, toRaw, watch, type Ref } from 'vue'

/** The parts of the Nuxt app `releaseErrorKey` reads and writes. Nuxt keeps them internal, so both may be missing. */
export interface ErrorKeyHolder {
  _asyncData?: object
  payload: { _errors?: object }
}

/**
 * Removes what `payload._errors` holds under a `useAsyncData` key once Nuxt has removed the data of that key. Nuxt
 * deletes the entry and then assigns `undefined` to the error ref, which adds the key again, so every key a component
 * has used would stay. Call after `useAsyncData()` with the same key. Does nothing in an app that lacks either record.
 */
export function releaseErrorKey(nuxtApp: ErrorKeyHolder, key: Readonly<Ref<string>>): void {
  if (!import.meta.client) return
  const release = (used: string): void => {
    void nextTick(() =>
      nextTick(() => {
        const inUse = nuxtApp._asyncData
        const errors = nuxtApp.payload._errors
        if (inUse && errors && !(used in inUse)) Reflect.deleteProperty(toRaw(errors), used)
      }),
    )
  }
  watch(key, (_next, previous) => release(previous), { flush: 'sync' })
  onScopeDispose(() => release(key.value))
}
