import type { Meta, StoryObj } from "@storybook/vue3-vite";
import FactList from "#kestrel-admin/components/ui/FactList.vue";

const facts = (folder: string) =>
  `<dt>Typ</dt><dd>PNG</dd><dt>Größe</dt><dd>1,2 MB</dd><dt>Abmessungen</dt><dd>2400 × 1600</dd><dt>Ordner</dt><dd>${folder}</dd>`;

const meta = {
  title: "Admin/UI/FactList",
  component: FactList,
  render: (args) => ({
    components: { FactList },
    setup: () => ({ args }),
    template: `<div style="max-width: 18rem"><FactList v-bind="args">${facts("presse/2026")}</FactList></div>`,
  }),
} satisfies Meta<typeof FactList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const ValuesAtTheEnd: Story = { args: { values: "end" } };
export const LabelsOnATint: Story = { args: { labels: "secondary" } };
export const LongText: Story = {
  render: () => ({
    components: { FactList },
    template: `<div style="max-width: 18rem"><FactList>${facts("unternehmen/presse/mitteilungen/2026/jahresabschluss-und-ausblick")}</FactList></div>`,
  }),
};
