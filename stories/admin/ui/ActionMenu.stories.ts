import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/vue3-vite";
import ActionMenu from "#kestrel-admin/components/ui/ActionMenu.vue";
import Icon from "#kestrel-admin/components/ui/Icon.vue";
import { forced } from "../../support/states";

const ITEMS = [
  { label: "Bearbeiten", value: "edit" },
  { label: "Duplizieren", value: "duplicate" },
  { label: "Weiterleitung anlegen", value: "redirect", disabled: true },
  { label: "In den Papierkorb", value: "delete", danger: true },
];

const meta = {
  title: "Admin/UI/ActionMenu",
  component: ActionMenu,
  args: { items: ITEMS, label: "Aktionen für Über uns", disabled: false, busy: false, triggerClass: "ui-button--icon ui-button--icon-sm" },
  render: (args) => ({
    components: { ActionMenu, Icon },
    setup: () => ({ args }),
    template: '<ActionMenu v-bind="args"><Icon name="more-horizontal" :size="16" /></ActionMenu>',
  }),
} satisfies Meta<typeof ActionMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Open: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Aktionen für Über uns" }));
    await expect(await within(canvasElement.ownerDocument.body).findByRole("menu")).toBeInTheDocument();
  },
};
export const Disabled: Story = { args: { disabled: true } };
export const Busy: Story = { args: { busy: true } };
export const ManyItems: Story = {
  args: { items: Array.from({ length: 16 }, (_, i) => ({ label: `Aktion ${i + 1}`, value: `action-${i + 1}` })) },
  play: Open.play,
};
export const LongText: Story = {
  args: { items: [{ label: "Alle verknüpften Medien und Weiterleitungen gemeinsam in den Papierkorb verschieben", value: "all", danger: true }] },
  play: Open.play,
};

const openMenu: Story["play"] = async ({ canvasElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Aktionen für Über uns" }));
  await expect(await within(canvasElement.ownerDocument.body).findByRole("menu")).toBeInTheDocument();
};

export const OpenSelected: Story = {
  args: {
    selection: "single",
    items: [
      { label: "A4", value: "list" },
      { label: "A5", value: "grid", checked: true },
      { label: "B5", value: "tree" },
    ],
  },
  play: openMenu,
};
export const OpenMultiple: Story = {
  args: {
    selection: "multiple",
    items: [
      { label: "RSS", value: "advice", checked: true },
      { label: "PDF", value: "press" },
      { label: "CSV", value: "events", checked: true },
    ],
  },
  play: openMenu,
};
