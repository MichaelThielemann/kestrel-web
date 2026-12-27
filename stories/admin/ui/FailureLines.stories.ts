import type { Meta, StoryObj } from '@storybook/vue3-vite'
import FailureLines from '#kestrel-admin/components/ui/FailureLines.vue'

const meta = {
  title: 'Admin/UI/FailureLines',
  component: FailureLines,
  args: {
    cause: 'Der Datenträger des Servers ist voll.',
    fix: 'Speicherplatz auf dem Datenträger freigeben.',
    server: 'ENOSPC: no space left on device',
  },
} satisfies Meta<typeof FailureLines>

export default meta
type Story = StoryObj<typeof meta>

export const WithServerMessage: Story = {}
export const CauseAndFix: Story = { args: { server: null } }
export const FixOnly: Story = { args: { cause: undefined, server: null } }
