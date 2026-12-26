import { onUnmounted, watch, type WatchStopHandle } from 'vue'
import { useRoute, useRouter } from '#imports'

/** Hands `open` what the query parameter `name` of the page names and drops the parameter, so that a link from elsewhere opens one thing on the page and the address bar stays on the page itself. */
export function useQueryLink(name: string, open: (id: string) => unknown): void {
  const route = useRoute()
  const router = useRouter()

  async function openLinked(id: string) {
    await router.replace({ query: Object.fromEntries(Object.entries(route.query).filter(([key]) => key !== name)) })
    await open(id)
  }

  function check(value: unknown) {
    if (typeof value === 'string' && value) void openLinked(value)
  }

  check(route.query[name])
  const stop: WatchStopHandle = watch(() => route.query[name], check)
  onUnmounted(stop)
}
