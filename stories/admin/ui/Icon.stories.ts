import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Icon from "#kestrel-admin/components/ui/Icon.vue";
import { icons } from "#kestrel-admin/utils/icons";

const names = Object.keys(icons);

const meta = {
  title: "Admin/UI/Icon",
  component: Icon,
  args: { name: "check", size: "1.5rem", label: "Erledigt" },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Decorative: Story = { args: { label: undefined } };
export const Sizes: Story = {
  render: () => ({
    components: { Icon },
    template: `<div style="display: flex; align-items: center; gap: 1rem">
      <Icon name="image" :size="16" /><Icon name="image" :size="24" /><Icon name="image" :size="32" /><Icon name="image" :size="48" />
    </div>`,
  }),
};
export const AllIcons: Story = {
  render: () => ({
    components: { Icon },
    setup: () => ({ names }),
    template: `<ul style="list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); gap: 1rem">
      <li v-for="name in names" :key="name" style="display: flex; flex-direction: column; align-items: center; gap: 0.5rem">
        <Icon :name="name" :size="24" />
        <span style="font-size: 0.75rem; color: var(--color-text-muted); font-family: ui-monospace, monospace">{{ name }}</span>
      </li>
    </ul>`,
  }),
};
