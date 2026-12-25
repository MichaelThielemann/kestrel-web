import { mountSuspended } from '@nuxt/test-utils/runtime'
import { onTestFinished } from 'vitest'
import { defineComponent, h, type Component } from 'vue'
import { RouterView } from 'vue-router'
import { useRouter } from '#imports'

const PAGE = 'under-test'
const ELSEWHERE = 'elsewhere'

/** Mounts a component as the content of the page at `path`, where it can guard against the page being left for `/elsewhere`. */
export async function mountOnPage(component: Component, props: Record<string, unknown> = {}, path = `/${PAGE}`) {
  const router = useRouter()
  for (const real of router.getRoutes()) if (real.path === path && real.name) router.removeRoute(real.name)
  router.addRoute({ name: PAGE, path, component: defineComponent({ render: () => h(component, props) }) })
  router.addRoute({ name: ELSEWHERE, path: `/${ELSEWHERE}`, component: defineComponent({ render: () => h('div') }) })
  const wrapper = await mountSuspended(defineComponent({ render: () => h(RouterView) }), { attachTo: document.body, route: path })
  onTestFinished(async () => {
    const root: unknown = wrapper.element
    if (root instanceof Node && root.isConnected) wrapper.unmount()
    await router.replace('/')
    router.removeRoute(PAGE)
    router.removeRoute(ELSEWHERE)
  })
  return wrapper
}
