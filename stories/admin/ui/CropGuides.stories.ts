import type { Meta, StoryObj } from '@storybook/vue3-vite'
import CropGuides from '#kestrel-admin/components/ui/CropGuides.vue'

const meta = {
  title: 'Admin/UI/CropGuides',
  component: CropGuides,
  args: { snapped: [{ axis: 'x', at: 1 / 2, kind: 'image' }] },
  render: (args) => ({
    components: { CropGuides },
    setup: () => ({ args }),
    template: `
      <div style="position: relative; width: 28rem; height: 18rem; background: var(--k-bg-subtle); border: 1px solid var(--k-border); border-radius: var(--k-radius-md)">
        <CropGuides v-bind="args" />
      </div>`,
  }),
} satisfies Meta<typeof CropGuides>

export default meta
type Story = StoryObj<typeof meta>

export const ImageCentre: Story = {}
export const None: Story = { args: { snapped: [] } }
export const FocusCentre: Story = {
  args: {
    snapped: [
      { axis: 'x', at: 1 / 2, kind: 'focus' },
      { axis: 'y', at: 1 / 2, kind: 'focus' },
    ],
  },
}
export const FocusOnThirds: Story = {
  args: {
    snapped: [
      { axis: 'x', at: 1 / 3, kind: 'focus' },
      { axis: 'y', at: 2 / 3, kind: 'focus' },
    ],
  },
}
