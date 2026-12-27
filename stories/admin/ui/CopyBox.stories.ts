import type { Meta, StoryObj } from '@storybook/vue3-vite'
import CopyBox from '#kestrel-admin/components/ui/CopyBox.vue'

const meta = {
  title: 'Admin/UI/CopyBox',
  component: CopyBox,
  args: { text: 'ENOSPC: no space left on device', copyLabel: 'Meldung kopieren' },
} satisfies Meta<typeof CopyBox>

export default meta
type Story = StoryObj<typeof meta>

export const ShortText: Story = {}
export const LongText: Story = {
  args: {
    text: 'blobstore/s3: put "projects/harbour-house/index.html" failed: AccessDenied: the key may not write to this bucket',
  },
}
