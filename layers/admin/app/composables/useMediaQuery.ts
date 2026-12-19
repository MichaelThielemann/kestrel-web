/**
 * Reactive `matchMedia` result. On the client the current value is read while the
 * component sets up, so the first frame already uses the matching layout; the admin
 * is client-rendered only, so there is no server markup to disagree with.
 */
export function useMediaQuery(query: string) {
  const canMatch = import.meta.client && typeof window.matchMedia === 'function'
  let mediaQuery: MediaQueryList | null = canMatch ? window.matchMedia(query) : null
  const matches = ref(mediaQuery?.matches ?? false)

  function sync() {
    matches.value = mediaQuery?.matches ?? false
  }

  onMounted(() => {
    if (!canMatch) return
    mediaQuery ??= window.matchMedia(query)
    sync()
    mediaQuery.addEventListener('change', sync)
  })

  onUnmounted(() => mediaQuery?.removeEventListener('change', sync))

  return matches
}
