import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Spinner from "#kestrel-admin/components/ui/Spinner.vue";

const meta = {
  title: "Admin/UI/Spinner",
  component: Spinner,
  args: { size: "1.5rem", label: "Wird geladen" },
} satisfies Meta<typeof Spinner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Decorative: Story = { args: { label: undefined } };
export const Sizes: Story = {
  render: () => ({
    components: { Spinner },
    template: `<div style="display: flex; align-items: center; gap: 1rem">
      <Spinner :size="12" label="Klein" /><Spinner :size="16" label="Mittel" /><Spinner :size="24" label="Groß" /><Spinner :size="40" label="Sehr groß" />
    </div>`,
  }),
};
