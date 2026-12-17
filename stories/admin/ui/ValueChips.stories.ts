import type { Meta, StoryObj } from "@storybook/vue3-vite";
import ValueChips from "#kestrel-admin/components/ui/ValueChips.vue";

const meta = {
  title: "Admin/UI/ValueChips",
  component: ValueChips,
  args: { labels: ["Presse", "Veranstaltungen", "Neuigkeiten"] },
  render: (args) => ({
    components: { ValueChips },
    setup: () => ({ args }),
    template: '<div style="max-width: 28rem"><ValueChips v-bind="args" /></div>',
  }),
} satisfies Meta<typeof ValueChips>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Empty: Story = { args: { labels: [] } };
export const LongText: Story = {
  args: { labels: ["Pressemitteilung zur Einführung der neuen Veröffentlichungsabläufe im Jahr 2026", "Presse"] },
  render: (args) => ({
    components: { ValueChips },
    setup: () => ({ args }),
    template: '<div style="max-width: 16rem"><ValueChips v-bind="args" /></div>',
  }),
};
export const ManyItems: Story = {
  args: { labels: Array.from({ length: 24 }, (_, i) => `Schlagwort ${i + 1}`) },
};
