import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Separator from "#kestrel-admin/components/ui/Separator.vue";
import Button from "#kestrel-admin/components/ui/Button.vue";

const meta = {
  title: "Admin/UI/Separator",
  component: Separator,
  args: { size: "md" },
  render: (args) => ({
    components: { Separator, Button },
    setup: () => ({ args }),
    template: `<div style="display: flex; align-items: center; --ui-bar-gap: var(--k-space-4); gap: var(--ui-bar-gap)">
      <Button size="sm" variant="ghost" icon="history">Versionen</Button>
      <Button size="sm" variant="ghost" icon="copy">Duplizieren</Button>
      <Separator v-bind="args" />
      <Button size="sm" variant="ghost" icon="undo">Zurück</Button>
    </div>`,
  }),
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PageHead: Story = {};
export const BlockToolbar: Story = { args: { size: "sm" } };
export const BeforeAGroup: Story = {
  render: (args) => ({
    components: { Separator, Button },
    setup: () => ({ args }),
    template: `<div style="display: flex; flex-wrap: wrap; align-items: center; --ui-bar-gap: var(--k-space-4); gap: var(--ui-bar-gap); max-inline-size: 22rem">
      <Button size="sm" variant="ghost" icon="history">Versionen</Button>
      <Separator v-bind="args">
        <Button size="sm" icon="upload">Hochladen</Button>
        <Button size="sm" icon="folder-plus">Neuer Ordner</Button>
      </Separator>
    </div>`,
  }),
};
export const Horizontal: Story = {
  render: () => ({
    components: { Separator },
    template: `<div style="display: flex; flex-direction: column; inline-size: 16rem">
      <span>Versionen</span>
      <Separator orientation="horizontal" semantic />
      <span>Löschen</span>
    </div>`,
  }),
};
