import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import RectSelect from "#kestrel-admin/components/ui/RectSelect.vue";
import type { MediaRect } from "#kestrel-admin/types/api";
import { forcedOn } from "../../support/states";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ec5e8"/><stop offset="1" stop-color="#f3dcc0"/></linearGradient></defs><rect width="1600" height="1200" fill="url(#s)"/><circle cx="1150" cy="380" r="110" fill="#fff4cf"/><path d="M0 820 L420 480 L760 760 L1100 520 L1600 900 L1600 1200 L0 1200 Z" fill="#4f7a69"/><path d="M0 980 L500 780 L980 960 L1600 800 L1600 1200 L0 1200 Z" fill="#2f5545"/></svg>';
const SRC = `data:image/svg+xml,${encodeURIComponent(SVG)}`;

const meta = {
  title: "Admin/UI/RectSelect",
  component: RectSelect,
  args: { src: SRC, alt: "Berglandschaft bei Sonnenuntergang", label: "Fokusbereich", disabled: false },
  render: (args) => ({
    components: { RectSelect },
    setup() {
      const rect = ref<MediaRect | null>(null);
      return { args, rect };
    },
    template: '<div style="max-width: 36rem"><RectSelect v-bind="args" v-model="rect" /></div>',
  }),
} satisfies Meta<typeof RectSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

function withRect(initial: MediaRect | null, extra: { help?: boolean } = {}): Story["render"] {
  return (args) => ({
    components: { RectSelect },
    setup() {
      const rect = ref<MediaRect | null>(initial);
      const help = ref(extra.help ?? false);
      return { args, rect, help };
    },
    template: '<div style="max-width: 36rem"><RectSelect v-bind="args" v-model="rect" v-model:help="help" /></div>',
  });
}

export const Empty: Story = {};
export const Selected: Story = { render: withRect({ x: 0.55, y: 0.15, w: 0.3, h: 0.3 }) };
export const Point: Story = { render: withRect({ x: 0.7, y: 0.3, w: 0, h: 0 }) };
export const Hover: Story = { render: withRect({ x: 0.55, y: 0.15, w: 0.3, h: 0.3 }), parameters: forcedOn({ hover: [".ui-rect-select__rect"] }) };
export const Focus: Story = { render: withRect({ x: 0.55, y: 0.15, w: 0.3, h: 0.3 }), parameters: forcedOn({ focusWithin: [".ui-rect-select"] }) };
export const HelpOpen: Story = { render: withRect({ x: 0.55, y: 0.15, w: 0.3, h: 0.3 }, { help: true }) };
export const Disabled: Story = { args: { disabled: true }, render: withRect({ x: 0.55, y: 0.15, w: 0.3, h: 0.3 }) };
