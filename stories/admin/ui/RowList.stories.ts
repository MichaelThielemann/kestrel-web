import type { Meta, StoryObj } from "@storybook/vue3-vite";
import RowList from "#kestrel-admin/components/ui/RowList.vue";

const rows = (texts: string[]) => texts.map((text) => `<li style="padding-block: var(--k-space-6)">${text}</li>`).join("");

const meta = {
  title: "Admin/UI/RowList",
  component: RowList,
  render: (args) => ({
    components: { RowList },
    setup: () => ({ args }),
    template: `<RowList v-bind="args">${rows(["Titelbild-Startseite.png", "Gruppenfoto.png", "Lageplan.pdf"])}</RowList>`,
  }),
} satisfies Meta<typeof RowList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Ordered: Story = { args: { ordered: true } };
export const SingleRow: Story = {
  render: () => ({
    components: { RowList },
    template: `<RowList>${rows(["Titelbild-Startseite.png"])}</RowList>`,
  }),
};
export const LongText: Story = {
  render: () => ({
    components: { RowList },
    template: `<div style="max-width: 16rem"><RowList>${rows(["Sehr langer Dateiname für die Prüfung der Zeilen mit vielen Wörtern aus dem Jahr 2026.png", "Kurz.png"])}</RowList></div>`,
  }),
};
