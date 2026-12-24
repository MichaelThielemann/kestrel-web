import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Badge from "#kestrel-admin/components/ui/Badge.vue";
import { labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Badge",
  component: Badge,
  args: { variant: "muted" },
  argTypes: { variant: { control: "inline-radio", options: ["muted", "info", "success", "warning", "danger", "counter", "chip", "outline"] } },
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
export const Info: Story = {
  args: { variant: "info" },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Wird gerendert</Badge>",
  }),
};
export const Success: Story = {
  args: { variant: "success" },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Veröffentlicht</Badge>",
  }),
};
export const Wordless: Story = {
  args: { variant: "danger", wordless: true },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Neu-Rendern fehlgeschlagen</Badge>",
  }),
};
export const SuccessDot: Story = {
  args: { variant: "success", dot: true },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Aktiv</Badge>",
  }),
};
export const MutedDot: Story = {
  args: { variant: "muted", dot: true },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Inaktiv</Badge>",
  }),
};
export const Wrapping: Story = {
  args: { variant: "danger", wrap: true },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<div style=\"max-width: 12rem\"><Badge v-bind=\"args\">Die Seite wurde nicht gefunden</Badge></div>",
  }),
};
export const Danger: Story = {
  args: { variant: "danger" },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Fehlgeschlagen</Badge>",
  }),
};
export const WithIcon: Story = {
  args: { variant: "info", icon: "clock" },
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\">Geplant</Badge>",
  }),
};
export const LongText: Story = {
  render: (args) => ({
    components: { Badge },
    setup: () => ({ args }),
    template: "<Badge v-bind=\"args\" style=\"max-width: 10rem\">Zur Veröffentlichung am 1. Januar 2027 vorgemerkt</Badge>",
  }),
};

export const Outline: Story = {
  render: () => ({
    components: { Badge },
    template: `<div style="display: flex; gap: var(--k-space-8)">
      <Badge variant="outline">WAL</Badge>
      <Badge variant="outline" tone="accent">Snapshot</Badge>
      <Badge variant="outline" tone="success">Live</Badge>
      <Badge variant="outline" tone="warning">lock-lost</Badge>
      <Badge variant="outline" tone="danger">failed</Badge>
    </div>`,
  }),
};

export const Matrix: Story = {
  render: () => ({
    components: { Badge },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">muted</span><div><Badge variant="muted">Entwurf</Badge></div>
      <span :style="labelStyle">info</span><div><Badge variant="info">Wird gerendert</Badge></div>
      <span :style="labelStyle">success</span><div><Badge variant="success">Veröffentlicht</Badge></div>
      <span :style="labelStyle">warning</span><div><Badge variant="warning">Änderungen offen</Badge></div>
      <span :style="labelStyle">danger</span><div><Badge variant="danger">Fehlgeschlagen</Badge></div>
      <span :style="labelStyle">counter</span><div><Badge variant="counter">3</Badge></div>
    </div>`,
  }),
};

const narrow = (text: string) => ({
  render: () => ({
    template: `<div style="inline-size: 9rem"><KestrelUiBadge style="max-inline-size: 100%">${text}</KestrelUiBadge></div>`,
  }),
});

export const Clipped: Story = narrow("Zur Veröffentlichung vorgemerkt");
export const NotClipped: Story = narrow("Entwurf");
