import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import Popover from "#kestrel-admin/components/ui/Popover.vue";

const meta = {
  title: "Admin/UI/Popover",
  component: Popover,
  args: { side: "bottom", align: "start" },
  argTypes: {
    side: { control: "inline-radio", options: ["top", "right", "bottom", "left"] },
    align: { control: "inline-radio", options: ["start", "center", "end"] },
  },
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(true);
      return { args, open };
    },
    template: `
      <div style="padding: 8rem 4rem">
        <Popover v-bind="args" v-model:open="open">
          <template #trigger>
            <KestrelUiButton variant="secondary">Veröffentlichung</KestrelUiButton>
          </template>
          <strong>Veröffentlichung planen</strong>
          <p style="margin: 0">Die Seite „Pressemitteilung 2026“ erscheint zum gewählten Zeitpunkt automatisch.</p>
        </Popover>
      </div>`,
  }),
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};
export const Top: Story = { args: { side: "top" } };
export const Right: Story = { args: { side: "right" } };
export const Left: Story = { args: { side: "left", align: "end" } };
export const Closed: Story = {
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="padding: 8rem 4rem">
        <Popover v-bind="args" v-model:open="open">
          <template #trigger>
            <KestrelUiButton variant="secondary">Veröffentlichung</KestrelUiButton>
          </template>
          <p style="margin: 0">Die Seite erscheint zum gewählten Zeitpunkt automatisch.</p>
        </Popover>
      </div>`,
  }),
};
export const LongText: Story = {
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(true);
      return { args, open };
    },
    template: `
      <div style="padding: 8rem 4rem">
        <Popover v-bind="args" v-model:open="open">
          <template #trigger>
            <KestrelUiButton variant="secondary">Hinweis</KestrelUiButton>
          </template>
          <p style="margin: 0">Diese Seite wird auch unter der alten Adresse /unternehmen/ueber-uns-und-unsere-geschichte-seit-1998-in-der-region erreichbar bleiben, solange die Weiterleitung aktiv ist. Änderungen an der Adresse wirken sich auf alle verlinkten Seiten aus.</p>
        </Popover>
      </div>`,
  }),
};
export const WithAction: Story = {
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="padding: 8rem 4rem">
        <Popover v-bind="args" v-model:open="open">
          <template #trigger>
            <KestrelUiButton variant="secondary">Veröffentlichung</KestrelUiButton>
          </template>
          <strong>Veröffentlichung planen</strong>
          <p style="margin: 0">Die Seite erscheint zum gewählten Zeitpunkt automatisch.</p>
          <KestrelUiButton variant="primary" size="sm" @click="open = false">Planen</KestrelUiButton>
        </Popover>
      </div>`,
  }),
};
