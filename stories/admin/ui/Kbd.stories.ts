import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Kbd from "#kestrel-admin/components/ui/Kbd.vue";

const meta = {
  title: "Admin/UI/Kbd",
  component: Kbd,
  render: () => ({
    components: { Kbd },
    template: "<Kbd>Strg</Kbd>",
  }),
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Combination: Story = {
  render: () => ({
    components: { Kbd },
    template: "<span>Seite speichern mit <Kbd>Strg</Kbd> + <Kbd>S</Kbd></span>",
  }),
};
export const LongText: Story = {
  render: () => ({
    components: { Kbd },
    template: '<div style="max-width: 12rem">Zum Wechseln zwischen Seiten drücken Sie <Kbd>Strg</Kbd> + <Kbd>Umschalt</Kbd> + <Kbd>Bild runter</Kbd>.</div>',
  }),
};
