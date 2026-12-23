import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Code from "#kestrel-admin/components/ui/Code.vue";

const meta = {
  title: "Admin/UI/Code",
  component: Code,
  render: () => ({
    components: { Code },
    template: "<p>Die Variable <Code>KESTREL_ROBOTS_POLICY</Code> ist nicht gesetzt.</p>",
  }),
} satisfies Meta<typeof Code>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const LongText: Story = {
  render: () => ({
    components: { Code },
    template: '<div style="max-width: 12rem"><Code>snapshots/2026/12/23/database-0192f3a4-7c1e-7b2a-9d41-5f6a1c2e8b90.db</Code></div>',
  }),
};
export const Plain: Story = {
  render: () => ({
    components: { Code },
    template: "<Code plain>kestrel restore --at 2026-12-23T10:00:00Z</Code>",
  }),
};
