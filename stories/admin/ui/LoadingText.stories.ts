import type { Meta, StoryObj } from '@storybook/vue3-vite'
import LoadingText from '#kestrel-admin/components/ui/LoadingText.vue'

const meta = {
  title: 'Admin/UI/LoadingText',
  component: LoadingText,
  render: () => ({
    components: { LoadingText },
    template: '<LoadingText>Rollen werden geladen …</LoadingText>',
  }),
} satisfies Meta<typeof LoadingText>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const LongText: Story = {
  render: () => ({
    components: { LoadingText },
    template:
      '<div style="max-width: 14rem"><LoadingText>Die Einträge werden endgültig gelöscht, 120 von 480 sind erledigt …</LoadingText></div>',
  }),
}
export const Floating: Story = {
  render: () => ({
    components: { LoadingText },
    template:
      '<div style="padding: 1.5rem; background: var(--k-preview-bg)"><LoadingText floating style="width: max-content">Die Vorschau wird geladen …</LoadingText></div>',
  }),
}
