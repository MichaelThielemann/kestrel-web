import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Badge from "#kestrel-admin/components/ui/Badge.vue";
import { labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Badge",
  component: Badge,
  args: { variant: "muted" },
  argTypes: { variant: { control: "inline-radio", options: ["muted", "counter", "warning"] } },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Entwurf</Badge>",
  }),
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Muted: Story = {};
export const Counter: Story = {
  args: { variant: "counter" },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">12</Badge>",
  }),
};
export const Warning: Story = {
  args: { variant: "warning" },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Änderungen offen</Badge>",
  }),
};
export const LongText: Story = {
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\" style=\"max-width: 10rem\">Zur Veröffentlichung am 1. Januar 2027 vorgemerkt</Badge>",
  }),
};

export const Matrix: Story = {
  render: () => ({
    components: { Badge },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">muted</span><div><Badge variant="muted">Entwurf</Badge></div>
      <span :style="labelStyle">counter</span><div><Badge variant="counter">3</Badge></div>
      <span :style="labelStyle">warning</span><div><Badge variant="warning">Änderungen offen</Badge></div>
    </div>`,
  }),
};
