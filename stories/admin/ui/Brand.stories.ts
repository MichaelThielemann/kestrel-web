import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Brand from "#kestrel-admin/components/ui/Brand.vue";

const meta = {
  title: "Admin/UI/Brand",
  component: Brand,
} satisfies Meta<typeof Brand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
