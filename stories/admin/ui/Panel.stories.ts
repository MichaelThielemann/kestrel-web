import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Panel from "#kestrel-admin/components/ui/Panel.vue";
import Badge from "#kestrel-admin/components/ui/Badge.vue";
import Button from "#kestrel-admin/components/ui/Button.vue";

const meta = {
  title: "Admin/UI/Panel",
  component: Panel,
  args: { title: "Statisches Rendern" },
  render: (args) => ({
    components: { Panel, Badge, Button },
    setup: () => ({ args }),
    template: `<Panel v-bind="args">
      <template #help>Rendert alle veröffentlichten Seiten neu und überträgt sie auf die Auslieferung.</template>
      <template #status><Badge variant="success">Aktuell</Badge></template>
      <template #actions><Button size="sm" variant="primary" icon="zap">Alle neu rendern</Button></template>
      <p>Jede veröffentlichte Seite zeigt ihren aktuellen Inhalt.</p>
    </Panel>`,
  }),
} satisfies Meta<typeof Panel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const HeadOnly: Story = {
  render: (args) => ({
    components: { Panel, Button },
    setup: () => ({ args }),
    template: `<Panel v-bind="args" title="Medien-Export">
      <template #actions><Button size="sm" icon="download">Medien exportieren</Button></template>
    </Panel>`,
  }),
};
