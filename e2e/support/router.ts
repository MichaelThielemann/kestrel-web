import type { Page } from '@playwright/test'

declare global {
  interface Element {
    __vue_app__?: { config: { globalProperties: { $router: { push: (to: string) => Promise<unknown> } } } }
  }
}

/** Goes to `to` through the router of the open page, without loading the page again. */
export const push = (page: Page, to: string): Promise<void> =>
  page.evaluate(async (target) => {
    await document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$router.push(target)
  }, to)
