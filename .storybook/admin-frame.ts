import type { Decorator } from '@storybook/vue3-vite'
import { defineComponent, h, onMounted } from 'vue'
import PortalHost from '#kestrel-admin/components/ui/PortalHost.vue'
import { cookieRef } from './nuxt-stubs'

function pick(value: unknown, allowed: readonly string[], fallback: string): string {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback
}

/**
 * Renders every story the way the admin layout renders a page: inside `.admin` with the chosen theme, next to the
 * portal host that overlays teleport into. Theme and language go through the cookie refs the admin's composables read.
 * The contrast choice stands in for the operating system's `prefers-contrast: more` through `data-contrast`, an
 * attribute only `.storybook/contrast.scss` styles; the layer itself answers the media query alone.
 */
export const withAdminFrame: Decorator = (story, context) => {
  const theme = pick(context.globals.theme, ['light', 'dark'], 'light')
  const lang = pick(context.globals.lang, ['de', 'en'], 'de')
  const contrast = pick(context.globals.contrast, ['standard', 'more'], 'standard')
  const contrastAttribute = contrast === 'more' ? 'more' : undefined
  cookieRef('kestrel-admin-theme').value = theme
  cookieRef('kestrel-admin-lang').value = lang
  const root = document.documentElement
  root.dataset.theme = theme
  root.lang = lang
  root.style.fontSize = 'initial'

  const Story = story()
  return defineComponent({
    name: 'AdminFrame',
    setup() {
      onMounted(() => {
        for (const portal of document.querySelectorAll<HTMLElement>('.admin-portal')) {
          if (contrastAttribute === undefined) delete portal.dataset.contrast
          else portal.dataset.contrast = contrastAttribute
        }
      })
      return () => [
        h(PortalHost, { key: `portal-${theme}-${contrast}` }),
        h(
          'div',
          {
            class: 'admin',
            'data-theme': theme,
            'data-contrast': contrastAttribute,
            style:
              'min-height: 100vh; padding: 1.5rem; box-sizing: border-box; background: var(--k-bg-canvas); color: var(--k-text)',
          },
          [h(Story, { key: `${theme}-${contrast}-${lang}` })],
        ),
      ]
    },
  })
}
