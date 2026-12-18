import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Mark from "#kestrel-admin/components/ui/Mark.vue";

const meta = {
  title: "Admin/UI/Mark",
  component: Mark,
  args: { size: 32 },
} satisfies Meta<typeof Mark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Small: Story = { args: { size: 16 } };
export const Medium: Story = { args: { size: 24 } };
export const Named: Story = { args: { size: 64, label: "Kestrel" } };
export const Busy: Story = { args: { size: 14, busy: true, label: "Saving" } };
export const BusyLarge: Story = { args: { size: 64, busy: true } };
