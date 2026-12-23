import type { Meta, StoryObj } from "@storybook/vue3-vite";
import StatusDot from "#kestrel-admin/components/ui/StatusDot.vue";
import { labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/StatusDot",
  component: StatusDot,
  args: { tone: "neutral" },
  argTypes: { tone: { control: "inline-radio", options: ["neutral", "accent", "info", "success", "warning", "danger"] } },
} satisfies Meta<typeof StatusDot>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Matrix: Story = {
  render: () => ({
    components: { StatusDot },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">neutral</span><div><StatusDot /></div>
      <span :style="labelStyle">accent</span><div><StatusDot tone="accent" /></div>
      <span :style="labelStyle">info</span><div><StatusDot tone="info" /></div>
      <span :style="labelStyle">success</span><div><StatusDot tone="success" /></div>
      <span :style="labelStyle">warning</span><div><StatusDot tone="warning" /></div>
      <span :style="labelStyle">danger</span><div><StatusDot tone="danger" /></div>
    </div>`,
  }),
};
