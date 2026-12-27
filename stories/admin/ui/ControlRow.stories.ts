import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Button from '#kestrel-admin/components/ui/Button.vue'
import ControlRow from '#kestrel-admin/components/ui/ControlRow.vue'
import DatePicker from '#kestrel-admin/components/ui/DatePicker.vue'
import TextInput from '#kestrel-admin/components/ui/TextInput.vue'

const meta = {
  title: 'Admin/UI/ControlRow',
  component: ControlRow,
  render: () => ({
    components: { Button, ControlRow, TextInput },
    setup: () => ({ value: ref('') }),
    template:
      '<ControlRow><TextInput v-model="value" aria-label="Adresse" placeholder="https://" /><Button size="sm" variant="secondary">Übernehmen</Button></ControlRow>',
  }),
} satisfies Meta<typeof ControlRow>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const DateAndTime: Story = {
  render: () => ({
    components: { Button, ControlRow, DatePicker },
    setup: () => ({ value: ref<string | null>('2026-12-17T09:30') }),
    template:
      '<ControlRow><DatePicker v-model="value" precision="datetime" ariaLabel="Zeitpunkt" /><Button size="sm" variant="secondary" icon="rotate-ccw">Wiederherstellen</Button></ControlRow>',
  }),
}
export const Narrow: Story = {
  render: () => ({
    components: { Button, ControlRow, DatePicker },
    setup: () => ({ value: ref<string | null>('2026-12-17T09:30') }),
    template:
      '<div style="inline-size: 288px"><ControlRow><DatePicker v-model="value" precision="datetime" ariaLabel="Zeitpunkt" /><Button size="sm" variant="secondary" icon="rotate-ccw">Wiederherstellen</Button></ControlRow></div>',
  }),
}
