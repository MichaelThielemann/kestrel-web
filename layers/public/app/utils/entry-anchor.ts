import { computed, nextTick, onMounted, onScopeDispose, shallowRef, watch, type ShallowRef } from 'vue'
import { useRouter } from '#app'
import { isNavigationFailure, NavigationFailureType } from 'vue-router'
import { sitePath } from './site-path'

/** What {@link useEntryAnchor} needs of a list. */
export interface EntryAnchor {
  collection: string
  /** The id of an entry's element, with `{id}` in the place of the entry's id. */
  pattern: string
  /** The path of the page the list is on. */
  path: string
  /** Lists the entry with an id and resolves to whether it is there. */
  show: (id: string) => Promise<boolean>
}

const listsOf = new WeakMap<object, Map<string, ShallowRef<readonly symbol[]>>>()

function listsWith(app: object, key: string): ShallowRef<readonly symbol[]> {
  const byKey = listsOf.get(app) ?? new Map<string, ShallowRef<readonly symbol[]>>()
  const lists = byKey.get(key) ?? shallowRef<readonly symbol[]>([])
  listsOf.set(app, byKey.set(key, lists))
  return lists
}

/**
 * Names the element of each entry of a list, and leads an address that ends in such a name to the entry: on load, when
 * the address changes, and when a link to the same address is followed again. The entry gets the focus. Of several lists
 * of a collection on one page only the first names its elements, so no id is there twice.
 */
export function useEntryAnchor(
  app: object,
  { collection, pattern, path, show }: EntryAnchor,
): (id: string) => string | undefined {
  const [before = '', after = ''] = pattern.split('{id}')
  const own = Symbol(collection)
  const lists = listsWith(app, `${collection} ${pattern}`)
  lists.value = [...lists.value, own]
  const isFirst = computed(() => lists.value[0] === own)
  const nameOf = (id: string): string => `${before}${id}${after}`
  let run = 0

  function idIn(hash: string): string | null {
    const name = hash.slice(1)
    const id = name.slice(before.length, name.length - after.length)
    return id !== '' && name === nameOf(id) ? id : null
  }

  async function follow(hash: string): Promise<void> {
    const current = ++run
    const id = idIn(hash)
    if (id === null || !isFirst.value || !(await show(id)) || current !== run) return
    await nextTick()
    const element = document.getElementById(nameOf(id))
    if (element === null) return
    if (!element.hasAttribute('tabindex')) element.tabIndex = -1
    element.scrollIntoView()
    element.focus({ preventScroll: true })
  }

  if (import.meta.client) {
    const router = useRouter()
    const stopFollowing = router.afterEach((to, _from, failure) => {
      if (
        sitePath(to.path) === sitePath(path) &&
        (!failure || isNavigationFailure(failure, NavigationFailureType.duplicated))
      )
        void follow(to.hash)
    })
    onMounted(() => void follow(router.currentRoute.value.hash))
    watch(isFirst, () => void follow(router.currentRoute.value.hash))
    onScopeDispose(() => {
      run++
      stopFollowing()
      lists.value = lists.value.filter((list) => list !== own)
    })
  }

  return (id) => (isFirst.value ? nameOf(id) : undefined)
}
