import type { Meta, StoryObj } from "@storybook/vue3-vite";
import UiInsertDivider from "#kestrel-admin/components/ui/InsertDivider.vue";

const meta = {
  title: "Admin/InsertDivider",
  render: () => ({
    components: { UiInsertDivider },
    template: `<div style="display: flex; flex-wrap: wrap; gap: 24px; padding: 16px; background: var(--k-bg-surface)">
      <div v-for="reveal in ['always', 'hover']" :key="reveal" style="width: 280px; color: var(--k-text); font-size: var(--k-text-md)">
        <p style="margin: 0 0 8px">{{ reveal }}</p>
        <div style="border: 1px solid var(--k-border); border-radius: 6px; padding: 8px">Erste Zeile</div>
        <UiInsertDivider :reveal="reveal" label="Zeile an Position 2 einfügen" />
        <div style="border: 1px solid var(--k-border); border-radius: 6px; padding: 8px">Zweite Zeile</div>
      </div>
    </div>`,
  }),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const BothModes: Story = {};
