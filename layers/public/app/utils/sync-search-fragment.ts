import { getCurrentInstance, onMounted, onScopeDispose, watch, type Ref } from 'vue'
import { useRouter } from '#app'
import { readFragmentTerm, writeFragmentTerm } from './search-fragment'

/**
 * Keeps `query` and the `key=…` part of the address fragment in step, in the browser. The fragment is rewritten in place,
 * without a history entry or a router navigation; the history state follows, so that going back restores it.
 */
export function syncSearchFragment(query: Ref<string>, key: string, debounceMs: number): void {
  const router = useRouter()
  let timer: ReturnType<typeof setTimeout> | undefined

  const linked = (): string | null => readFragmentTerm(window.location.hash, key)

  function write(): void {
    if (linked() === (query.value || null)) return
    const { pathname, search, hash } = window.location
    const next = writeFragmentTerm(hash, key, query.value)
    const state: unknown = window.history.state
    const current = typeof state === 'object' && state !== null && 'current' in state && typeof state.current === 'string'
      ? { ...state, current: state.current.split('#')[0] + next }
      : state
    window.history.replaceState(current, '', `${pathname}${search}${next}`)
  }

  function read(): void {
    const term = linked()
    if (term !== null) query.value = term
    else if (!window.location.href.includes('#') && query.value) write()
  }

  watch(query, () => {
    clearTimeout(timer)
    if (query.value === '') write()
    else timer = setTimeout(write, debounceMs)
  })

  const stopLeaving = router.beforeEach(() => clearTimeout(timer))

  watch(router.currentRoute, (to, from) => {
    const term = linked()
    if (term !== null) query.value = term
    else if (to.path === from.path && !window.location.href.includes('#')) query.value = ''
  })

  if (getCurrentInstance()) onMounted(read)
  else read()

  onScopeDispose(() => {
    clearTimeout(timer)
    stopLeaving()
  })
}
