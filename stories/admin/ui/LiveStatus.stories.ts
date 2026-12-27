import type { Meta, StoryObj } from '@storybook/vue3-vite'
import LiveStatus from '#kestrel-admin/components/ui/LiveStatus.vue'

const meta = {
  title: 'Admin/UI/LiveStatus',
  component: LiveStatus,
  args: { message: '3 Seiten gefunden' },
} satisfies Meta<typeof LiveStatus>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Empty: Story = { args: { message: '' } }
export const LongText: Story = {
  args: {
    message:
      'Die Seite «Pressemitteilung 2026» wurde in die Warteschlange für die Veröffentlichung aufgenommen und wird in Kürze online sein.',
  },
}
