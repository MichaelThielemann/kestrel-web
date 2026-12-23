import type { Meta, StoryObj } from "@storybook/vue3-vite";
import BulkBar from "#kestrel-admin/components/ui/BulkBar.vue";
import Button from "#kestrel-admin/components/ui/Button.vue";
import { forced } from "../../support/states";

const meta = {
  title: "Admin/UI/BulkBar",
  component: BulkBar,
  args: { label: "3 Seiten ausgewählt", clearLabel: "Auswahl aufheben", busy: false },
  render: (args) => ({
    components: { BulkBar, Button },
    setup: () => ({ args }),
    template: `
      <BulkBar v-bind="args">
        <Button size="sm" variant="secondary">Veröffentlichen</Button>
        <Button size="sm" variant="danger">In den Papierkorb</Button>
      </BulkBar>`,
  }),
} satisfies Meta<typeof BulkBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Busy: Story = { args: { busy: true } };
export const WithActions: Story = {
  args: {
    label: undefined,
    count: 2,
    actions: [
      { key: "restore", label: "Wiederherstellen", icon: "rotate-ccw", run: () => {} },
      { key: "purge", label: "Endgültig löschen", icon: "trash", danger: true, run: () => {} },
    ],
  },
  render: (args) => ({ components: { BulkBar }, setup: () => ({ args }), template: `<BulkBar v-bind="args" />` }),
};
export const WithShortcut: Story = { args: { clearShortcut: { keys: "Escape", label: "Esc" } } };
export const WithExtra: Story = {
  render: (args) => ({
    components: { BulkBar, Button },
    setup: () => ({ args }),
    template: `
      <BulkBar v-bind="args">
        <template #extra><span>Alle 24 Seiten dieser Ansicht sind ausgewählt.</span></template>
        <Button size="sm" variant="secondary">Veröffentlichen</Button>
      </BulkBar>`,
  }),
};
export const LongText: Story = {
  args: { label: "128 Seiten aus allen Bereichen einschließlich Unterseiten und Archiv ausgewählt" },
  render: (args) => ({
    components: { BulkBar, Button },
    setup: () => ({ args }),
    template: `
      <div style="max-width: 24rem">
        <BulkBar v-bind="args">
          <Button size="sm" variant="secondary">Veröffentlichen</Button>
          <Button size="sm" variant="danger">In den Papierkorb</Button>
        </BulkBar>
      </div>`,
  }),
};
