import { getCurrentInstance, onMounted, onScopeDispose, watch, type Ref } from 'vue'
import { useRouter } from '#app'
import { isNavigationFailure, NavigationFailureType } from 'vue-router'
import { readFragmentTerm, writeFragmentTerm } from './search-fragment'

/**
 * Keeps `query` and the `key=…` part of the address fragment in step, in the browser. The fragment is rewritten in place,
 * without a history entry or a router navigation; the history state follows, so that going back restores it.
 */
export function syncSearchFragment(query: Ref<string>, key: string, debounceMs: number): void {
  const router = useRouter()
  let timer: ReturnType<typeof setTimeout> | undefined

  const linked = (): string | null => readFragmentTerm(window.location.hash, key)

  function rewrite(next: string): void {
    const { pathname, search } = window.location
    const state: unknown = window.history.state
    const current = typeof state === 'object' && state !== null && 'current' in state && typeof state.current === 'string'
      ? { ...state, current: state.current.split('#')[0] + next }
      : state
    window.history.replaceState(current, '', `${pathname}${search}${next}`)
  }

  function write(): void {
    if (linked() !== (query.value || null)) rewrite(writeFragmentTerm(window.location.hash, key, query.value))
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

  const stopRepeating = router.afterEach((to, _from, failure) => {
    if (!isNavigationFailure(failure, NavigationFailureType.duplicated)) return
    const at = to.fullPath.indexOf('#')
    const next = at < 0 ? '' : to.fullPath.slice(at)
    if (window.location.hash === next) return
    clearTimeout(timer)
    rewrite(next)
    const term = linked()
    if (term !== null) query.value = term
    else if (next === '') query.value = ''
  })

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
    stopRepeating()
  })
}
