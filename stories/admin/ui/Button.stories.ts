import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Button from "#kestrel-admin/components/ui/Button.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Button",
  component: Button,
  args: { variant: "primary", size: "md", disabled: false, loading: false },
  argTypes: {
    variant: { control: "select", options: ["primary", "secondary", "ghost", "danger", "danger-ghost", "icon", "bare"] },
    size: { control: "inline-radio", options: ["sm", "md", "lg"] },
  },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template: '<Button v-bind="args">Speichern</Button>',
  }),
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Loading: Story = { args: { loading: true } };
export const Disabled: Story = { args: { disabled: true } };
export const WithIcon: Story = { args: { icon: "plus" } };
export const LongLabel: Story = {
  args: { wrap: true },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template: '<div style="max-width: 16rem"><Button v-bind="args">Alle ausgewählten Seiten in den Papierkorb verschieben und Weiterleitungen anlegen</Button></div>',
  }),
};
export const AsLink: Story = { args: { to: "/admin/pages", variant: "secondary" } };
export const IconOnly: Story = {
  args: { variant: "icon", icon: "trash", "aria-label": "Löschen" },
  render: (args) => ({ components: { Button }, setup: () => ({ args }), template: '<Button v-bind="args" />' }),
};

const VARIANTS = ["primary", "secondary", "ghost", "danger", "danger-ghost"] as const;
const STATES = ["normal", "hover", "pressed", "focus", "loading", "disabled"] as const;

export const Matrix: Story = {
  parameters: forcedOn({
    hover: VARIANTS.map((v) => `#btn-${v}-hover`),
    active: VARIANTS.map((v) => `#btn-${v}-pressed`),
    focusVisible: VARIANTS.map((v) => `#btn-${v}-focus`),
  }),
  render: () => ({
    components: { Button },
    setup: () => ({ variants: VARIANTS, states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="variant in variants" :key="variant">
          <span :style="labelStyle">{{ variant }}</span>
          <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
            <Button
              v-for="state in states"
              :id="'btn-' + variant + '-' + state"
              :key="state"
              :variant="variant"
              :loading="state === 'loading'"
              :disabled="state === 'disabled'"
            >{{ state }}</Button>
          </div>
        </template>
      </div>`,
  }),
};
