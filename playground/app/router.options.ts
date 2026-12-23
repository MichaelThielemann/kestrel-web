import type { RouterConfig } from '@nuxt/schema'

const own = import.meta.client && window.localStorage.getItem('playground:own-scroll') === '1'

/** `localStorage['playground:own-scroll']` gives the site a `scrollBehavior` of its own, as a project might. */
export default {
  ...(own ? { scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 } } : {}),
} satisfies RouterConfig
