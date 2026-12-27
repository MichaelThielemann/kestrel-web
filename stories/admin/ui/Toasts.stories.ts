import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { onUnmounted } from 'vue'
import Toasts from '#kestrel-admin/components/ui/Toasts.vue'
import { useToast } from '#kestrel-admin/composables/useToast'

const meta = {
  title: 'Admin/UI/Toasts',
  component: Toasts,
} satisfies Meta<typeof Toasts>

export default meta
type Story = StoryObj<typeof meta>

function toastStory(push: (toasts: ReturnType<typeof useToast>) => void): Story {
  return {
    render: () => ({
      components: { Toasts },
      setup() {
        const toasts = useToast()
        toasts.clear()
        push(toasts)
        onUnmounted(() => toasts.clear())
        return {}
      },
      template: '<Toasts />',
    }),
  }
}

export const Success = toastStory((t) => t.success('Seite veröffentlicht.', 0))
export const Info = toastStory((t) => t.info('Der Entwurf wurde automatisch gespeichert.', 0))
export const Warning = toastStory((t) => t.warning('Das Bild hat keinen Alternativtext.', 0))
export const Error = toastStory((t) => t.error('Die Weiterleitung konnte nicht gespeichert werden.', 0))
export const WithAction = toastStory((t) => {
  t.push('success', 'Seite gelöscht.', { timeout: 0, action: { label: 'Rückgängig', run: () => undefined } })
})
export const WithConfirmingAction = toastStory((t) => {
  t.warningWithAction(
    'Ihre Texte für „hafen.jpg“ wurden nicht gespeichert.',
    { label: 'Eingabe kopieren', done: 'Kopiert', run: () => Promise.resolve(null) },
    0,
  )
})
export const LongText = toastStory((t) => {
  t.error(
    'Die Pressemitteilung 2026 konnte nicht veröffentlicht werden, weil ein verlinkter Beitrag nicht mehr existiert. Bitte prüfen Sie die Verweise und versuchen Sie es erneut.',
    0,
  )
})
export const Matrix = toastStory((t) => {
  t.success('Seite veröffentlicht.', 0)
  t.info('Der Entwurf wurde automatisch gespeichert.', 0)
  t.warning('Das Bild hat keinen Alternativtext.', 0)
  t.error('Die Weiterleitung konnte nicht gespeichert werden.', 0)
})
