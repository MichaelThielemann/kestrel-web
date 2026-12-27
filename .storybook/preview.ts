import { setup } from '@storybook/vue3-vite'
import type { Preview } from '@storybook/vue3-vite'
import type { Component } from 'vue'
import '#kestrel-admin/assets/scss/main.scss'
import './contrast.scss'
import { withAdminFrame } from './admin-frame'
import { fetchNothing, NuxtLink } from './nuxt-stubs'

Object.assign(globalThis, { $fetch: fetchNothing })

const uiComponents = import.meta.glob<Component>('../layers/admin/app/components/ui/*.vue', {
  eager: true,
  import: 'default',
})

setup((app) => {
  app.component('NuxtLink', NuxtLink)
  for (const [file, component] of Object.entries(uiComponents)) {
    const name = /([A-Za-z]+)\.vue$/.exec(file)?.[1]
    if (name !== undefined) app.component(`KestrelUi${name}`, component)
  }
})

const preview: Preview = {
  decorators: [withAdminFrame],
  globalTypes: {
    theme: {
      description: 'Admin theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
    contrast: {
      description: 'Contrast the operating system asks for',
      toolbar: {
        title: 'Contrast',
        icon: 'contrast',
        items: [
          { value: 'standard', title: 'Standard contrast' },
          { value: 'more', title: 'More contrast' },
        ],
        dynamicTitle: true,
      },
    },
    lang: {
      description: 'Admin language',
      toolbar: {
        title: 'Language',
        icon: 'globe',
        items: [
          { value: 'de', title: 'Deutsch' },
          { value: 'en', title: 'English' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light', contrast: 'standard', lang: 'de' },
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    a11y: {
      test: 'todo',
      options: { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } },
    },
    viewport: {
      options: {
        phone: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        tablet: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
        laptop: { name: 'Laptop 1280', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
        desktop: { name: 'Desktop 1440', styles: { width: '1440px', height: '900px' }, type: 'desktop' },
      },
    },
  },
}

export default preview
