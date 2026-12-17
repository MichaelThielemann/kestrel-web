import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Progress from "#kestrel-admin/components/ui/Progress.vue";
import { labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Progress",
  component: Progress,
  args: { value: 60, label: "Upload", valueText: "60 Prozent", size: "md", tone: "default" },
  argTypes: {
    size: { control: "inline-radio", options: ["sm", "md"] },
    tone: { control: "select", options: ["default", "success", "warning", "danger", "muted"] },
    value: { control: { type: "range", min: 0, max: 100 } },
  },
  decorators: [() => ({ template: "<div style=\"width: 20rem\"><story /></div>" })],
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Empty: Story = { args: { value: 0, valueText: "0 Prozent" } };
export const Complete: Story = { args: { value: 100, valueText: "100 Prozent", tone: "success" } };
export const Indeterminate: Story = { args: { value: undefined, valueText: undefined, label: "Bild wird verarbeitet" } };
export const Small: Story = { args: { size: "sm" } };

export const Matrix: Story = {
  render: () => ({
    components: { Progress },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle" style="width: 32rem">
      <span :style="labelStyle">default</span><Progress :value="60" label="Standard" tone="default" />
      <span :style="labelStyle">success</span><Progress :value="100" label="Erfolgreich" tone="success" />
      <span :style="labelStyle">warning</span><Progress :value="75" label="Warnung" tone="warning" />
      <span :style="labelStyle">danger</span><Progress :value="30" label="Fehler" tone="danger" />
      <span :style="labelStyle">muted</span><Progress :value="45" label="Gedämpft" tone="muted" />
      <span :style="labelStyle">sm</span><Progress :value="60" label="Klein" size="sm" />
      <span :style="labelStyle">indeterminate</span><Progress label="Unbestimmt" />
    </div>`,
  }),
};
