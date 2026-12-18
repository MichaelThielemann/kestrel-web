import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Tooltip from "#kestrel-admin/components/ui/Tooltip.vue";
import Button from "#kestrel-admin/components/ui/Button.vue";

const meta = {
  title: "Admin/UI/Tooltip",
  component: Tooltip,
  args: { side: "top", delay: 150 },
  argTypes: { side: { control: "inline-radio", options: ["top", "right", "bottom", "left"] } },
  render: (args) => ({
    components: { Tooltip, Button },
    setup: () => ({ args }),
    template: `<div style="padding: 4rem; display: flex; justify-content: center">
      <Tooltip v-bind="args">
        <Button variant="secondary">Bild ersetzen</Button>
        <template #content>Ersetzt das Bild auf allen Seiten, die es verwenden</template>
      </Tooltip>
    </div>`,
  }),
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Top: Story = {};
export const Right: Story = { args: { side: "right" } };
export const Bottom: Story = { args: { side: "bottom" } };
export const Left: Story = { args: { side: "left" } };
export const Immediate: Story = { args: { delay: 0 } };

export const Static: Story = {
  render: () => ({
    template: "<div class=\"ui-tooltip\" style=\"position: static; display: inline-block\">Ersetzt das Bild auf allen Seiten</div>",
  }),
};
