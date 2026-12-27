import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Disclosure from '#kestrel-admin/components/ui/Disclosure.vue'

const meta = {
  title: 'Admin/UI/Disclosure',
  component: Disclosure,
  render: (args) => ({
    components: { Disclosure },
    setup: () => ({ args }),
    template:
      '<Disclosure v-bind="args"><template #summary>Technische Details</template>Die Datenbank ist größer als erwartet.</Disclosure>',
  }),
} satisfies Meta<typeof Disclosure>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}
export const Open: Story = {
  render: () => ({
    components: { Disclosure },
    template:
      '<Disclosure open><template #summary>Technische Details</template>Die Datenbank ist größer als erwartet.</Disclosure>',
  }),
}
export const Plain: Story = {
  render: () => ({
    components: { Disclosure },
    template:
      '<Disclosure open plain><template #summary>2 Warnungen beim Start</template>Ohne Rahmen um den Inhalt.</Disclosure>',
  }),
}
